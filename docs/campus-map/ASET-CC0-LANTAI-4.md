# Aset CC0 — Pilot Lantai 4 Gedung A (Fase 2)

Semua aset di bawah ini berlisensi **CC0 1.0 Universal (Public Domain Dedication)**. Atribusi tidak diwajibkan,
tetapi dicatat di sini untuk keterlacakan. Lokasi di repo: `frontend/public/campus-map/`. Total ±5,9 MB
(tekstur ±2,8 MB + HDRI ±3,1 MB) + salinan denah 0,44 MB.

Pemrosesan: ZIP 1K/2K-JPG diunduh dari ambientCG → peta *Color*, *NormalGL* (OpenGL, +Y), *Roughness* diambil;
dikonversi dengan `cwebp` (warna q82, normal q88, roughness grayscale ½ resolusi q80). Peta AO/displacement tidak
dipakai. Warna tekstur dapat di-*tint* di materi; tekstur bukan foto lokasi kampus.

| Kunci (folder) | Aset sumber | Halaman sumber | Berkas unduhan | Dipakai untuk | Status visual |
|---|---|---|---|---|---|
| `textures/tiles139` | ambientCG **Tiles139** (2K) | https://ambientcg.com/view?id=Tiles139 | https://ambientcg.com/get?file=Tiles139_2K-JPG.zip | Lantai keramik krem ruang kelas/lab | Pendekatan foto resmi kelas 2024 (keramik krem) — pola/ukuran ubin **ESTIMATED** |
| `textures/tiles110` | ambientCG **Tiles110** (1K) | https://ambientcg.com/view?id=Tiles110 | https://ambientcg.com/get?file=Tiles110_1K-JPG.zip | Lantai koridor | **ESTIMATED** (tidak ada foto lantai koridor L4) |
| `textures/concrete034` | ambientCG **Concrete034** (1K) | https://ambientcg.com/view?id=Concrete034 | https://ambientcg.com/get?file=Concrete034_1K-JPG.zip | Plafon ekspos (sisi bawah pelat), tepi pelat | Pendekatan foto kelas 2024 (plafon ekspos) |
| `textures/paintedplaster017` | ambientCG **PaintedPlaster017** (1K) | https://ambientcg.com/view?id=PaintedPlaster017 | https://ambientcg.com/get?file=PaintedPlaster017_1K-JPG.zip | Dinding plester cat putih | Pendekatan foto kelas 2024 (dinding putih) |
| `textures/bricks051` | ambientCG **Bricks051** (2K warna, normal diperkecil ke 1K) | https://ambientcg.com/view?id=Bricks051 | https://ambientcg.com/get?file=Bricks051_2K-JPG.zip | Dinding koridor "bergaya terakota" | Teks SR2024 hlm. 32 menyebut dinding bergaya terakota; motif bata **ESTIMATED** |
| `textures/clay005` | ambientCG **Clay005** (1K) | https://ambientcg.com/view?id=Clay005 | https://ambientcg.com/get?file=Clay005_1K-JPG.zip | Panel terakota fasad | Warna mengikuti foto fasad SR2024 hlm. 15; ukuran panel **ESTIMATED** |
| `textures/wood049` | ambientCG **Wood049** (1K) | https://ambientcg.com/view?id=Wood049 | https://ambientcg.com/get?file=Wood049_1K-JPG.zip | Daun pintu | **ESTIMATED** (material pintu tidak terdokumentasi) |
| `hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr` | Poly Haven **Kloofendal 48d Partly Cloudy (Pure Sky)** 1K | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr | Langit & pantulan mode terang (siang) | Ilustratif (bukan langit BSD) |
| `hdri/moonless_golf_1k.hdr` | Poly Haven **Moonless Golf** 1K | https://polyhaven.com/a/moonless_golf | https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/moonless_golf_1k.hdr | Langit & pantulan mode gelap (malam) | Ilustratif |

Lisensi: ambientCG — https://docs.ambientcg.com/license/ (CC0 1.0). Poly Haven — https://polyhaven.com/license (CC0 1.0).

## Salinan denah (bukan aset CC0)

`plans/bsd/Lantai-4-BSD3.jpg` adalah salinan **byte-identik** dari
`docs/Atma_Jaya_BSD_3D_Modeling_Reference_Pack/denah/Lantai-4-BSD3.jpg`
(sha256 `20f3db0221fd45cce9eb4a415a54f369646ae9f1b78d1264aa29528e75047059`, 439 963 byte), dipakai oleh penampil denah 2D
dan lapisan perbandingan denah↔3D. Hak atas denah tetap milik pemiliknya; berkas ini tidak berlisensi CC0.

## Ukuran per berkas (byte)

| Berkas | Byte |
|---|---:|
| hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr | 1 435 119 |
| hdri/moonless_golf_1k.hdr | 1 672 754 |
| textures/bricks051/{color,normal,roughness}.webp | 770 890 / 364 552 / 24 274 |
| textures/clay005/… | 25 850 / 303 912 / 8 860 |
| textures/concrete034/… | 27 686 / 92 768 / 7 050 |
| textures/paintedplaster017/… | 16 640 / 230 100 / 2 180 |
| textures/tiles110/… | 309 472 / 12 000 / 46 716 |
| textures/tiles139/… | 380 184 / 61 394 / 66 122 |
| textures/wood049/… | 80 152 / 181 656 / 35 972 |
| plans/bsd/Lantai-4-BSD3.jpg | 439 963 |

Tekstur dan HDRI dimuat **lazy** hanya saat model Lantai 4 ditampilkan (bukan saat peta kampus pertama dibuka) dan
hanya pada preset kualitas yang memakainya (lihat `REKONSTRUKSI-LANTAI-4.md`).
