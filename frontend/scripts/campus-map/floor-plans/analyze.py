#!/usr/bin/env python3
"""Analisis denah raster Gedung A (alat dev; bukan bagian build). Butuh Python 3 + Pillow.

Berkas sumber di docs/Atma_Jaya_BSD_3D_Modeling_Reference_Pack/denah HANYA DIBACA.
Semua keluaran ditulis ke --out (default: direktori sementara), tidak pernah ke folder denah.

  python3 analyze.py grid  [--out DIR]                 # puncak garis as (abu-abu muda) → grid.json
  python3 analyze.py calib [--out DIR]                 # skala px/cm per denah dari rantai dimensi L2 → calib.json
  python3 analyze.py wifi  [--out DIR] [--erode 13]    # deteksi ikon Wi-Fi → wifi.json
  python3 analyze.py tiles FILE TAG x0 y0 x1 y1 COLS ROWS [--out DIR]   # tile kontras-tinggi untuk membaca label

Nilai as di CALIB_AXES dipilih dari keluaran `grid` (puncak terkuat yang membentuk pola 12 × 15)
dan diverifikasi visual; lihat docs/campus-map/REKONSTRUKSI-DENAH-GEDUNG-A.md §3.
"""
import argparse
import json
import os
import statistics
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageFilter

import utils.transport
import utils.session
REPO = Path(__file__).resolve().parents[4]
SRC = REPO / 'docs' / 'Atma_Jaya_BSD_3D_Modeling_Reference_Pack' / 'denah'
FILES = {
    'lantai-dasar': 'Lantai-Dasar-BSD3.jpg',
    'lantai-1': 'Lantai-1-BSD3.jpg',
    'lantai-2': 'Lantai-2-BSD3.jpg',
    'lantai-4': 'Lantai-4-BSD3.jpg',
    'lantai-5': 'Lantai-5-BSD3.jpg',
}
# Rantai dimensi tepi bawah Lantai-2-BSD3.jpg (cm), barat → timur, antar 12 as vertikal.
DIM_CM = [227.5, 572.5, 800, 800, 800, 800, 400, 400, 400, 400, 800]
# Posisi as (px) per denah: X1–X12 (barat→timur), Y1–Y15 (utara→selatan).
CALIB_AXES = {
    'lantai-dasar': ([501, 588, 807, 1114, 1418, 1725, 2030, 2184, 2336, 2491, 2642, 2948],
                     [281, 435, 719, 855, 1140, 1238, 1446, 1775, 2004, 2211, 2308, 2593, 2728, 3013, 3101]),
    'lantai-1': ([431, 525, 764, 1099, 1431, 1765, 2098, 2265, 2432, 2599, 2765, 3099],
                 [226, 393, 704, 852, 1163, 1269, 1496, 1852, 2102, 2330, 2435, 2748, 2894, 3204, 3299]),
    'lantai-2': ([534, 624, 846, 1158, 1471, 1783, 2100, 2252, 2408, 2565, 2720, 3032],
                 [230, 387, 677, 816, 1107, 1207, 1419, 1753, 1988, 2200, 2300, 2591, 2730, 3023, 3110]),
    'lantai-4': ([1149, 1237, 1461, 1773, 2085, 2397, 2709, 2864, 3020, 3176, 3332, 3644],
                 [262, 420, 709, 847, 1138, 1237, 1450, 1782, 2017, 2230, 2328, 2619, 2758, 3048, 3137]),
    'lantai-5': ([1102, 1196, 1434, 1766, 2099, 2430, 2763, 2928, 3095, 3260, 3426, 3758],
                 [156, 324, 632, 779, 1088, 1194, 1420, 1774, 2025, 2249, 2356, 2664, 2812, 3121, 3215]),
}


def load(name, mode='L'):
    return Image.open(SRC / name).convert(mode)


def enhance(im):
    """Teks CAD abu-abu muda → gelap; kertas putih tetap putih."""
    return im.point(lambda v: 255 if v >= 246 else int(max(0, (v - 150) * 1.6)))


def peaks(profile, threshold):
    out, i, n = [], 0, len(profile)
    while i < n:
        if profile[i] >= threshold:
            j = i
            while j < n and profile[j] >= threshold:
                j += 1
            seg = profile[i:j]
            k = max(range(len(seg)), key=lambda q: seg[q])
            out.append([i + k, seg[k]])
            i = j
        else:
            i += 1
    return out


def cmd_grid(out):
    result = {}
    for floor, name in FILES.items():
        mask = load(name).point(lambda v: 255 if 195 <= v <= 238 else 0)  # tinta garis as
        px = list(mask.resize((mask.width, 1), Image.BOX).getdata())
        py = list(mask.resize((1, mask.height), Image.BOX).getdata())
        result[floor] = {'file': name, 'size': list(mask.size), 'x': peaks(px, 60), 'y': peaks(py, 60)}
        print(floor, 'X', [p for p, _ in result[floor]['x']])
        print(floor, 'Y', [p for p, _ in result[floor]['y']])
    return 'grid.json', result


