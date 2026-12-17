#!/usr/bin/env python3
"""Ekstraksi geometri satu lantai Gedung A dari denah raster (alat dev; bukan bagian build).

Butuh Python 3 + Pillow. Berkas denah HANYA DIBACA (sha256 dicek terhadap source-inventory.json).

  python3 extract.py lantai-4 [--out DIR]

Masukan:
  - denah raster  docs/Atma_Jaya_BSD_3D_Modeling_Reference_Pack/denah/<file>
  - kalibrasi     frontend/src/campus-map/data/bsd/floor-plans/source-inventory.json
  - koreksi tangan scripts/campus-map/floor-plans/<floor>.manual.json  (seed ruang, dinding tipis,
                  tangga, lift, zona, pengecualian) — setiap koreksi tercatat, tidak ada yang tersembunyi.
Keluaran:
  - frontend/src/campus-map/data/bsd/floor-plans/<floor>.json   (meter, kerangka bangunan)
  - DIR/<floor>-overlay.png, DIR/<floor>-rooms.png               (diagnostik: hasil di atas raster asli)

Metode (lihat docs/campus-map/REKONSTRUKSI-LANTAI-4.md):
  1. Piksel dinding = abu-abu netral 60–172 (dinding CAD #808080; teks & grid lebih terang; ikon Wi-Fi hitam).
  2. Garis tipis (< 4 px) dibuang per arah, lalu run ≥ 24 px digabung menjadi komponen; segmen dinding = rentang
     dengan cakupan tebal ≥ 4 px. Garis ambang di bukaan pintu tidak lagi menyambung segmen.
  3. Kolom = sisa erosi 13 px. Jaringan kecil yang tidak menyentuh jaringan utama = simbol perabot abu-abu.
  4. Bukaan = celah antara dua segmen segaris: busur/daun pintu → pintu, garis kaca → jendela, selain itu lintasan.
  5. Ruang = flood fill dari seed tangan pada raster dinding + bukaan tertutup; poligon dari batas sel 2 px.
"""
import argparse
import hashlib
import json
import math
import pickle
import re
import sys
import tempfile
from collections import Counter
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
SRC_DIR = REPO / 'docs' / 'Atma_Jaya_BSD_3D_Modeling_Reference_Pack' / 'denah'
DATA_DIR = REPO / 'frontend' / 'src' / 'campus-map' / 'data' / 'bsd' / 'floor-plans'
INVENTORY = DATA_DIR / 'source-inventory.json'

MINRUN = 24          # px — panjang minimum segmen dinding (≈ 62 cm)
MIN_T, MAX_T = 4, 16  # px — rentang tebal dinding (≈ 10–41 cm)
SCALE = 2            # raster ruang: 1 sel = 2 px ≈ 5 cm
DETECT_VERSION = 'v8'  # naikkan bila logika deteksi segmen/kolom berubah (cache diagnostik di DIR)


# ------------------------------------------------------------------ util raster

def row_runs(m, minrun):
    data = m.tobytes()
    pat = re.compile(rb'\xff{%d,}' % minrun)
    out = []
    for y in range(m.height):
        out.extend((y, mt.start(), mt.end()) for mt in pat.finditer(data[y * m.width:(y + 1) * m.width]))
    return out


def run_filter(m, minrun):
    data = m.tobytes()
    out = bytearray(len(data))
    pat = re.compile(rb'\xff{%d,}' % minrun)
    for y in range(m.height):
        base = y * m.width
        for mt in pat.finditer(data[base:base + m.width]):
            out[base + mt.start():base + mt.end()] = b'\xff' * (mt.end() - mt.start())
    return Image.frombytes('L', m.size, bytes(out))