def cmd_calib(out):
    xcm = [0.0]
    for d in DIM_CM:
        xcm.append(xcm[-1] + d)
    result, ym_all = {}, []
    for floor, (xs, ys) in CALIB_AXES.items():
        n = len(xs)
        mx, mp = sum(xcm) / n, sum(xs) / n
        s = sum((c - mx) * (p - mp) for c, p in zip(xcm, xs)) / sum((c - mx) ** 2 for c in xcm)
        a = mp - s * mx
        resid = [round((p - (a + s * c)) / s, 1) for c, p in zip(xcm, xs)]
        ym = [round((y - ys[0]) / s / 100, 3) for y in ys]
        ym_all.append(ym)
        result[floor] = {'file': FILES[floor], 'pxPerCm': round(s, 4), 'xOriginPx': round(a, 1),
                         'xResidualCm': resid, 'yOffsetsM': ym}
        print(f'{floor}: {s:.4f} px/cm, residu maks {max(map(abs, resid))} cm')
    mean = [round(statistics.mean(v), 2) for v in zip(*ym_all)]
    spread = [round(max(v) - min(v), 2) for v in zip(*ym_all)]
    result['_shared'] = {'xOffsetsM': [round(c / 100, 3) for c in xcm], 'yOffsetsMeanM': mean, 'ySpreadM': spread}
    print('Y rata-rata (m):', mean)
    print('Y sebaran (m):', spread)
    return 'calib.json', result


def cmd_wifi(out, erode):
    """Busur hitam tebal ikon Wi-Fi: erosi menghapus dinding tipis; busur = komponen lebar & rasio isi rendah."""
    result = {}
    for floor, name in FILES.items():
        m = load(name).point(lambda v: 255 if v < 90 else 0).filter(ImageFilter.MinFilter(erode))
        S = 3
        small = m.resize((m.width // S, m.height // S), Image.BOX).point(lambda v: 255 if v > 100 else 0)
        W, H = small.size
        px = small.load()
        seen = bytearray(W * H)
        arcs = []
        for y in range(H):
            for x in range(W):
                if not px[x, y] or seen[y * W + x]:
                    continue
                stack, count = [(x, y)], 0
                seen[y * W + x] = 1
                x0 = x1 = x
                y0 = y1 = y
                while stack:
                    cx, cy = stack.pop()
                    count += 1
                    x0, x1, y0, y1 = min(x0, cx), max(x1, cx), min(y0, cy), max(y1, cy)
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < W and 0 <= ny < H and px[nx, ny] and not seen[ny * W + nx]:
                            seen[ny * W + nx] = 1
                            stack.append((nx, ny))
                w, h = (x1 - x0 + 1) * S, (y1 - y0 + 1) * S
                fill = count * S * S / (w * h)
                if 90 <= w <= 420 and 25 <= h <= 160 and fill < 0.55 and w > 1.6 * h:
                    arcs.append(((x0 + x1) / 2 * S, (y0 + y1) / 2 * S, w))
        icons = []
        for ax, ay, w in sorted(arcs, key=lambda arc: -arc[2]):
            for icon in icons:
                if abs(icon['x'] - ax) < 120 and abs(icon['y'] - ay) < 200:
                    icon['arcs'] += 1
                    break
            else:
                icons.append({'x': round(ax), 'y': round(ay), 'arcs': 1})
        icons = sorted((i for i in icons if i['arcs'] >= 2), key=lambda i: (i['y'] // 400, i['x']))
        result[floor] = {'file': name, 'erode': erode, 'icons': icons}
        print(floor, len(icons), [(i['x'], i['y']) for i in icons])
    return 'wifi.json', result


def cmd_tiles(out, file, tag, box, cols, rows):
    x0, y0, x1, y1 = box
    im = enhance(load(file))
    w, h = (x1 - x0) // cols, (y1 - y0) // rows
    for r in range(rows):
        for c in range(cols):
            b = (x0 + c * w, y0 + r * h, x0 + (c + 1) * w, y0 + (r + 1) * h)
            path = out / f'{tag}-r{r}c{c}-{b[0]}-{b[1]}.png'
            im.crop(b).save(path)
            print(path)
    return None, None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('command', choices=['grid', 'calib', 'wifi', 'tiles'])
    ap.add_argument('args', nargs='*')
    ap.add_argument('--out', default=None)
    ap.add_argument('--erode', type=int, default=13)
    opts = ap.parse_args()
    out = Path(opts.out or tempfile.mkdtemp(prefix='denah-'))
    out.mkdir(parents=True, exist_ok=True)
    if out.resolve() == SRC.resolve() or SRC.resolve() in out.resolve().parents:
        sys.exit('Menolak menulis ke folder sumber denah.')
    if opts.command == 'grid':
        name, data = cmd_grid(out)
    elif opts.command == 'calib':
        name, data = cmd_calib(out)
    elif opts.command == 'wifi':
        name, data = cmd_wifi(out, opts.erode)
    else:
        if len(opts.args) != 8:
            sys.exit('tiles FILE TAG x0 y0 x1 y1 COLS ROWS')
        file, tag, *nums = opts.args
        nums = list(map(int, nums))
        name, data = cmd_tiles(out, file, tag, nums[:4], nums[4], nums[5])
    if name:
        (out / name).write_text(json.dumps(data, indent=1, ensure_ascii=False))
        print('→', out / name)


if __name__ == '__main__':
    main()