def components(runs):
    parent = list(range(len(runs)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    byrow = {}
    for i, (y, a, b) in enumerate(runs):
        byrow.setdefault(y, []).append(i)
    for i, (y, a, b) in enumerate(runs):
        for j in byrow.get(y - 1, []):
            _, a2, b2 = runs[j]
            if a < b2 and a2 < b:
                parent[find(i)] = find(j)
    groups = {}
    for i in range(len(runs)):
        groups.setdefault(find(i), []).append(runs[i])
    return list(groups.values())


def bars(m, step_px=None, core=False):
    """Segmen batang horizontal (x0,x1,y0,y1) dari mask yang garis tipis vertikalnya sudah dibuang.

    step_px (opsional, per lantai lewat manual `splitBarStepsPx`): rentang bersambung dipecah di tempat tepi atas/bawah
    melompat > step_px — dinding yang rata dengan satu muka kolom lalu berlanjut pada garis lain (median rentang panjang
    salah menempatkan tebal batang). Tanpa opsi = perilaku asli (Lantai 4 tidak berubah).

    core (opsional, manual `barCoreRun`): per kolom hanya run tegak bersambung terpanjang yang dihitung — garis rambut
    sejajar yang berjarak beberapa px dari dinding (tepi kanopi/ambang) tidak lagi ikut menebalkan batang."""
    out = []
    for comp in components(row_runs(m, MINRUN)):
        x0 = min(a for _, a, _ in comp)
        x1 = max(b for _, _, b in comp)
        n = x1 - x0
        cov = [0] * n
        top = [10 ** 9] * n
        bot = [-1] * n
        if core:
            cols_ = [[] for _ in range(n)]
            for y, a, b in comp:
                for x in range(a - x0, b - x0):
                    cols_[x].append(y)
            for x in range(n):
                ys_ = sorted(cols_[x])
                best_, start_ = (0, 0, 0), None
                for i_, y_ in enumerate(ys_):
                    if i_ == 0 or y_ != ys_[i_ - 1] + 1:
                        start_ = y_
                    if y_ - start_ + 1 > best_[0]:
                        best_ = (y_ - start_ + 1, start_, y_ + 1)
                cov[x], top[x], bot[x] = best_
        for y, a, b in ([] if core else comp):
            for x in range(a - x0, b - x0):
                cov[x] += 1
                top[x] = min(top[x], y)
                bot[x] = max(bot[x], y + 1)
        x = 0
        while x < n:
            if cov[x] >= MIN_T:
                s = x
                while x < n and cov[x] >= MIN_T:
                    x += 1
                pieces = [(s, x)]
                if step_px:
                    pieces, a = [], s
                    for k in range(s + 1, x + 1):
                        if k == x or abs(top[k] - top[k - 1]) > step_px or abs(bot[k] - bot[k - 1]) > step_px:
                            pieces.append((a, k))
                            a = k
                for ps, pe in pieces:
                    if pe - ps >= 10:
                        t0 = sorted(top[ps:pe])[(pe - ps) // 2]
                        t1 = sorted(bot[ps:pe])[(pe - ps) // 2]
                        out.append([x0 + ps, x0 + pe, t0, t1])
            else:
                x += 1
    return out


def fill_pairs(m, gmin=2, gmax=9, maxrun=4):
    """Per baris: isi celah 2–9 px di antara dua garis rambut (≤ 4 px, antialias) → dinding ringan garis ganda menjadi batang.
    `gmin`/`maxrun` dapat dilonggarkan per lantai (manual `hairPairGapMin`/`hairPairMaxRun`) untuk denah yang menggambar
    dinding sebagai dua garis 4–5 px dengan celah terang hanya 1 px."""
    data = m.tobytes()
    out = bytearray(data)
    pat = re.compile(rb'\xff{1,%d}' % maxrun)
    for y in range(m.height):
        base = y * m.width
        row = data[base:base + m.width]
        prev = None
        for mt in pat.finditer(row):
            a, b = mt.start(), mt.end()
            if (a > 0 and row[a - 1] == 255) or (b < m.width and row[b] == 255):
                prev = None
                continue
            if prev is not None and gmin <= a - prev <= gmax:
                out[base + prev:base + a] = b'\xff' * (a - prev)
            prev = b
    return Image.frombytes('L', m.size, bytes(out))


def merge_collinear_bars(bars_, gap):
    """Gabungkan batang horizontal segaris (y sama ± 2) yang celahnya ≤ gap px."""
    bars_ = sorted(bars_, key=lambda b: (round((b[2] + b[3]) / 4), b[0]))
    out = []
    for b in bars_:
        for o in out:
            if abs((o[2] + o[3]) - (b[2] + b[3])) <= 4 and abs((o[3] - o[2]) - (b[3] - b[2])) <= 4 and 0 <= b[0] - o[1] <= gap:
                o[1] = max(o[1], b[1])
                o[2] = min(o[2], b[2])
                o[3] = max(o[3], b[3])
                break
        else:
            out.append(list(b))
    return out


def blobs(m, minsize=1):
    out = []
    for comp in components(row_runs(m, 1)):
        if len(comp) < minsize:
            continue
        out.append([min(a for _, a, _ in comp), max(b for _, _, b in comp), min(y for y, _, _ in comp), max(y for y, _, _ in comp) + 1,
                    sum(b - a for _, a, b in comp)])
    return out


def inside(box, x, y):
    return box[0] <= x <= box[2] and box[1] <= y <= box[3]


def overlaps(a, b, pad=0):
    """a, b = (x0,x1,y0,y1)."""
    return a[0] - pad < b[1] and b[0] - pad < a[1] and a[2] - pad < b[3] and b[2] - pad < a[3]


# ------------------------------------------------------------------ poligon dari region raster

def region_polygon(img, value, bbox):
    """Batas luar region (nilai == value) sebagai poligon sel, lalu disederhanakan (Douglas–Peucker 1,6 sel)."""
    x0, y0, x1, y1 = bbox
    px = img.load()
    Wi, Hi = img.size

    def inn(X, Y):
        return 0 <= X < Wi and 0 <= Y < Hi and px[X, Y] == value

    nxt = {}

    def edge(p, q):
        nxt.setdefault(p, []).append(q)

    for Y in range(y0, y1 + 1):
        for X in range(x0, x1 + 1):
            if not inn(X, Y):
                continue
            if not inn(X, Y - 1):
                edge((X, Y), (X + 1, Y))
            if not inn(X + 1, Y):
                edge((X + 1, Y), (X + 1, Y + 1))
            if not inn(X, Y + 1):
                edge((X + 1, Y + 1), (X, Y + 1))
            if not inn(X - 1, Y):
                edge((X, Y + 1), (X, Y))
    loops = []
    while nxt:
        start = next(iter(nxt))
        loop = [start]
        cur = start
        while True:
            outs = nxt.get(cur)
            if not outs:
                break
            n = outs.pop()
            if not outs:
                del nxt[cur]
            if n == start:
                break
            loop.append(n)
            cur = n
        if len(loop) >= 4:
            loops.append(loop)
    if not loops:
        return []
    loop = max(loops, key=lambda lp: abs(shoelace(lp)))
    pts = merge_collinear(loop)
    pts = douglas(pts + [pts[0]], 1.6)[:-1]
    return merge_collinear(pts)


def shoelace(pts):
    return sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts))) / 2


def merge_collinear(pts):
    out = []
    n = len(pts)
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        if (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) != 0:
            out.append(b)
    return out


def douglas(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dmax, idx = 0.0, 0
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    for i in range(1, len(pts) - 1):
        p = pts[i]
        # loop tertutup (a == b): jarak ke titik a
        d = abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L if L else math.hypot(p[0] - a[0], p[1] - a[1])
        if d > dmax:
            dmax, idx = d, i
    if dmax > eps:
        return douglas(pts[:idx + 1], eps)[:-1] + douglas(pts[idx:], eps)
    return [a, b]


# ------------------------------------------------------------------ utama

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('floor')
    ap.add_argument('--out', default=None)
    ap.add_argument('--no-cache', action='store_true', help='abaikan cache deteksi segmen di DIR')
    ap.add_argument('--json-dir', default=None, help='tulis <floor>.json ke folder ini (bawaan: folder data src)')
    ap.add_argument('--components', action='store_true', help='diagnostik: daftar region tertutup untuk penentuan seed')
    opts = ap.parse_args()
    out_dir = Path(opts.out or tempfile.mkdtemp(prefix='denah-extract-'))
    out_dir.mkdir(parents=True, exist_ok=True)
    if SRC_DIR.resolve() in [out_dir.resolve(), *out_dir.resolve().parents]:
        sys.exit('Menolak menulis ke folder sumber denah.')

    manual = json.loads((HERE / f'{opts.floor}.manual.json').read_text())
    inventory = json.loads(INVENTORY.read_text())
    entry = next(f for f in inventory['files'] if f['floorId'] == opts.floor)
    src = SRC_DIR / entry['file']
    raw = src.read_bytes()
    sha = hashlib.sha256(raw).hexdigest()
    if sha != entry['sha256']:
        sys.exit(f'sha256 {entry["file"]} berubah ({sha}) — perbarui inventaris dulu.')

    cal = entry['calibration']
    ppc = cal['pxPerCm']
    ox, oy = cal['xAxesPx'][0], cal['yAxesPx'][0]

    def to_m(x, y):
        return [round((x - ox) / ppc / 100, 3), round((y - oy) / ppc / 100, 3)]

    def len_m(px):
        return round(px / ppc / 100, 3)

    im = Image.open(src).convert('RGB')
    W, H = im.size
    r, g, b = im.split()
    L = im.convert('L')
    sat = ImageChops.lighter(ImageChops.difference(r, g), ImageChops.difference(g, b))
    gray = ImageChops.multiply(sat.point(lambda v: 255 if v < 28 else 0), L.point(lambda v: 255 if 60 <= v <= 172 else 0))
    thin_gray = ImageChops.multiply(sat.point(lambda v: 255 if v < 28 else 0), L.point(lambda v: 255 if 60 <= v <= 200 else 0))
    green = ImageChops.multiply(
        ImageChops.subtract(g, r).point(lambda v: 255 if v > 22 else 0), L.point(lambda v: 255 if v < 215 else 0))

    step_px = manual.get('splitBarStepsPx')
    core = bool(manual.get('barCoreRun'))
    hp_run, hp_gmin = manual.get('hairPairMaxRun', 4), manual.get('hairPairGapMin', 2)
    hp_tag = f'-hp{hp_run}{hp_gmin}' if (hp_run, hp_gmin) != (4, 2) else ''
    cache_file = out_dir / f'{opts.floor}-segs-{DETECT_VERSION}{f"-s{step_px}" if step_px else ""}{"-core" if core else ""}{hp_tag}-{sha[:12]}.pkl'
    if cache_file.exists() and not opts.no_cache:
        segs = pickle.loads(cache_file.read_bytes())
    else:
        T = Image.Transpose.TRANSPOSE
        hair = ImageChops.multiply(sat.point(lambda v: 255 if v < 28 else 0), L.point(lambda v: 255 if 60 <= v <= 190 else 0))
        pairs_v = fill_pairs(hair, hp_gmin, 9, hp_run)                                  # dinding ringan vertikal (garis ganda)
        pairs_h = fill_pairs(hair.transpose(T), hp_gmin, 9, hp_run).transpose(T)        # dinding ringan horizontal
        hollow_v = ImageChops.subtract(pairs_v, hair)               # hanya isian di antara garis
        hollow_h = ImageChops.subtract(pairs_h, hair)
        h_mask = ImageChops.lighter(gray, ImageChops.lighter(hollow_h, ImageChops.multiply(hair, hollow_h.filter(ImageFilter.MaxFilter(5)))))
        v_mask = ImageChops.lighter(gray, ImageChops.lighter(hollow_v, ImageChops.multiply(hair, hollow_v.filter(ImageFilter.MaxFilter(5)))))
        h_src = run_filter(h_mask.transpose(T), MIN_T).transpose(T)
        v_src = run_filter(v_mask, MIN_T)
        gpx_solid = gray.load()

        def split_by_solidity(axis, box):
            """Pecah batang menurut kepejalan (piksel dinding CAD ≥ 60 % tebal). Bagian berongga yang diapit dua bagian
            pejal dan lebarnya 20–260 px = garis ambang/kaca di bukaan → dibiarkan kosong (jadi celah bukaan)."""
            x0, x1, y0, y1 = box
            n = (x1 - x0) if axis == 'h' else (y1 - y0)
            t_ = (y1 - y0) if axis == 'h' else (x1 - x0)
            prof = []
            for k in range(n):
                c = 0
                for d in range(t_):
                    X, Y = (x0 + k, y0 + d) if axis == 'h' else (x0 + d, y0 + k)
                    c += 1 if gpx_solid[X, Y] else 0
                prof.append(c >= 0.6 * t_)
            runs_, k = [], 0
            while k < n:
                v = prof[k]
                j = k
                while j < n and prof[j] == v:
                    j += 1
                runs_.append([v, k, j])
                k = j
            # haluskan derau: run < 4 px ikut tetangganya
            merged = []
            for r_ in runs_:
                if merged and (r_[2] - r_[1] < 4 or merged[-1][0] == r_[0]):
                    merged[-1][2] = r_[2]
                else:
                    merged.append(r_)
            out = []
            for i, (v, a, b) in enumerate(merged):
                flanked = 0 < i < len(merged) - 1 and merged[i - 1][0] and merged[i + 1][0]
                if not v and flanked and 20 <= b - a <= 260:
                    continue  # bukaan
                sub = [x0 + a, x0 + b, y0, y1] if axis == 'h' else [x0, x1, y0 + a, y0 + b]
                out.append({'axis': axis, 'box': sub, 'hollow': not v})
            # gabungkan potongan berurutan yang sama-sama dinding (pejal+berongga bersambung)
            joined = []
            for o in out:
                if joined:
                    pb, ob = joined[-1]['box'], o['box']
                    touching = (pb[1] >= ob[0]) if axis == 'h' else (pb[3] >= ob[2])
                    if touching and joined[-1]['hollow'] == o['hollow']:
                        if axis == 'h':
                            pb[1] = ob[1]
                        else:
                            pb[3] = ob[3]
                        continue
                joined.append(o)
            return joined

        segs = []
        for x0, x1, y0, y1 in merge_collinear_bars(bars(h_src, step_px, core), 6):
            segs.extend(split_by_solidity('h', [x0, x1, y0, y1]))
        for y0, y1, x0, x1 in merge_collinear_bars(bars(v_src.transpose(T), step_px, core), 6):
            segs.extend(split_by_solidity('v', [x0, x1, y0, y1]))
        cache_file.write_bytes(pickle.dumps(segs))

    def thick(s):
        bx = s['box']
        return (bx[3] - bx[2]) if s['axis'] == 'h' else (bx[1] - bx[0])

    def fill_ratio(bx):
        crop = gray.crop((bx[0], bx[2], bx[1], bx[3]))
        area = max(1, (bx[1] - bx[0]) * (bx[3] - bx[2]))
        return crop.histogram()[255] / area

    for s_ in segs:
        s_['fill'] = fill_ratio(s_['box'])

    excl = manual.get('excludeBoxes', [])
    def seg_len(s):
        bx = s['box']
        return (bx[1] - bx[0]) if s['axis'] == 'h' else (bx[3] - bx[2])

    segs = [s for s in segs if MIN_T <= thick(s) <= MAX_T and ((not s.get('hollow') and s['fill'] >= manual.get('minFill', 0.8)) or seg_len(s) >= manual.get('minHollowPx', 58))
            and not any(inside(e['box'], (s['box'][0] + s['box'][1]) / 2, (s['box'][2] + s['box'][3]) / 2) for e in excl)]

    # kolom
    col_mask = gray.filter(ImageFilter.MinFilter(13)).filter(ImageFilter.MaxFilter(13))
    cols = [c[:4] for c in blobs(col_mask) if 14 <= c[1] - c[0] <= 40 and 14 <= c[3] - c[2] <= 40]
    cols = [c for c in cols if not any(inside(e['box'], (c[0] + c[1]) / 2, (c[2] + c[3]) / 2) for e in excl)]

    # konektivitas: segmen + kolom
    nodes = [s['box'] for s in segs] + cols
    parent = list(range(len(nodes)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(nodes)):
        for j in range(i + 1, len(nodes)):
            if overlaps(nodes[i], nodes[j], pad=manual.get('joinPadPx', 10)):
                parent[find(i)] = find(j)
    groups = {}
    for i in range(len(nodes)):
        groups.setdefault(find(i), []).append(i)
    glen = {k: sum(max(nodes[i][1] - nodes[i][0], nodes[i][3] - nodes[i][2]) for i in v) for k, v in groups.items()}
    main_groups = {k for k, v in glen.items() if v >= manual.get('minNetworkPx', 600)}
    def is_solid(s):
        return not s.get('hollow') and s.get('fill', 0) >= manual.get('minFill', 0.8)

    walls_px, gray_furniture = [], []
    for k, idx in groups.items():
        if k in main_groups or any(i < len(segs) and is_solid(segs[i]) for i in idx):
            continue
        xs0 = min(nodes[i][0] for i in idx)
        xs1 = max(nodes[i][1] for i in idx)
        ys0 = min(nodes[i][2] for i in idx)
        ys1 = max(nodes[i][3] for i in idx)
        gray_furniture.append([xs0, xs1, ys0, ys1])
    for i, s_ in enumerate(segs):
        s_['main'] = find(i) in main_groups
    keep_seg = [s for i, s in enumerate(segs) if is_solid(s) or find(i) in main_groups]
    keep_cols = list(cols)

    # ujung dinding sering berhenti beberapa px sebelum dinding tegak lurus → sambungkan (≤ SNAP px)
    SNAP = manual.get('snapPx', 14)
    obstacles = [(o['axis'], o['box']) for o in keep_seg] + [('c', c) for c in keep_cols]
    for s_ in keep_seg:
        bx = s_['box']
        if s_['axis'] == 'h':
            yc = (bx[2] + bx[3]) / 2
            # ujung kiri
            best = None
            for ax, ob in obstacles:
                if ob is bx or not (ob[2] - 1 <= yc <= ob[3] + 1):
                    continue
                if 0 <= bx[0] - ob[1] <= SNAP:
                    best = max(best or -1e9, ob[1] - 1)
            if best is not None:
                bx[0] = int(best)
            best = None
            for ax, ob in obstacles:
                if ob is bx or not (ob[2] - 1 <= yc <= ob[3] + 1):
                    continue
                if 0 <= ob[0] - bx[1] <= SNAP:
                    best = min(best or 1e9, ob[0] + 1)
            if best is not None:
                bx[1] = int(best)
        else:
            xc = (bx[0] + bx[1]) / 2
            best = None
            for ax, ob in obstacles:
                if ob is bx or not (ob[0] - 1 <= xc <= ob[1] + 1):
                    continue
                if 0 <= bx[2] - ob[3] <= SNAP:
                    best = max(best or -1e9, ob[3] - 1)
            if best is not None:
                bx[2] = int(best)
            best = None
            for ax, ob in obstacles:
                if ob is bx or not (ob[0] - 1 <= xc <= ob[1] + 1):
                    continue
                if 0 <= ob[2] - bx[3] <= SNAP:
                    best = min(best or 1e9, ob[2] + 1)
            if best is not None:
                bx[3] = int(best)

    # sudut-L: dua ujung (h & v) yang sama-sama berhenti ≤ SNAP px sebelum titik potong garis sumbunya → sambungkan
    hs = [s_ for s_ in keep_seg if s_['axis'] == 'h']
    vs = [s_ for s_ in keep_seg if s_['axis'] == 'v']
    n_corner = 0
    for hseg in hs:
        hb = hseg['box']
        yc = (hb[2] + hb[3]) / 2
        for vseg in vs:
            vb = vseg['box']
            xc = (vb[0] + vb[1]) / 2
            dx = xc - hb[1] if xc > hb[1] else (hb[0] - xc if xc < hb[0] else 0)
            dy = yc - vb[3] if yc > vb[3] else (vb[2] - yc if yc < vb[2] else 0)
            if 0 < dx <= SNAP + 4 and 0 < dy <= SNAP + 4:
                if xc > hb[1]:
                    hb[1] = vb[1]
                else:
                    hb[0] = vb[0]
                if yc > vb[3]:
                    vb[3] = hb[3]
                else:
                    vb[2] = hb[2]
                n_corner += 1

    # dinding tangan (tipis/putus-putus/kaca yang tidak lolos detektor)
    for w in manual.get('extraWalls', []):
        (ax, ay), (bx, by) = w['px']
        t = w.get('thicknessPx', 4)
        if ay == by:
            box = [min(ax, bx), max(ax, bx), ay - t // 2, ay - t // 2 + t]
            keep_seg.append({'axis': 'h', 'box': box, 'manual': w})
        else:
            box = [ax - t // 2, ax - t // 2 + t, min(ay, by), max(ay, by)]
            keep_seg.append({'axis': 'v', 'box': box, 'manual': w})

    # ---------------------------------------------------------- bukaan
    def line_of(s):
        b_ = s['box']
        return (b_[2] + b_[3]) / 2 if s['axis'] == 'h' else (b_[0] + b_[1]) / 2

    openings = []
    tp = thin_gray.load()
    gp = gray.load()

    def arc_score(axis, g0, g1, mid, t_):
        """Cocokkan templat busur pintu: seperempat lingkaran berpusat di engsel (salah satu/kedua kusen), jari-jari ≈ lebar
        celah (tunggal) atau ½ lebar (ganda), di salah satu sisi dinding. Skor = fraksi titik busur yang tertutup garis tipis."""
        gw = g1 - g0
        best = (0.0, 0, 'single', None)
        pts = [math.radians(5 + 80 * k / 23) for k in range(24)]

        def hit(X, Y):
            for dx in (-2, -1, 0, 1, 2):
                for dy in (-2, -1, 0, 1, 2):
                    xx, yy = int(X + dx), int(Y + dy)
                    if 0 <= xx < W and 0 <= yy < H and tp[xx, yy] and not gp[xx, yy]:
                        return True
            return False

        for side in (-1, 1):
            face = mid + side * t_ / 2
            for form, hinges, radii in (('single', ((g0, 1), (g1, -1)), (gw, gw - 4, gw - 8)),
                                        ('double', ((g0, 1), (g1, -1)), (gw / 2, gw / 2 - 2, gw / 2 - 4))):
                for R in radii:
                    if R < 8:
                        continue
                    tot = 0
                    for hpos, dr in hinges:
                        hits = 0
                        for th in pts:
                            along = hpos + dr * R * math.cos(th)
                            perp = face + side * R * math.sin(th)
                            X, Y = (along, perp) if axis == 'h' else (perp, along)
                            hits += hit(X, Y)
                        sc = hits / len(pts)
                        if form == 'single':
                            if sc > best[0]:
                                best = (sc, side, 'single', 'a' if hpos == g0 else 'b')
                        else:
                            tot += sc
                    if form == 'double' and tot / 2 > best[0]:
                        best = (tot / 2, side, 'double', 'both')
        return best

    def classify_gap(axis, g0, g1, mid, t_):
        gw = g1 - g0
        # garis kaca/ambang di sumbu dinding
        hits = 0
        for k in range(g0 + 2, g1 - 2):
            found = False
            for dt in range(-int(t_ / 2) - 1, int(t_ / 2) + 2):
                X, Y = (k, int(mid + dt)) if axis == 'h' else (int(mid + dt), k)
                if 0 <= X < W and 0 <= Y < H and tp[X, Y]:
                    found = True
                    break
            hits += found
        line_frac = hits / max(1, gw - 4)
        # busur & daun pintu di kedua sisi
        arc = {}
        for side in (-1, 1):
            cnt = 0
            for k in range(g0, g1):
                for d in range(int(t_ / 2) + 3, int(gw * 1.05)):
                    X, Y = (k, int(mid + side * d)) if axis == 'h' else (int(mid + side * d), k)
                    if 0 <= X < W and 0 <= Y < H and tp[X, Y] and not gp[X, Y]:
                        cnt += 1
            arc[side] = cnt
        arcmax = max(arc.values())
        # busur seperempat lingkaran ≈ 1,57 × lebar daun (garis 1–2 px) + daun pintu ≈ lebar celah
        kind = 'door' if arcmax >= gw * 1.2 else ('window' if line_frac >= 0.6 else 'passage')
        swing = max(arc, key=arc.get) if kind == 'door' else 0
        return kind, swing, round(line_frac, 2), arcmax

    def door_leaf(o):
        """Engsel & bentuk daun pintu dari templat busur pada sisi ayun yang sudah dipilih. Skor < 0,45 = busur tidak
        cukup jelas → engsel tidak dilaporkan (renderer menggambar bukaan tanpa daun)."""
        sc, side, form, hinge = arc_score(o['axis'], o['g0'], o['g1'], o['line'], o['t'])
        if sc < 0.45:
            return None, None, round(sc, 2)
        if o.get('swing') and side != o['swing']:
            return None, None, round(sc, 2)
        return hinge, form, round(sc, 2)

    for axis in ('h', 'v'):
        cand = [s for s in keep_seg if s['axis'] == axis]
        cand.sort(key=lambda s: (round(line_of(s) / 4), s['box'][0] if axis == 'h' else s['box'][2]))
        for a in cand:
            best = None
            for c in cand:
                if c is a or abs(line_of(c) - line_of(a)) > 4 or abs(thick(c) - thick(a)) > 4:
                    continue
                if axis == 'h':
                    gap0, gap1 = a['box'][1], c['box'][0]
                else:
                    gap0, gap1 = a['box'][3], c['box'][2]
                gw = gap1 - gap0
                if 20 <= gw <= 260 and (best is None or gw < best[1] - best[0]):
                    best = (gap0, gap1, c)
            if not best:
                continue
            g0, g1, c = best
            # tidak ada dinding/kolom lain yang memotong celah
            mid = line_of(a)
            t_ = max(thick(a), thick(c))
            if axis == 'h':
                gbox = [g0 + 2, g1 - 2, mid - t_ / 2, mid + t_ / 2]
            else:
                gbox = [mid - t_ / 2, mid + t_ / 2, g0 + 2, g1 - 2]
            if any(o is not a and o is not c and overlaps(o['box'], gbox) for o in keep_seg) or any(overlaps(k, gbox) for k in keep_cols):
                continue
            kind, swing, line_frac, arcmax = classify_gap(axis, g0, g1, mid, t_)
            openings.append({'axis': axis, 'g0': g0, 'g1': g1, 'line': mid, 't': t_, 'kind': kind, 'swing': swing,
                             'lineFrac': line_frac, 'arc': arcmax, 'segs': (id(a), id(c))})
    # dedupe (a→c dan c→a)
    seen, uniq = set(), []
    for o in openings:
        key = (o['axis'], round(o['line']), o['g0'], o['g1'])
        if key not in seen:
            seen.add(key)
            uniq.append(o)
    openings = uniq

    # celah ujung-dinding → penghalang tak segaris (dinding tegak lurus / kolom / tebal berbeda): hanya diterima bila
    # ada bukti simbol (busur pintu atau garis kaca); lintasan polos tanpa simbol tidak ditebak.
    obst = [s_['box'] for s_ in keep_seg] + [c for c in keep_cols]
    n_ray = 0
    for a in keep_seg:
        ab = a['box']
        axis = a['axis']
        mid = line_of(a)
        t_ = thick(a)
        for dirn in (-1, 1):
            end = (ab[1] if dirn > 0 else ab[0]) if axis == 'h' else (ab[3] if dirn > 0 else ab[2])
            best = None
            for ob in obst:
                if ob is ab:
                    continue
                if axis == 'h':
                    if ob[3] <= mid - t_ / 2 + 1 or ob[2] >= mid + t_ / 2 - 1:
                        continue
                    d_ = ob[0] - end if dirn > 0 else end - ob[1]
                else:
                    if ob[1] <= mid - t_ / 2 + 1 or ob[0] >= mid + t_ / 2 - 1:
                        continue
                    d_ = ob[2] - end if dirn > 0 else end - ob[3]
                if 0 <= d_ and (best is None or d_ < best[0]):
                    best = (d_, ob)
            if not best or not (20 <= best[0] <= 260):
                continue
            d_, ob = best
            g0, g1 = (end, end + d_) if dirn > 0 else (end - d_, end)
            if any(o['axis'] == axis and abs(o['line'] - mid) <= 4 and o['g0'] < g1 - 2 and g0 + 2 < o['g1'] for o in openings):
                continue
            sc, side, form, hinge = arc_score(axis, g0, g1, mid, t_)
            if sc < 0.7:
                continue
            openings.append({'axis': axis, 'g0': g0, 'g1': g1, 'line': mid, 't': t_, 'kind': 'door', 'swing': side,
                             'doorScore': round(sc, 2), 'doorForm': form, 'hinge': hinge, 'segs': (id(a), None), 'ray': True})
            n_ray += 1
    print(f'  sudut-L disambung: {n_corner}; bukaan ujung-dinding: {n_ray}')
    for ov in manual.get('openingOverrides', []):
        x, y = ov['at']
        for o in openings:
            ob = [o['g0'], o['g1'], o['line'] - o['t'], o['line'] + o['t']] if o['axis'] == 'h' else [o['line'] - o['t'], o['line'] + o['t'], o['g0'], o['g1']]
            if inside([ob[0] - 4, ob[2] - 4, ob[1] + 4, ob[3] + 4], x, y):
                o['kind'] = ov['kind']
                o['override'] = ov.get('note', True)
                if 'swing' in ov:
                    o['swing'] = ov['swing']
    # 'wall': celah terdeteksi ternyata dinding menerus di denah (garis terputus oleh arsir, garis silang/miring,
    # atau salah satu garis dinding ganda) → disambung sebagai dinding tangan selebar celah, tebal = dinding inang.
    # Tanpa ini celah tetap kosong: tembus di 3D dan poligon ruang bocor lewat celah tsb.
    n_bridge = 0
    for o in openings:
        if o['kind'] != 'wall':
            continue
        t_ = int(round(o['t']))
        lo = int(round(o['line'] - o['t'] / 2))
        box = [o['g0'], o['g1'], lo, lo + t_] if o['axis'] == 'h' else [lo, lo + t_, o['g0'], o['g1']]
        keep_seg.append({'axis': o['axis'], 'box': box, 'manual': {'note': o['override'] if isinstance(o['override'], str) else None}})
        n_bridge += 1
    if n_bridge:
        print(f'  celah bukan-bukaan disambung jadi dinding: {n_bridge}')
    openings = [o for o in openings if o['kind'] not in ('none', 'wall')]
    # Bukaan otomatis yang pusatnya di dalam kotak tangga/lift = celah antar garis anak tangga atau
    # silang sangkar lift, bukan pintu. Pintu tangga/lift ada di tepi kotak → tidak kena (inset 8 px).
    inner_boxes = [s_['boxPx'] for s_ in manual.get('stairs', []) + manual.get('lifts', [])]

    def centre(o):
        return ((o['g0'] + o['g1']) / 2, o['line']) if o['axis'] == 'h' else (o['line'], (o['g0'] + o['g1']) / 2)

    def in_inner_box(o):
        cx_, cy_ = centre(o)
        return any(b[0] + 8 < cx_ < b[2] - 8 and b[1] + 8 < cy_ < b[3] - 8 for b in inner_boxes)

    n_box = len(openings)
    openings = [o for o in openings if o.get('override') or not in_inner_box(o)]
    n_box -= len(openings)
    # Satu celah = satu bukaan. Garis ganda dinding membuat celah yang sama terdeteksi dua kali
    # (selisih garis ≤ 10 px); bukaan manual menggantikan deteksi otomatis di celah yang sama.
    extra = [{**ov, 'override': ov.get('note', True)} for ov in manual.get('extraOpenings', [])]

    def same_gap(o, p):
        span = min(o['g1'], p['g1']) - max(o['g0'], p['g0'])
        return o['axis'] == p['axis'] and abs(o['line'] - p['line']) <= 10 and span > 0.5 * min(o['g1'] - o['g0'], p['g1'] - p['g0'])

    keep_idx = []
    for i in sorted(range(len(openings)), key=lambda i: (not openings[i].get('override'), bool(openings[i].get('ray')), i)):
        o = openings[i]
        if any(same_gap(o, p) for p in extra) or any(same_gap(o, openings[j]) for j in keep_idx):
            continue
        keep_idx.append(i)
    n_dup = len(openings) - len(keep_idx)
    keep_set = set(keep_idx)
    openings = [o for i, o in enumerate(openings) if i in keep_set] + extra
    if n_box or n_dup:
        print(f'  bukaan di dalam kotak tangga/lift dibuang: {n_box}; bukaan kembar disatukan: {n_dup}')
    for o in openings:
        if o['kind'] == 'door' and 'hinge' not in o:
            o['hinge'], o['doorForm'], o['doorScore'] = door_leaf(o)

    # ---------------------------------------------------------- raster ruang
    S = SCALE
    grid = Image.new('L', (W // S + 1, H // S + 1), 0)
    gd = ImageDraw.Draw(grid)

    def rect(box, val=255):
        gd.rectangle((box[0] / S, box[2] / S, (box[1] - 1) / S, (box[3] - 1) / S), fill=val)

    for s in keep_seg:
        # partisi movable (manual `roomTransparent`): tetap dirender, tetapi tidak membelah poligon ruang (satu label = satu ruang)
        if not (s.get('manual') or {}).get('roomTransparent'):
            rect(s['box'])
    for c in keep_cols:
        rect(c)
    # lintasan polos ≥ 2,4 m tanpa simbol = dua ujung dinding segaris di seberang koridor, bukan bukaan → dibuang
    n_wide = len(openings)
    openings = [o for o in openings if o.get('override') or not (o['kind'] == 'passage' and (o['g1'] - o['g0']) / ppc / 100 >= 2.4)]
    if n_wide - len(openings):
        print(f'  lintasan lebar tanpa simbol dibuang: {n_wide - len(openings)}')
    for o in openings:
        if o['axis'] == 'h':
            rect([o['g0'] - 1, o['g1'] + 1, o['line'] - 2, o['line'] + 2])
        else:
            rect([o['line'] - 2, o['line'] + 2, o['g0'] - 1, o['g1'] + 1])
    for e in manual.get('closures', []):
        (ax, ay), (bx, by) = e['px']
        gd.line((ax / S, ay / S, bx / S, by / S), fill=255, width=2)
    # ruang luncur lift (simbol garis tipis) & zona void = kotak tangan → batas ruang virtual
    # (opsional per lantai: kotak tangga juga — tangga yang terbuka ke koridor/lobi tanpa dinding)
    boundary_boxes = manual.get('lifts', []) + manual.get('voids', []) + (manual.get('stairs', []) if manual.get('stairBoxesAsBoundaries') else [])
    for l_ in boundary_boxes:
        x0_, y0_, x1_, y1_ = l_['boxPx']
        gd.rectangle((x0_ / S, y0_ / S, x1_ / S, y1_ / S), outline=255, width=2)
    # tutup celah ≤ 8 px (sambungan kolom–dinding/kusen yang meleset); poligon ruang menyusut ±10 cm dari muka dinding —
    # dapat diterima karena lantai 3D digambar dari slab, poligon ruang hanya untuk sorotan/label
    grid = grid.filter(ImageFilter.MaxFilter(5))
    gd = ImageDraw.Draw(grid)
    walls_grid = grid.copy()
    walls_grid.save(out_dir / f'{opts.floor}-walls-grid.png')  # diagnostik: raster ruang (0 = bebas, 255 = dinding/penutup)

    rooms_out = []
    room_vals = {}
    cell_m2 = (S / ppc / 100) ** 2
    # label komponen sel kosong berbasis run (cepat; ImageDraw.floodfill murni Python terlalu lambat untuk area bocor)
    Wg, Hg = grid.size
    gbytes = grid.tobytes()
    run_rows = []           # per baris: [(x0, x1, id)]
    rparent = []
    rarea = []

    def rfind(i):
        while rparent[i] != i:
            rparent[i] = rparent[rparent[i]]
            i = rparent[i]
        return i

    prev = []
    for y in range(Hg):
        row = gbytes[y * Wg:(y + 1) * Wg]
        cur_ = []
        k = 0
        for m_ in re.finditer(rb'\x00+', row):
            x0, x1 = m_.start(), m_.end()
            rid = len(rparent)
            rparent.append(rid)
            rarea.append(x1 - x0)
            while k < len(prev) and prev[k][1] <= x0:
                k += 1
            kk = k
            while kk < len(prev) and prev[kk][0] < x1:
                a_, b_ = rfind(prev[kk][2]), rfind(rid)
                if a_ != b_:
                    rparent[b_] = a_
                    rarea[a_] += rarea[b_]
                kk += 1
            cur_.append((x0, x1, rid))
        run_rows.append(cur_)
        prev = cur_

    def comp_at(cx, cy):
        for x0, x1, rid in run_rows[cy]:
            if x0 <= cx < x1:
                return rfind(rid)
        return None

    def comp_mask(c):
        mk = Image.new('L', (Wg, Hg), 0)
        md = ImageDraw.Draw(mk)
        for y, rr in enumerate(run_rows):
            for x0, x1, rid in rr:
                if rfind(rid) == c:
                    md.line((x0, y, x1 - 1, y), fill=255)
        return mk

    outside = comp_at(0, 0)
    if opts.components:
        # diagnostik penentuan seed: semua region tertutup ≥ 1 m² dengan nomor, bbox & titik dalam (px denah asli)
        comps = {}
        for y, rr in enumerate(run_rows):
            for x0, x1, rid in rr:
                c = rfind(rid)
                if c == outside:
                    continue
                e = comps.setdefault(c, {'bbox': [x0, y, x1, y], 'runs': []})
                bb_ = e['bbox']
                bb_[0], bb_[1], bb_[2], bb_[3] = min(bb_[0], x0), min(bb_[1], y), max(bb_[2], x1), max(bb_[3], y)
                e['runs'].append((y, x0, x1))
        listing = []
        for c, e in comps.items():
            area = rarea[c] * cell_m2
            if area < 1.0:
                continue
            cy_ = (e['bbox'][1] + e['bbox'][3]) / 2
            y_, x0_, x1_ = min(e['runs'], key=lambda r_: (abs(r_[0] - cy_), -(r_[2] - r_[1])))
            listing.append({'n': 0, 'areaM2': round(area, 1), 'seed': [(x0_ + x1_) // 2 * S, y_ * S],
                            'bboxPx': [v_ * S for v_ in e['bbox']]})
        listing.sort(key=lambda e: (e['bboxPx'][1] // 150, e['bboxPx'][0]))
        for k, e in enumerate(listing, 1):
            e['n'] = k
        (out_dir / f'{opts.floor}-components.json').write_text(json.dumps(listing, indent=1))
        cim = im.copy()
        cd = ImageDraw.Draw(cim, 'RGBA')
        for s in keep_seg:
            b_ = s['box']
            cd.rectangle((b_[0], b_[2], b_[1] - 1, b_[3] - 1), fill=(40, 80, 220, 120))
        for o in openings:
            if o['axis'] == 'h':
                cd.rectangle((o['g0'], o['line'] - 5, o['g1'], o['line'] + 5), outline=(0, 170, 0, 230), width=3)
            else:
                cd.rectangle((o['line'] - 5, o['g0'], o['line'] + 5, o['g1']), outline=(0, 170, 0, 230), width=3)
        for e in listing:
            x_, y_ = e['seed']
            cd.ellipse((x_ - 9, y_ - 9, x_ + 9, y_ + 9), fill=(255, 0, 0, 220))
            cd.text((x_ + 12, y_ - 8), f"{e['n']} ({e['areaM2']:.0f})", fill=(200, 0, 0, 255))
        cim.save(out_dir / f'{opts.floor}-components.png')
        print(f'  komponen tertutup ≥ 1 m²: {len(listing)} → {out_dir / (opts.floor + "-components.png")}')
    by_comp = {}
    stair_box = {s_['id']: s_['boxPx'] for s_ in manual.get('stairs', [])}
    traced = []
    for room in manual['rooms']:
        poly = room.get('polygonPx') or (lambda b: b and [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]])(stair_box.get(room['id']))
        if poly:
            # ruang tangga (kotak tangga tangan) & ruang berbilik: poligon langsung, tanpa flood fill
            area = abs(shoelace([tuple(q) for q in poly])) / (ppc * 100) ** 2
            traced.append({**room, 'polygonPx': [tuple(q) for q in poly], 'areaM2': round(area, 1), 'cells': 0, 'leak': False,
                           'polygonMethod': 'manual-trace'})
            continue
        sx, sy = room['seed']
        c = comp_at(sx // S, sy // S)
        if c is None:
            # seed menimpa garis/teks dinding: geser ke sel kosong terdekat (≤ 12 px) dan laporkan
            near = None
            for r_ in range(1, 7):
                for dx in range(-r_, r_ + 1):
                    for dy in (-r_, r_):
                        for X, Y in ((sx // S + dx, sy // S + dy), (sx // S + dy, sy // S + dx)):
                            if near is None and 0 <= X < Wg and 0 <= Y < Hg and comp_at(X, Y) is not None:
                                near = (X, Y)
                if near:
                    break
            if not near:
                print(f'  ! seed {room["id"]} jatuh di dinding — geser seed')
                continue
            print(f'  ~ seed {room["id"]} digeser {abs(near[0] * S - sx) + abs(near[1] * S - sy)} px dari dinding')
            room = {**room, 'seed': [near[0] * S, near[1] * S]}
            c = comp_at(*near)
        by_comp.setdefault(c, []).append(room)
    src_small = im.resize((Wg, Hg))
    leaks = []
    fill_list = []
    for c, rs in by_comp.items():
        area = rarea[c] * cell_m2
        lims = [r_.get('maxAreaM2') for r_ in rs if r_.get('maxAreaM2')]
        bad = len(rs) > 1 or c == outside or (lims and area > min(lims))
        if not bad:
            fill_list.append((c, rs[0]))
            continue
        ids = [r_['id'] for r_ in rs]
        leaks.append(ids)
        why = 'menyatu dengan luar' if c == outside else (f'{len(rs)} seed satu region' if len(rs) > 1 else f'{area:.0f} m² > {min(lims)}')
        mk = comp_mask(c)
        bb = mk.getbbox()
        print(f'  ! bocor: {", ".join(ids)} — {why}; bbox px {[v_ * S for v_ in bb]}')
        pad = 40
        cb = (max(0, bb[0] - pad), max(0, bb[1] - pad), min(Wg, bb[2] + pad), min(Hg, bb[3] + pad))
        base = src_small.crop(cb).convert('RGBA')
        base.paste(Image.new('RGBA', base.size, (255, 0, 0, 90)), (0, 0), mk.crop(cb).point(lambda p: 90 if p else 0))
        bd = ImageDraw.Draw(base)
        for r_ in rs:
            px_, py_ = r_['seed'][0] // S - cb[0], r_['seed'][1] // S - cb[1]
            bd.ellipse((px_ - 5, py_ - 5, px_ + 5, py_ + 5), fill=(0, 0, 255, 255))
            bd.text((px_ + 7, py_ - 5), r_['id'], fill=(0, 0, 200, 255))
        base.convert('RGB').save(out_dir / f'leak-{ids[0]}.png')
    val = 1
    for c, room in fill_list:
        gd.bitmap((0, 0), comp_mask(c), fill=val)
        room_vals[room['id']] = val
        val += 1
        if val >= 250:
            sys.exit('terlalu banyak ruang')
    # luar
    if outside is not None:
        gd.bitmap((0, 0), comp_mask(outside), fill=254)
    import colorsys
    pal = [0, 0, 0] * 256
    for v_ in range(1, 250):
        rr, gg, bb_ = colorsys.hsv_to_rgb((v_ * 0.6180339) % 1, 0.55, 0.95)
        pal[v_ * 3:v_ * 3 + 3] = [int(rr * 255), int(gg * 255), int(bb_ * 255)]
    pal[0:3] = [255, 255, 255]
    pal[254 * 3:255 * 3] = [235, 235, 235]
    pal[255 * 3:256 * 3] = [20, 20, 20]
    reg = grid.copy()
    reg.putpalette(pal)
    reg = reg.convert('RGB')
    rd = ImageDraw.Draw(reg)
    for room in manual['rooms']:
        sx, sy = room['seed']
        v_ = room_vals.get(room['id'])
        rd.text((sx // S - 30, sy // S - 4), (room['id'] if v_ else '!' + room['id'])[:24], fill=(0, 0, 0) if v_ else (255, 0, 0))
    reg.save(out_dir / f'{opts.floor}-regions.png')
    dbg = Image.merge('RGB', (grid.point(lambda p: 255 if p == 255 else (200 if p == 254 else 0)),
                              grid.point(lambda p: 255 if p == 255 else (p * 37) % 200 if 0 < p < 250 else 0),
                              grid.point(lambda p: 255 if p == 255 else (p * 91) % 200 if 0 < p < 250 else 0)))
    dbg.save(out_dir / f'{opts.floor}-grid.png')

    hist = grid.histogram()
    for room in manual['rooms']:
        v = room_vals.get(room['id'])
        if v is None:
            continue
        cells = hist[v]
        bbox = grid.point(lambda p, v=v: 255 if p == v else 0).getbbox()
        if bbox is None:
            continue
        poly_cells = region_polygon(grid, v, (bbox[0], bbox[1], bbox[2] - 1, bbox[3] - 1))
        poly_px = [(x * S, y * S) for x, y in poly_cells]
        area = cells * (S / ppc / 100) ** 2
        touches_outside = bbox[0] == 0 or bbox[1] == 0
        rooms_out.append({**room, 'polygonPx': poly_px, 'areaM2': round(area, 1), 'cells': cells, 'leak': touches_outside})
        lim = room.get('maxAreaM2')
        if lim and area > lim:
            print(f'  ! {room["id"]}: luas {area:.1f} m² > batas {lim} — kemungkinan bocor')

    rooms_out.extend(traced)
    order = {r_['id']: k for k, r_ in enumerate(manual['rooms'])}
    rooms_out.sort(key=lambda r_: order[r_['id']])
    # tepi slab = komplemen area luar (raster terdilatasi supaya celah kecil tertutup)
    outer = walls_grid.filter(ImageFilter.MaxFilter(5))
    ImageDraw.floodfill(outer, (0, 0), 128)
    slab_mask = outer.point(lambda p: 0 if p == 128 else 255)
    # area berlabel di luar pelat lantai (mis. LANDSCAPE −1.50 yang terbingkai garis) → dikeluarkan dari pelat; tercatat
    if manual.get('slabExcludeBoxes'):
        sd_ = ImageDraw.Draw(slab_mask)
        for e_ in manual['slabExcludeBoxes']:
            x0_, y0_, x1_, y1_ = e_['boxPx']
            sd_.rectangle((x0_ / S, y0_ / S, x1_ / S, y1_ / S), fill=0)
    sb = slab_mask.getbbox()
    slab_cells = region_polygon(slab_mask, 255, (sb[0], sb[1], sb[2] - 1, sb[3] - 1)) if sb else []
    # kompensasi dilatasi 2 sel: tepi luar didorong kembali (kasar; tepi slab = muka luar dinding/teritis)
    slab_px = [(x * S, y * S) for x, y in slab_cells]

    # ---------------------------------------------------------- perabot
    green_blobs = [bb for bb in blobs(green.filter(ImageFilter.MaxFilter(3))) if (bb[1] - bb[0]) * (bb[3] - bb[2]) >= 120]
    furniture = []
    for bb in green_blobs:
        furniture.append({'box': bb[:4], 'source': 'plan-symbol-green'})
    for bb in gray_furniture:
        if (bb[1] - bb[0]) * (bb[3] - bb[2]) >= 200:
            furniture.append({'box': bb, 'source': 'plan-symbol-gray'})
    furniture = [f for f in furniture if not any(inside(e['box'], (f['box'][0] + f['box'][1]) / 2, (f['box'][2] + f['box'][3]) / 2)
                                              for e in manual.get('excludeFurnitureBoxes', []))]
    gpx = grid.load()
    vals_room = {v: k for k, v in room_vals.items()}
    for f in furniture:
        cx, cy = (f['box'][0] + f['box'][1]) / 2, (f['box'][2] + f['box'][3]) / 2
        f['roomId'] = vals_room.get(gpx[int(cx // S), int(cy // S)])

    # ---------------------------------------------------------- klasifikasi dinding
    def sample(x, y):
        X, Y = int(x // S), int(y // S)
        if 0 <= X < grid.width and 0 <= Y < grid.height:
            return gpx[X, Y]
        return 254

    room_cat = {r['id']: r['category'] for r in manual['rooms']}
    SOFF = 9  # px — titik sampel sisi dinding harus melewati dilatasi raster ruang (4 px)

    def side_kind(v):
        if v == 254:
            return 'outside'
        rid = vals_room.get(v)
        if rid is None:
            return 'wall'
        return 'ledge' if room_cat.get(rid) == 'ledge' else 'room'

    def same_room_both_sides(s):
        b_ = s['box']
        for k in range(5):
            f = (k + 0.5) / 5
            if s['axis'] == 'h':
                x = b_[0] + (b_[1] - b_[0]) * f
                a_, c_ = sample(x, b_[2] - SOFF), sample(x, b_[3] + SOFF)
            else:
                y = b_[2] + (b_[3] - b_[2]) * f
                a_, c_ = sample(b_[0] - SOFF, y), sample(b_[1] + SOFF, y)
            if a_ != c_ or a_ not in vals_room:
                return False
        return True

    walls = []
    for i, s in enumerate(keep_seg):
        b_ = s['box']
        t_ = thick(s)
        kinds = Counter()
        n = 5
        for k in range(n):
            f = (k + 0.5) / n
            if s['axis'] == 'h':
                x = b_[0] + (b_[1] - b_[0]) * f
                pair = (sample(x, b_[2] - SOFF), sample(x, b_[3] + SOFF))
            else:
                y = b_[2] + (b_[3] - b_[2]) * f
                pair = (sample(b_[0] - SOFF, y), sample(b_[1] + SOFF, y))
            ks = tuple(sorted(side_kind(p) for p in pair))
            kinds[ks] += 1
        ks = kinds.most_common(1)[0][0]
        if not s.get('main') and not s.get('manual') and same_room_both_sides(s):
            # batang pejal terisolasi yang kedua sisinya ruang yang sama = simbol perabot abu-abu (meja/lemari), bukan dinding
            furniture.append({'box': list(b_), 'source': 'plan-symbol-gray', 'roomId': vals_room.get(sample((b_[0] + b_[1]) / 2, b_[2] - SOFF) if s['axis'] == 'h' else sample(b_[0] - SOFF, (b_[2] + b_[3]) / 2))})
            continue
        if 'room' in ks and ('outside' in ks or 'ledge' in ks):
            kind = 'exterior'
        elif ks == ('room', 'room') or ks == ('room', 'wall') or ks == ('wall', 'wall'):
            kind = 'interior'
        else:
            kind = 'ledge-edge'
        if s.get('manual'):
            kind = s['manual'].get('kind', kind)
        if s['axis'] == 'h':
            a_, c_ = to_m(b_[0], (b_[2] + b_[3]) / 2), to_m(b_[1], (b_[2] + b_[3]) / 2)
        else:
            a_, c_ = to_m((b_[0] + b_[1]) / 2, b_[2]), to_m((b_[0] + b_[1]) / 2, b_[3])
        walls.append({
            'id': None, 'kind': kind, 'a': a_, 'b': c_, 'thickness': max(0.1, round(len_m(t_) / 0.05) * 0.05),
            'construction': 'manual' if s.get('manual') else ('hollow' if s.get('hollow') or s.get('fill', 1) < 0.8 else 'solid'),
            'confidence': 'OBSERVED', 'thicknessConfidence': 'ESTIMATED',
            'method': 'manual-trace' if s.get('manual') else 'auto-raster',
            **({'note': s['manual'].get('note')} if s.get('manual') and s['manual'].get('note') else {}),
            '_px': b_,
        })
    # gabungkan potongan segaris (sumbu & garis ±2 px, tebal, jenis & konstruksi sama, bersentuhan ≤ 3 px)
    merged_w = []
    for w in sorted(walls, key=lambda w: (w['_px'][2] if abs(w['a'][1] - w['b'][1]) < 1e-6 else w['_px'][0], w['_px'][0], w['_px'][2])):
        hz = abs(w['a'][1] - w['b'][1]) < 1e-6
        for o in merged_w:
            ohz = abs(o['a'][1] - o['b'][1]) < 1e-6
            if ohz != hz or o['kind'] != w['kind'] or o['construction'] != w['construction'] or o['thickness'] != w['thickness'] \
                    or o['method'] != w['method'] or o.get('note') != w.get('note'):
                continue
            op, wp = o['_px'], w['_px']
            if hz and abs((op[2] + op[3]) - (wp[2] + wp[3])) <= 4 and wp[0] <= op[1] + 3 and op[0] <= wp[1] + 3:
                op[0], op[1] = min(op[0], wp[0]), max(op[1], wp[1])
                o['a'], o['b'] = to_m(op[0], (op[2] + op[3]) / 2), to_m(op[1], (op[2] + op[3]) / 2)
                break
            if not hz and abs((op[0] + op[1]) - (wp[0] + wp[1])) <= 4 and wp[2] <= op[3] + 3 and op[2] <= wp[3] + 3:
                op[2], op[3] = min(op[2], wp[2]), max(op[3], wp[3])
                o['a'], o['b'] = to_m((op[0] + op[1]) / 2, op[2]), to_m((op[0] + op[1]) / 2, op[3])
                break
        else:
            merged_w.append(w)
    walls = merged_w
    walls.sort(key=lambda w: (w['a'][1], w['a'][0]))
    for n_, w in enumerate(walls, 1):
        w['id'] = f'{opts.floor}-w-{n_:03d}'

    def wall_for(o):
        """Dinding tempat bukaan berada = segmen terdekat yang segaris."""
        best, bd = None, 1e9
        for w in walls:
            p = w['_px']
            if o['axis'] == 'h' and p[3] - p[2] <= MAX_T and abs((p[2] + p[3]) / 2 - o['line']) < 5:
                d = min(abs(p[1] - o['g0']), abs(p[0] - o['g1']))
            elif o['axis'] == 'v' and p[1] - p[0] <= MAX_T and abs((p[0] + p[1]) / 2 - o['line']) < 5:
                d = min(abs(p[3] - o['g0']), abs(p[2] - o['g1']))
            else:
                continue
            if d < bd:
                bd, best = d, w
        return best

    def same_room_across(o):
        mid_ = (o['g0'] + o['g1']) / 2
        off = o['t'] / 2 + SOFF
        a_ = sample(mid_, o['line'] - off) if o['axis'] == 'h' else sample(o['line'] - off, mid_)
        c_ = sample(mid_, o['line'] + off) if o['axis'] == 'h' else sample(o['line'] + off, mid_)
        return a_ == c_ and a_ in vals_room

    n_drop = len(openings)
    openings = [o for o in openings if o.get('override') or not same_room_across(o)]
    n_drop -= len(openings)
    if n_drop:
        print(f'  bukaan di dalam satu ruang (celah antar simbol perabot) dibuang: {n_drop}')
    opens = []
    for n_, o in enumerate(sorted(openings, key=lambda o: (o['line'], o['g0'])), 1):
        if o['axis'] == 'h':
            a_, c_ = to_m(o['g0'], o['line']), to_m(o['g1'], o['line'])
        else:
            a_, c_ = to_m(o['line'], o['g0']), to_m(o['line'], o['g1'])
        host = wall_for(o)
        width = len_m(o['g1'] - o['g0'])
        kind = o['kind']
        if kind == 'door' and width >= 1.3:
            kind = 'double-door'
        opens.append({
            'id': f'{opts.floor}-o-{n_:03d}', 'kind': kind, 'a': a_, 'b': c_, 'width': width,
            'wallId': host['id'] if host else None, 'wallKind': host['kind'] if host else None,
            'thickness': host['thickness'] if host else round(len_m(o['t']), 2),
            'swingSide': o.get('swing', 0),
            **({'hinge': o['hinge'], 'leaf': o.get('doorForm') or ('double' if o['hinge'] == 'both' else 'single'),
                'leafConfidence': 'OBSERVED' if not o.get('override') or o.get('arc') else 'ESTIMATED'}
               if kind in ('door', 'double-door') and o.get('hinge') else {}),
            'confidence': 'OBSERVED',
            'heightConfidence': 'ESTIMATED',
            'method': 'manual-trace' if o.get('override') and not o.get('arc') else 'auto-raster',
            **({'note': o['override']} if isinstance(o.get('override'), str) else {}),
            '_px': [o['g0'], o['g1'], o['line']],
        })

    rooms_json = []
    for r_ in rooms_out:
        poly_m = [to_m(x, y) for x, y in r_['polygonPx']]
        # Luas = luas poligon (bukan jumlah sel isi: sel di bawah garis perabot ikut dihitung).
        # Poligon ±10 cm di dalam muka dinding → luas sedikit di bawah luas antar-muka dinding.
        area_m = abs(shoelace([tuple(q) for q in poly_m])) if len(poly_m) >= 3 else 0.0
        rooms_json.append({
            'id': f'{opts.floor}-r-{r_["id"]}', 'name': r_['name'], 'labelOnPlan': r_.get('labelOnPlan'),
            'labelStatus': r_['labelStatus'], 'category': r_['category'],
            'polygon': poly_m, 'areaM2': round(area_m, 1),
            'polygonMethod': r_.get('polygonMethod', 'auto-raster-fill'),
            'confidence': r_.get('confidence', 'OBSERVED'), 'nameConfidence': r_.get('nameConfidence', 'VERIFIED' if r_['labelStatus'] == 'clear' else 'ESTIMATED'),
            'finish': r_.get('finish'),
            **({k: r_[k] for k in ('note', 's04Code', 'evidence') if r_.get(k)}),
        })

    fixtures = []
    for n_, f in enumerate(sorted(furniture, key=lambda f: (f['box'][2], f['box'][0])), 1):
        bx = f['box']
        w_m, d_m = len_m(bx[1] - bx[0]), len_m(bx[3] - bx[2])
        fixtures.append({
            'id': f'{opts.floor}-f-{n_:03d}', 'source': f['source'], 'roomId': f'{opts.floor}-r-{f["roomId"]}' if f['roomId'] else None,
            'center': to_m((bx[0] + bx[1]) / 2, (bx[2] + bx[3]) / 2), 'size': [w_m, d_m],
            'positionConfidence': 'OBSERVED', 'illustrative': True,
        })

    def box_m(bx):
        a_ = to_m(bx[0], bx[1])
        b_ = to_m(bx[2], bx[3])
        return [a_[0], a_[1], b_[0], b_[1]]

    result = {
        'schemaVersion': 1,
        'floorId': opts.floor,
        'generatedBy': 'frontend/scripts/campus-map/floor-plans/extract.py',
        'source': {'file': entry['file'], 'sha256': sha, 'pixelSize': [W, H], 'pxPerCm': ppc,
                   'originPx': [ox, oy], 'calibration': cal['method'], 'maxResidualCm': cal['maxResidualCm']},
        'frame': {'units': 'meter', 'x': 'timur (as X1 = 0)', 'y': 'selatan (as Y1 = 0) — arah bawah denah',
                  'yScale': 'ESTIMATED (skala X dipakai untuk Y; isotropik)'},
        'levelM': entry['levelM'],
        'levelConfidence': 'VERIFIED',
        'floorToFloorM': manual['floorToFloorM'],
        'grid': {'x': inventory['sharedGrid']['xAxes']['offsetsM'], 'y': inventory['sharedGrid']['yAxes']['offsetsM'],
                 'xConfidence': 'VERIFIED', 'yConfidence': 'ESTIMATED'},
        'slab': {'outline': [to_m(x, y) for x, y in slab_px], 'thicknessM': manual['slabThicknessM'],
                 'confidence': 'OBSERVED', 'thicknessConfidence': 'ESTIMATED',
                 **({'exclusions': [{'id': e_['id'], 'box': box_m(e_['boxPx']), 'note': e_['note']}
                                    for e_ in manual['slabExcludeBoxes']]} if manual.get('slabExcludeBoxes') else {})},
        'walls': [{k: v for k, v in w.items() if not k.startswith('_')} for w in walls],
        'columns': [{'id': f'{opts.floor}-c-{n_:03d}', 'center': to_m((c[0] + c[1]) / 2, (c[2] + c[3]) / 2),
                     'size': [len_m(c[1] - c[0]), len_m(c[3] - c[2])], 'confidence': 'OBSERVED'}
                    for n_, c in enumerate(sorted(keep_cols, key=lambda c: (c[2], c[0])), 1)],
        'openings': [{k: v for k, v in o.items() if not k.startswith('_')} for o in opens],
        'rooms': rooms_json,
        'stairs': [{**s_, 'box': box_m(s_['boxPx'])} for s_ in manual.get('stairs', [])],
        'lifts': [{**l_, 'box': box_m(l_['boxPx'])} for l_ in manual.get('lifts', [])],
        'zones': [{**z, 'box': box_m(z['boxPx'])} for z in manual.get('zones', [])],
        'voids': [{**v_, 'box': box_m(v_['boxPx'])} for v_ in manual.get('voids', [])],
        'fixtures': fixtures,
        'notes': manual.get('notes', []),
    }
    for key in ('stairs', 'lifts', 'zones', 'voids'):
        for item in result[key]:
            item.pop('boxPx', None)

    out_json = Path(opts.json_dir) / f'{opts.floor}.json' if opts.json_dir else DATA_DIR / f'{opts.floor}.json'
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')

    # ---------------------------------------------------------- diagnostik
    ov = im.copy()
    d = ImageDraw.Draw(ov, 'RGBA')
    colors = {'exterior': (220, 40, 40, 150), 'interior': (40, 80, 220, 150), 'ledge-edge': (240, 160, 0, 170),
              'partition': (150, 40, 200, 170), 'void-edge': (0, 170, 170, 170)}
    for w in walls:
        b_ = w['_px']
        d.rectangle((b_[0], b_[2], b_[1] - 1, b_[3] - 1), fill=colors.get(w['kind'], (0, 0, 0, 150)))
    for c in keep_cols:
        d.rectangle((c[0], c[2], c[1] - 1, c[3] - 1), fill=(90, 90, 90, 200))
    ocol = {'door': (0, 170, 0, 230), 'double-door': (0, 120, 0, 230), 'window': (0, 160, 255, 230), 'passage': (255, 0, 200, 230)}
    for o in opens:
        g0, g1, line = o['_px']
        if abs(o['a'][1] - o['b'][1]) < 1e-6:
            d.rectangle((g0, line - 5, g1, line + 5), outline=ocol[o['kind']], width=3)
        else:
            d.rectangle((line - 5, g0, line + 5, g1), outline=ocol[o['kind']], width=3)
    for f in furniture:
        bx = f['box']
        d.rectangle((bx[0], bx[2], bx[1], bx[3]), outline=(255, 120, 0, 200) if f['source'].endswith('gray') else (0, 200, 120, 160), width=2)
    ov.save(out_dir / f'{opts.floor}-overlay.png')

    rm = im.copy().convert('RGBA')
    layer = Image.new('RGBA', rm.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    import colorsys
    for k, r_ in enumerate(rooms_out):
        hue = (k * 0.137) % 1
        rr, gg, bb_ = [int(c * 255) for c in colorsys.hsv_to_rgb(hue, 0.6, 0.95)]
        if len(r_['polygonPx']) >= 3:
            ld.polygon(r_['polygonPx'], fill=(rr, gg, bb_, 90), outline=(rr // 2, gg // 2, bb_ // 2, 255))
        ld.text((r_['seed'][0] - 20, r_['seed'][1]), r_['id'][:22], fill=(0, 0, 0, 255))
    if slab_px:
        ld.line(slab_px + [slab_px[0]], fill=(255, 0, 0, 255), width=3)
    Image.alpha_composite(rm, layer).convert('RGB').save(out_dir / f'{opts.floor}-rooms.png')

    print(f'{opts.floor}: dinding {len(walls)} ({dict(Counter(w["kind"] for w in walls))}), kolom {len(keep_cols)}, '
          f'bukaan {len(opens)} ({dict(Counter(o["kind"] for o in opens))}), ruang {len(rooms_json)}, perabot {len(fixtures)}')
    print('→', out_json)
    print('→', out_dir)


if __name__ == '__main__':
    main()
