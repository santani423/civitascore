# Gedung A: Rekonstruksi Ruang 3D untuk Semua Lantai Berdenah

Status: **menunggu persetujuan**, belum di-commit.
Tanggal: 17 Desember 2026.
Lanjutan dari pilot Lantai 4 (`REKONSTRUKSI-LANTAI-4.md`).
Dokumen terkait:
- `AUDIT-VISUALISASI-GEDUNG-A.md`: audit, konflik C1–C13.
- `REKONSTRUKSI-DENAH-GEDUNG-A.md`: inventaris dan kalibrasi denah.
- `ASET-CC0-LANTAI-4.md`: tekstur dan HDRI (dipakai bersama semua lantai).

Laporan ini mencatat apa yang dibangun untuk lima lantai yang punya denah (Dasar, 1, 2, 4, 5), cara lantai tanpa denah (3, 6, 7, 8) dan atap ditangani, bukti pengujiannya, dan batas-batasnya.

**Prinsipnya:**
- Lantai tanpa denah tidak diberi ruang.
- Geometri antarlantai tidak disalin.
- Daftar ruang S04 tidak disajikan sebagai geometri.

---

## 1. Ringkasan

| Aspek | Hasil |
|---|---|
| Lantai berdenah | Dasar, 1, 2, 4, 5. Total **245 ruang** (46 / 45 / 56 / 54 / 44), 2.853 segmen dinding, 551 kolom, 578 bukaan, 25 kotak tangga/lift, void, dan simbol perabot. Semuanya diekstrak dari denah raster masing-masing lantai |
| Lantai tanpa denah | L3, L6, L7, L8 berstatus **"tanpa denah"**: tidak ada ruang atau dinding. Di mode Potongan ada pelat tipis dari footprint OSM pada elevasi ESTIMASI, berlabel jelas dan bisa dimatikan |
| Atap | Status **"belum terverifikasi"**: bisa dipilih di panel, keberadaannya UNKNOWN, tidak digambar |
| Entitas ruang | ID stabil `<lantai>-r-<id>`, label asli di denah, nama, lantai, kategori, poligon, dimensi, luas, posisi, sumber, dan keyakinan. 1 unit = 1 m |
| Interaksi ruang | Ruang bisa dipilih dari lima tempat: denah 2D, lantai ruang di 3D, daftar ruang, pencarian, dan deep link `?ruang=`. Ruang terpilih diberi warna dan garis tepi. Panel menampilkan metadata, sumber, dan keyakinan. Tersedia fokus kamera dan isolasi ruang. "Kembali ke lantai" memulihkan pose kamera sebelumnya |
| Pencarian | Lintas lantai lewat indeks ruang (dimuat lazy). Setiap hasil berlabel status: *Geometri denah*, *posisi belum dipetakan*, *lantai tanpa denah*, atau *lantai belum terverifikasi* |
| Mode | **A** Gedung/kampus. **B** Potongan: rumah boneka 5 lantai berdenah + 4 placeholder, jarak pisah 0–10 m yang dianimasikan, tampil/sembunyi per lantai, label lantai dengan elevasi. **C** Interior: orang pertama/ketiga, tabrakan dinding, masuk ruang hanya lewat bukaan di denah, plafon dan potong dinding opsional |
| Siang/malam | Mengikuti tema OneAtma (`useThemeStore`). Pergantian tema tidak mereset kamera, lantai, ruang, mode, jarak pisah, lantai tersembunyi, atau posisi jalan (diuji e2e, §9) |
| Teknis | R3F; data denah dimuat lazy per lantai; pembangun geometri di chunk terpisah; LOD `shell` untuk lantai lain di rumah boneka; geometri digabung per material; genangan cahaya lampu memakai instancing; bayangan hanya untuk lantai terpilih; preset kualitas |
| Pemeriksaan | `check-geometry`: 91 PASS, 0 FAIL. E2E: **108/108 lulus**, termasuk 31 skenario asli, grup `api`, dan grup baru `floors`. `tsc` dan oxlint bersih (§9) |

Klaim "fotorealistis" **tidak** dibuat. Tangkapan di §8 adalah render WebGL real-time dengan material PBR. Bahasa materialnya mengikuti foto resmi, tetapi perabot masih berupa balok, tanpa variasi atau noda, dan tanpa global illumination.

---

## 2. Status lantai Gedung A

| Lantai | Status | Elevasi denah | Elevasi di adegan | Isi 3D |
|---|---|---|---|---|
| Atap | belum terverifikasi | — | — | tidak digambar |
| Lantai 8 | tanpa denah | +26,00 (ESTIMATED) | 29,5 | pelat OSM putus-putus (mode Potongan), tanpa ruang |
| Lantai 7 | tanpa denah | +22,50 (ESTIMATED) | 26 | sama |
| Lantai 6 | tanpa denah | +19,00 (ESTIMATED) | 22,5 | sama |
| Lantai 5 | denah 3D | +15,50 (VERIFIED) | 19 | 44 ruang |
| Lantai 4 | denah 3D | +12,00 (VERIFIED) | 15,5 | 54 ruang |
| Lantai 3 | tanpa denah | +8,50 (ESTIMATED) | 12 | pelat OSM putus-putus, tanpa ruang |
| Lantai 2 | denah 3D | +5,00 (VERIFIED) | 8,5 | 56 ruang |
| Lantai 1 | denah 3D | ±0,00 (VERIFIED) | 3,5 | 45 ruang |
| Lantai Dasar | denah 3D | −3,50 (VERIFIED) | 0 | 46 ruang |

Elevasi di adegan = elevasi denah + 3,5 m, sehingga Lantai Dasar berada di muka tanah (ESTIMATED). Elevasi lantai tanpa denah tidak tertulis di sumber mana pun. Nilainya diturunkan dari +5,00 dan +12,00, lalu +3,50 m per lantai di atas L5; semuanya **asumsi** dan ditandai ESTIMATED.

Tiga keadaan ini dibedakan di semua tempat:
- **Pemilih lantai**: titik hijau = denah 3D; bingkai putus-putus = tanpa denah; bingkai titik-titik dan "?" = belum terverifikasi. Ada legenda, dan status dibacakan pembaca layar lewat `aria-describedby`.
- **Panel lantai**: lantai tanpa denah menampilkan "Denah lantai ini tidak tersedia … Geometri lantai lain tidak disalin" beserta dasar elevasinya. Atap menampilkan kartu "belum terverifikasi" dengan lencana *Belum diketahui*.
- **Rumah boneka**: label lantai berdenah berisi nama, elevasi, dan "denah resmi". Label placeholder berbingkai putus-putus dan berisi nama, elevasi, dan "ESTIMASI · tanpa denah".
- **Pencarian**: lencana status pada setiap hasil (§6.2).

---

## 3. Metode

### 3.1 Ekstraksi lima denah

Kelima lantai memakai alur yang sama dengan pilot L4: `scripts/campus-map/floor-plans/extract.py` ditambah satu berkas `<lantai>.manual.json` per lantai.

- **Dinding, kolom, bukaan, tangga, lift, dan void** dideteksi dari raster, lalu dikoreksi manual. Setiap koreksi punya catatan alasan di berkas manual.
- **Ruang** terdiri dari 208 poligon isian raster otomatis dan 37 poligon lacak tangan (ruang yang batasnya terputus ikon Wi-Fi atau teks).
- **Nama ruang** ditranskripsi dari label denah.
- **ID ruang** berasal dari berkas manual (`<lantai>-r-<id>`), sehingga stabil antar-ekstraksi. ID bukaan (`o-NNN`) **tidak** stabil karena dinomori ulang setiap ekstraksi, jadi tidak ada yang bergantung padanya.

### 3.2 Bukaan palsu

Detektor menganggap setiap celah pada garis dinding sebagai bukaan. Pada denah ini banyak celah yang bukan pintu: simbol kloset dan sekat WC, deret loker, bak tanaman, simbol pohon, teks label yang menimpa garis, dan garis tipis di depan dinding tebal.

Bukaan palsu ditemukan lewat **uji jalur pintu** (§3.3), lalu diperiksa visual satu per satu pada potongan raster. Ada **83 override** di berkas manual:

| Jenis | Jumlah | Arti |
|---|---:|---|
| `none` | 60 | bukaan palsu dibuang |
| `wall` | 22 | garis denahnya menerus: celah disambung menjadi dinding. Ini menjaga segel raster ruang; membuang celah begitu saja membuat dua ruang menyatu |
| `door` | 1 | jenis bukaan dikoreksi |

| Lantai | Override | Ditemukan lewat uji jalur |
|---|---:|---:|
| Dasar | 16 | 9 |
| L1 | 14 | 10 |
| L2 | 23 | 14 |
| L4 | 15 | 12 |
| L5 | 15 | 4 |

Setiap ekstraksi ulang dibandingkan dengan luas ruang sebelumnya. Dua override dibatalkan karena menggabungkan ruang:
- celah loker L5, yang membuat Loker menyatu dengan Koridor FTB;
- dua celah di L4, yang menambah luas Autoklaf Pangan 25,3 → 38,2 m².

Perubahan luas yang tersisa kecil (≤ 0,7 m²), kecuali R. ME 2 di Lantai Dasar (5,5 → 3,8 m²), yang sengaja dilacak ulang mengikuti garis denah.

### 3.3 Pemeriksaan geometri (`check-geometry.ts`)

Per lantai:
- SHA-256 berkas denah;
- status dan elevasi sesuai registry;
- poligon ruang tertutup, luas cocok (±2 %), tidak tumpang tindih;
- ID unik dan berpola stabil;
- nama VERIFIED hanya untuk label yang terbaca jelas;
- bukaan menempel dinding, tidak ada di dalam kotak tangga/lift, tidak kembar;
- engsel konsisten;
- perabot di dalam ruangnya.

Lalu tiga uji jalan pada penabrak yang sama dengan mode Interior:
1. **Uji jalur pintu.** Grid 5 cm, badan berjari-jari 0,2 m. Dari bentang setiap pintu, pencarian jalur harus mencapai ≥ 0,45 m di **kedua** sisi. Pintu di tepi pelat atau void dihitung sebagai pintu keluar.
2. **Jendela**: harus menghalangi.
3. **Dinding pejal**: 188–223 sampel per lantai, semuanya harus menghalangi.

Terakhir, `room-index.json` harus sinkron dengan data lantai: 245 ruang dari 5 lantai.

### 3.4 Gambar = tabrakan

Pembangun 3D (`archGeometry.ts`) dan penabrak jalan (`walkCollision.ts`) memakai aturan yang sama (`edgeElements`):
- **Parapet**: dinding tepi atau luar tanpa ruang di kedua sisi digambar utuh, tidak dipotong bukaan.
- **Bukaan tanpa ruang di kedua sisinya** (celah bak tanaman, simbol pohon) tidak digambar, tidak memotong dinding, dan tidak menjadi jalur.

Ujung dinding di kusen pintu ditarik mundur setebal kapsul tabrakan, sehingga lebar bebas pintu sama dengan lebar di denah. `check-geometry` memastikan jumlah parapet dan bukaan yang diabaikan sama persis di pembangun dan penabrak.

### 3.5 Penempatan

Kelima lantai memakai satu penempatan bersama di kampus: rotasi 14,2° dan offset (−11,67; 180,94). Statusnya **ESTIMATED**, dari overlay as struktur ke footprint OSM (lihat laporan L4 §2.2). Karena as struktur kelima denah identik (§3 dokumen kalibrasi), lantai-lantai tersusun tegak tanpa penyesuaian per lantai.

---

## 4. Hasil per lantai

| | Dasar | L1 | L2 | L4 | L5 |
|---|---:|---:|---:|---:|---:|
| Ruang | 46 | 45 | 56 | 54 | 44 |
| Luas ruang total (m²) | 1.981 | 1.994 | 2.241 | 2.303 | 2.231 |
| Segmen dinding | 873 | 508 | 485 | 529 | 458 |
| Kolom | 121 | 115 | 100 | 114 | 101 |
| Pintu / pintu dua daun / lorong / jendela | 52 / 18 / 2 / 18 | 76 / 20 / 3 / 30 | 57 / 27 / 7 / 54 | 50 / 20 / 7 / 32 | 72 / 8 / 3 / 22 |
| Pintu dapat dilalui (uji jalur) | 43 + 1 keluar | 51 | 68 | 60 | 57 |
| Bukaan tanpa ruang di kedua sisi (tidak digambar) | 26 | 39 | 20 | 10 | 13 |
| Pintu buntu satu sisi (INFO) | 2 | 8 | 3 | 7 | 12 |
| Bukaan tertutup dicatat (konflik) | — | 1 | — | — | 1 |
| Jendela menghalangi | 8 | 14 | 11 | 13 | 12 |
| Dinding pejal diuji (semua menghalangi) | 204 | 188 | 202 | 223 | 214 |
| Segitiga: penuh / rumah boneka (`shell`) / interior + plafon | 96 rb / 39 rb / 106 rb | 79 rb / 36 rb / 89 rb | 36 rb / 33 rb / 40 rb | 38 rb / 33 rb / 43 rb | 36 rb / 31 rb / 41 rb |
| Kursi ber-tablet (dari simbol denah) | 648 | 469 | 0 | 20 | 28 |

**Kategori ruang:**

| Kategori | Dasar | L1 | L2 | L4 | L5 |
|---|---:|---:|---:|---:|---:|
| ruang kuliah | 12 | 13 | — | 1 | 1 |
| lab | 1 | — | 13 | 13 | 10 |
| kantor | 3 | 3 | 8 | 12 | 3 |
| sirkulasi (koridor, lobi, selasar) | 5 | 6 | 5 | 6 | 7 |
| tangga / lift | 5 / 4 | 5 / 4 | 5 / 4 | 5 / 4 | 5 / 4 |
| toilet | 4 | 4 | 4 | 4 | 4 |
| servis / gudang | 4 / — | 3 / 1 | 7 / 1 | 4 / 3 | 4 / 3 |
| lainnya | kegiatan mahasiswa 4, area terbuka 1 | ibadah 3, layanan publik 1 | — | — | — |
| tidak terbaca (`unknown`) | 3 | 2 | 9 | 2 | 3 |

---

## 5. Entitas ruang dan status data

| Atribut | Isi | Status |
|---|---|---|
| ID | `<lantai>-r-<id manual>`, stabil antar-ekstraksi | — |
| Label di denah | teks persis (mis. "TOILET PRIA ±0.00"), atau "(tertutup ikon Wi-Fi)" | OBSERVED |
| Nama | transkripsi label | VERIFIED 188 · OBSERVED 23 · ESTIMATED 31 · UNKNOWN 3 |
| Kategori | dari label; `unknown` bila tidak terbaca | ikut nama |
| Poligon | isian raster atau lacak tangan | OBSERVED (posisi dari denah); skala utara–selatan ESTIMATED |
| Dimensi | kotak batas timur–barat × utara–selatan | ESTIMATED |
| Luas | dari poligon | ESTIMATED |
| Lantai & elevasi | dari teks elevasi di denah | VERIFIED |
| Posisi di kampus | penempatan bersama (§3.5) | ESTIMATED |
| Sumber | berkas denah + sha256 + catatan usia (kemungkinan 2020) | — |

Semua atribut ditampilkan di panel ruang beserta lencananya.

**Unsur lain:**

| Unsur | Status |
|---|---|
| Dinding, kolom, bukaan, tangga, lift, void (posisi) | OBSERVED |
| Tebal dinding | ESTIMATED |
| Tinggi plafon, pintu, ambang jendela | ESTIMATED |
| Engsel pintu | OBSERVED bila busur terbaca; tanpa busur → daun tertutup |
| Perabot | posisi OBSERVED dari simbol; bentuk ILUSTRATIF |
| Lampu luar | ILUSTRATIF (bisa disembunyikan) |
| Material ruang kuliah dan koridor | dari foto 2024 (S13) |
| Material ruang lain | netral |

---

## 6. Interaksi, pencarian, dan mode

### 6.1 Ruang

**Memilih ruang** dari denah 2D, lantai ruang di 3D, daftar "Ruang dari denah" (dengan pencarian di dalam lantai), pencarian global, atau deep link `?lokasi=building-a&lantai=…&ruang=<id>`. Semuanya memakai ID yang sama, sehingga poligon 2D, sorotan 3D, panel, dan URL selalu sinkron.

**Sorotan**: lantai ruang diberi warna aksen dan garis tepi tebal. Di mode Gedung dan Potongan, garis tepi digambar di atas semua objek, sehingga tetap terlihat di balik perabot dan dinding penuh. Di Interior, garis tepi mengikuti kedalaman biasa dan rona lantai tidak digambar, supaya warna lantai sebenarnya terlihat. Sebelumnya rona aksen (material tanpa cahaya) membuat keramik krem tampak salem, terutama di malam hari: median piksel lantai (176, 107, 88), kini (117, 108, 98).

**Panel ikut bergulir**: saat ruang dipilih dari luar panel (pencarian, deep link, klik 3D), panel menggulir inspektur ruang ke pandangan dengan judul ruang di atas. Hanya kontainer panel yang digulir, bukan halaman.

**Panel ruang** berisi:
- label di denah, nama, jenis, lantai dan elevasi;
- poligon dan metodenya, dimensi, luas;
- jenis lantai ruang dan dasar interiornya;
- ID, catatan, dan sumber.

**Aksi:**
- **Fokus kamera**: kamera membingkai ruang.
- **Isolasi ruang**: hanya ruang itu dan dinding pembatasnya yang dibangun.
- **Kembali ke lantai**: memulihkan pose kamera tepat sebelum fokus atau isolasi.
- **Lihat interior ruang ini**.

### 6.2 Pencarian lintas lantai

Kotak pencarian utama kini juga mencari 245 ruang dari denah: nama, label denah, kategori, lantai, dan gedung. `room-index.json` baru diunduh saat kotak pencarian dipakai, dan hanya bila kampusnya BSD milik UAJ (gerbang `planRoomsAvailable`: kampus `bsd` + kode universitas `UAJ`). Grup e2e `tenant` dan `visitor` memastikan universitas lain tidak mengunduh berkas apa pun dari `data/bsd/`, termasuk indeks ruang dan data denah.

Kueri lantai saja ("lantai 4") tidak mendaftar semua ruang. Minimal satu kata harus cocok dengan nama, label, atau jenis ruang.

Memilih hasil akan membuka lantai, memilih dan menyorot ruang, membuka panel, lalu membingkai kamera ke ruang setelah data lantai dimuat.

| Lencana | Arti |
|---|---|
| **Geometri denah** | ruang punya poligon di denah |
| **Inventaris S04 · posisi belum dipetakan** | ruang dari daftar S04 di lantai berdenah. Kode S04 (A4206 …) tidak tertulis di denah, jadi tidak dicocokkan ke poligon |
| **Inventaris S04 · lantai tanpa denah**, **Lantai tanpa denah** | ruang atau fasilitas di L3/L6–L8 (mis. Perpustakaan L7, Kapel L8) |
| **Lantai belum terverifikasi** | disiapkan untuk atap; saat ini tidak ada data |

### 6.3 Mode Potongan (rumah boneka)

- Semua lantai berdenah gedung dimuat. Lantai selain yang terpilih memakai LOD `shell`: dinding, lantai, tangga, tanpa perabot, tanpa bayangan.
- Saat masuk mode Potongan, kamera membingkai seluruh tumpukan dari sudut isometrik standar, sehingga kolom label lantai berada di sisi kanan. Pembingkaian menunggu semua lantai tumpukan selesai dimuat (berhasil atau gagal). Bingkai dari tumpukan sebagian terlalu rapat. Ini ditemukan lewat e2e di mesin yang sibuk dan dibuktikan dengan memperlambat data lantai: label Lantai 2 di ponsel bergeser dari x 226–279 ke 286–339 px, sedangkan kolom tombol peta mulai di x 320. Pindah lantai di dalam mode ini tidak menggerakkan kamera.
- **Lantai di atas lantai terpilih tembus pandang** (satu material abu-abu transparan, tanpa klik, bayangan, atau genangan lampu). Tumpukan penuh tetap terlihat, sedangkan lantai terpilih tidak tertutup pelat di atasnya.
- Lantai tanpa denah tampil sebagai pelat putus-putus dari footprint OSM, berlabel "ESTIMASI · tanpa denah", dan bisa dimatikan.
- Label tempat kampus disembunyikan di mode ini (seperti di Interior); label lantai menggantikannya.
- **Jarak pisah antarlantai** 0–10 m dianimasikan halus (kecuali "kurangi gerak"). Setiap lantai bisa disembunyikan; lantai terpilih selalu tampil.
- **Tinggi potong dinding** 0,6–3,25 m.
- **Klik lantai ruang di lantai lain** (di bawah lantai terpilih) akan pindah ke lantai itu dan memilih ruangnya. Lantai di atasnya dipilih lewat pemilih lantai di panel.
- **Label lantai tidak bertumpuk.** Label yang bertabrakan di layar disembunyikan sementara. Prioritasnya: lantai terpilih, lalu lantai berdenah, lalu placeholder. Label muncul lagi saat kamera mendekat atau jarak pisah diperbesar. Di desktop dengan jarak pisah bawaan, kesembilan label tampil (diuji e2e).
- **Label ringkas di ponsel** (kanvas < 640 px): satu baris, mis. `L4 +12,00`; placeholder `L6 ≈+19,00` berbingkai putus-putus. Teks lengkap tetap tersedia untuk pembaca layar. Kamera menyisakan 136 px di kanan untuk kolom label dan kolom tombol peta; sebelumnya label terpotong tepi layar. Dengan jarak pisah bawaan, 4–5 dari 9 label tampil di ponsel (tangkapan `m3`), termasuk label lantai terpilih; daftar lengkap lantai ada di pengaturan tampilan.
- **Panel kontrol ringkas di ponsel**: tombol mode dan status isolasi selalu tampil. Tinggi potong, jarak pisah, tampil/sembunyi lantai, preset kualitas, dan lampu luar ada di balik tombol **Pengaturan tampilan**, yang terlipat sejak awal di ponsel sehingga panel memakai paling banyak 40 % tinggi kanvas (diuji e2e). Di desktop pengaturan terbuka sejak awal dan bisa dilipat.

### 6.4 Mode Interior

- Masuk dari ruang terpilih ("Lihat interior ruang ini") atau dari tombol mode. Mata setinggi 1,6 m (ESTIMATED).
- **Orang pertama** (seret = menoleh) dan **orang ketiga** (avatar sederhana; kamera ditarik maju bila dinding menghalangi pandangan).
- **Tabrakan**: dinding, jendela, kolom, tepi pelat, dan void menghalangi. Badan meluncur di sepanjang dinding. Ruang hanya bisa dimasuki lewat pintu atau lorong di denah. Bukaan tanpa ruang di kedua sisinya tidak bisa dilalui (§3.4).
- **Input**: panah atau W A S D (ketuk = 0,5 m, tahan = 1,6 m/s), Shift + panah untuk menoleh, dan tombol jalan di layar untuk perangkat sentuh. Semua input memakai fungsi gerak dan penabrak yang sama.
- **Opsi**: plafon dapat dimatikan; dinding dapat dipotong.
- Status "Posisi: <ruang>" diperbarui saat berjalan.
- Di ponsel, status posisi dan tombol jalan selalu tampil; pilihan sudut pandang, plafon, dan potong dinding ada di balik **Pengaturan tampilan**.

### 6.5 Interior per kategori

| Kategori | Isi | Dasar |
|---|---|---|
| Ruang kuliah | plafon ekspos, pipa sprinkler merah, lampu linear, lantai keramik krem, dinding putih, kursi ber-tablet di posisi simbol denah | tipe ruang dari foto 2024 (S13). Fungsi "kuliah" per ruang = label denah; tata letak ESTIMATED |
| Koridor | aksen terakota | foto 2024 |
| Lab, kantor, servis, lainnya | lantai netral, perabot hanya dari simbol denah (posisi OBSERVED, bentuk ILUSTRATIF); plafon dan lampu ILUSTRATIF | **tidak ada interior lab karangan**: tanpa peralatan, tata letak, atau fasilitas khusus yang tidak tergambar |

---

## 7. Konflik dan ketidakpastian (dicatat, tidak diselesaikan)

| ID | Lantai | Temuan | Penanganan |
|---|---|---|---|
| K1 | L1 | Pintu bilik WC `o-099` punya busur ayun, tetapi simbol kloset terbaca sebagai batang dinding yang memotong ambangnya | Dibiarkan tertutup dan dicatat di `KNOWN_BLOCKED`. Tidak ditebak |
| K2 | L5 | Celah 0,48 m `o-092` di antara dua simbol loker, tanpa busur, menjadi batas raster Loker / Koridor FTB | Dibiarkan: membuangnya menyatukan dua ruang |
| K3 | L2 | Pintu Janitor `o-118`: garis tipis di belakang pintu memotong busur ayunnya, sehingga sisi Janitor buntu | Dicatat (INFO), tidak dikoreksi |
| K4 | semua | 32 pintu buntu di satu sisi (≤ 1,4 m): umumnya bilik WC (sekat dan kloset menjadi penghalang), celah deret loker, dan garis tipis di depan dinding tebal yang menjadi batas raster ruang | Daftar per lantai ada di keluaran `check-geometry`. Tidak dibuang karena membuangnya bisa menggabungkan ruang |
| K5 | L2 | Toilet Wanita hanya 14,5 m² (lantai lain 31–39 m²). Area di utaranya (21,7 m²) labelnya tertutup ikon Wi-Fi | Dua ruang terpisah. Tidak digabung karena fungsinya tidak terbaca |
| K6 | L2, L5 | Label denah "TOILET ACCESSIBLE" sama di semua lantai, tetapi nama tampilan sebelumnya berbeda ("Aksesibel" di L2/L5) | **Diseragamkan** menjadi "Toilet Accessible (utara/selatan)" sesuai label. ID ruang tidak berubah; ekstraksi ulang hanya mengubah nama dan catatan |
| K7 | semua | Kode ruang S04 (A102, A4206, …) tidak tertulis di denah; tidak ada tabel padanan | Inventaris S04 tetap berupa daftar dengan status "posisi belum dipetakan". Tidak dipaksa ke poligon |
| K8 | L3, L6–L8 | S04 mencatat ruang (Perpustakaan dan Ruang Rapat L7, Kapel L8, selasar), tetapi denahnya tidak ada | Bisa dicari, berlabel "lantai tanpa denah", tanpa geometri |
| K9 | L3, L6–L8 | Elevasi tidak tertulis | ESTIMATED (§2) |
| — | — | Konflik audit C1–C13 (jumlah lantai, kantin, lobi 2025, arah foto, halaman tengah) | Tetap terbuka. Lihat `AUDIT-VISUALISASI-GEDUNG-A.md` §4 |

Denah kemungkinan berasal dari **2020** (peta hotspot Wi-Fi, S04). Fungsi ruang bisa sudah berubah. Keterangan ini muncul di setiap panel ruang.

---

## 8. Bukti visual

Tangkapan diambil dengan Playwright (Chromium headless, WebGL lewat SwiftShader) terhadap dev server; API di-mock.
- **Ukuran layar**: desktop 1440 × 900 dan ponsel iPhone 13 (390 × 844).
- **Halaman segar per lantai**: setiap lantai dimulai dari sudut kamera bawaan yang sama.
- **Malam**: tema diganti lewat tombol tema di header (store tema OneAtma). Kamera, lantai, ruang, dan mode tidak berubah (diuji e2e, §9.2).
- **Waktu tangkap**: setelah kamera diam dan dua frame selesai digambar.
- **Preset kualitas**: otomatis, yaitu **Tinggi** di desktop dan **Seimbang** di ponsel (tercatat dari panel saat pengambilan).
- **Penyimpanan**: 65 PNG (13 per lantai) **tidak** disimpan di repo. Lokasinya ada di laporan serah-terima, sama seperti pilot L4 (keputusan L4 §10 no. 5, dan §11 no. 2 di sini, masih terbuka).

### 8.1 Ruang wakil

Setiap lantai diwakili ruang kuliah terbesarnya (tipe ruang di foto 2024, S13). Lantai 2 tidak punya ruang kuliah, jadi dipakai lab terbesar.

| Lantai | ID ruang | Nama | Kategori | Luas |
|---|---|---|---|---:|
| Dasar | `lantai-dasar-r-r-kul-besar-2` | R. Kul. Besar 2 | ruang kuliah | 173,7 m² |
| L1 | `lantai-1-r-r-kul-sedang-u1` | R. Kul. Sedang (sayap utara, ke-1 dari barat) | ruang kuliah | 85,3 m² |
| L2 | `lantai-2-r-lab-komputer-lab-statistik` | Lab Komputer (Lab Statistik) | lab | 127,6 m² |
| L4 | `lantai-4-r-ruang-tenggara` | Ruang tenggara (label tertutup ikon Wi-Fi) | ruang kuliah | 75,6 m² |
| L5 | `lantai-5-r-r-kuliah-19` | R. Kuliah …19 (label sebagian tertutup ikon Wi-Fi) | ruang kuliah | 76,3 m² |

### 8.2 Tangkapan per lantai

Nama berkas `<lantai>-<kode>.png`, dengan `<lantai>` = `lantai-dasar`, `lantai-1`, `lantai-2`, `lantai-4`, `lantai-5`.

| Kode | Isi | Bukti untuk |
|---|---|---|
| `0-denah-sumber` | Dialog Denah 2D: raster denah asli dengan poligon ruang hasil ekstraksi di atasnya | denah sumber |
| `1-gedung-siang` | Mode Gedung: lantai terpilih di dalam massa gedung | tampilan umum |
| `2-ruang-terpilih` | Ruang wakil dipilih lewat denah 2D di panel, lalu *Fokus kamera*. Panel: judul, label denah, lencana keyakinan, dimensi, luas, sumber | pemilihan ruang; laporan sumber dan keyakinan |
| `2b-denah-ruang-terpilih` | Dialog Denah 2D dengan poligon ruang yang sama tersorot | sinkron 2D↔3D (ID ruang sama) |
| `3-potongan-siang`, `4-potongan-malam` | Rumah boneka: 5 lantai berdenah dan 4 placeholder berlabel (9 dari 9 label tampil di kelima lantai); lantai di atas lantai terpilih tembus pandang | potongan; siang dan malam |
| `5-interior-siang`, `6-interior-malam` | Interior ruang wakil, orang pertama | interior; siang dan malam |
| `m1-panel` | Ponsel: lembar panel dengan daftar ruang dari denah | ponsel |
| `m2-gedung` | Ponsel: mode Gedung | ponsel |
| `m3-potongan` | Ponsel: rumah boneka dengan panel ringkas dan label lantai satu baris. Label yang bertabrakan disembunyikan, dengan label lantai terpilih selalu tampil; jumlah yang tampil bergantung pada lantai terpilih | ponsel |
| `m3b-potongan-pengaturan` | Ponsel: *Pengaturan tampilan* dibuka (jarak pisah, tampil/sembunyi lantai) | ponsel |
| `m4-interior` | Ponsel: Interior dengan tombol jalan di layar | ponsel |

Hasil terukur saat pengambilan:
- Poligon ruang wakil di dialog Denah 2D berwarna aksen `#F15A22` di kelima lantai; ID-nya sama dengan sorotan 3D.
- 0 error JS di desktop maupun ponsel. Halaman tidak tergulir di tangkapan mana pun (diperiksa per tangkapan).
- Ponsel: pengaturan tampilan terlipat saat masuk Potongan (`aria-expanded="false"`) di kelima lantai.
- Interior: rona sorotan tidak dibangun, garis tepi ada (kelima lantai).
- Median piksel lantai keramik ruang kuliah di malam hari: (106–117, 99–108, 90–98), beige netral.

### 8.3 Penilaian

**Yang sesuai sumber:**
- **Ruang kuliah** (Dasar, L1, L4, L5): plafon ekspos gelap, pipa sprinkler merah, lampu linear, keramik krem terang, dinding putih, kursi ber-tablet di posisi simbol denah. Semuanya mengikuti tipe ruang di foto 2024 (S13).
- **Lab L2**: lantai netral, balok perabot hanya dari simbol denah, plafon panel dan lampu ILUSTRATIF, tanpa peralatan lab. Panel ruang menyatakannya.
- **Panel ruang**: judul tampil di atas, disertai label denah, lencana keyakinan (Terverifikasi / Teramati / Estimasi), dimensi, luas, dan sumber.
- **Rumah boneka**: sembilan label lengkap, lantai terpilih tidak tertutup, lantai di atasnya berupa pelat tembus pandang, dan placeholder bergaris putus-putus. Di ponsel label diringkas menjadi satu baris (§6.3).
- **Malam**: lampu plafon menyala dengan bloom, dan lampu luar ILUSTRATIF tampil sebagai genangan cahaya di sekitar gedung.

**Dua cacat ditemukan dari tinjauan tangkapan dan sudah diperbaiki sebelum pengambilan final:**
- **Rona sorotan di Interior**: rona aksen ruang terpilih menutupi lantai, sehingga keramik krem tampak salem, terutama di malam hari (§6.1). Sebelum diperbaiki, penyebabnya dibuktikan dengan eksperimen di peramban: mematikan IBL malam tidak mengubah warna lantai, sedangkan menyembunyikan rona sorotan mengubahnya.
- **Label rumah boneka di ponsel**: label terpotong tepi layar dan tertutup kolom tombol peta (§6.3).

**Yang bukan atau belum:**
- **Bukan fotorealistis.**
  - Perabot berupa balok seragam, tanpa variasi, keausan, atau detail.
  - Tidak ada pantulan cahaya antarpermukaan (GI), sehingga sudut ruang dan plafon tampak datar.
  - Tekstur dinding seragam.
- **Lantai terpilih tampil kecil di rumah boneka**, terutama Lantai Dasar di dasar tumpukan, karena bingkainya memuat seluruh tumpukan sembilan tingkat. Pengguna perlu memperbesar.
- **Mode Gedung dibuka dari sudut kampus** (tangkapan 1), sehingga lantai terpilih kecil sampai pengguna mendekat atau memilih ruang.
- **Render memakai SwiftShader** (CPU) dengan preset otomatis. Di GPU sebenarnya, antialiasing dan bayangan bisa sedikit berbeda, dan performanya tidak terwakili (§10 no. 6).

---

## 9. Pengujian

### 9.1 Pemeriksaan statis dan data

| Pemeriksaan | Hasil |
|---|---|
| `npx tsc --noEmit -p tsconfig.app.json` | lulus (exit 0) |
| oxlint pada berkas campus-map yang berubah | 0 peringatan, 0 galat |
| `node scripts/campus-map/floor-plans/check-geometry.ts --write-index` | 91 PASS, 0 FAIL; `room-index.json` = 245 ruang dari 5 lantai |

### 9.2 E2E

Playwright (Chromium headless, WebGL SwiftShader) terhadap dev server. API di-mock; backend produksi tidak disentuh. Grup `api` memakai dev server kedua dengan `VITE_CAMPUS_MAP_SOURCE=api`.

**Seluruh suite: 108/108 lulus** pada run terakhir, setelah semua perubahan di laporan ini. Itu mencakup 31 skenario asli, tenant, pengunjung, regresi, rute, LOD, Kelola, `api`, `detail` (9), dan grup baru `floors` (15).

Dua run sebelumnya menemukan dua cacat, keduanya diperbaiki (§6.3):
- penjarangan label tidak berjalan karena label dicari di elemen DOM yang salah;
- rumah boneka dibingkai sebelum semua lantai selesai dimuat.

Grup `floors`:

| Skenario | Hasil terukur |
|---|---|
| Tampilan kampus tidak mengunduh data denah atau indeks ruang | 0 unduhan `floor-plans/` |
| 5 lantai bergantian: ID ruang di adegan = indeks pencarian; klik poligon 2D → sorotan 3D | Dasar 46, L1 45, L2 56, L4 54, L5 44 ruang |
| Deep link `?ruang=` Lantai 2: lantai dibuka, ruang disorot, panel metadata/sumber/keyakinan, judul ruang terlihat di panel | bidikan kamera 0,00 m dari pusat ruang |
| Isolasi ruang, lalu "Kembali ke lantai" | verteks 107.259 → 2.136 → 107.259; pose pulih (selisih 0,000 m) |
| Pencarian "telekomunikasi" → hasil *Geometri denah* → Lantai 4, sorotan, panel, kamera | bidikan 0,00 m |
| Hasil tanpa geometri menyatakan statusnya | "kapel": 2 hasil *lantai tanpa denah*; "A4206": *posisi belum dipetakan* |
| Tiga status lantai | L6 tanpa geometri, tanpa daftar ruang; Atap *Belum diketahui* |
| Rumah boneka L4 | 5 lantai berdenah + placeholder berlabel. Pada jarak pisah 4 m kesembilan label tampil tanpa bertumpuk; pada 0 m dijarangkan menjadi 5 label, termasuk lantai terpilih. Jarak pisah 4 → 0 → 6 m; L5 disembunyikan |
| Ganti tema di rumah boneka dan di interior | kamera, lantai, ruang, mode, jarak pisah, lantai tersembunyi, posisi jalan, sudut pandang, dan URL tidak berubah |
| Interior L1: dinding, pintu, keyboard | berhenti 1,41 m dari ruang bebas 1,45 m (tetap di ruang); pintu 0,89 m dilewati ke koridor; panah = 0,50 m; rona sorotan tidak menutupi lantai ruang, garis tepi tetap |
| Orang ketiga | kamera 2,60 m dari kepala avatar, badan tidak berpindah |
| Ponsel (iPhone 13) Lantai 2 | daftar ruang, Potongan, Interior dengan tombol jalan, tanpa gulir horizontal. Panel ringkas: pengaturan terlipat sejak awal, bisa dibuka dan dilipat; tinggi panel 86 px (Potongan) dan 152 px (Interior) dari kanvas 509 px. Label rumah boneka ringkas dan tidak bertumpuk (5 dari 9 tampil); label Lantai 2 utuh di x 226–279 px, di kiri kolom tombol peta (x 320) |
| Tidak ada error JS (desktop dan ponsel) | 0 |

Dua skenario `detail` dari masa pilot diperbarui karena perilakunya sengaja berubah:
- **Klik lantai ruang di kanvas 3D**: di rumah boneka, lantai terangkat `jarak pisah × urutan lantai` (Lantai 4: 16 m). Tes kini memakai tinggi grup lantai sebenarnya, dan memeriksa (dengan raycast seperti R3F) bahwa objek pertama yang terkena adalah lantai ruang Lantai 4. Versi lama mengeklik elevasi asli, sehingga mengenai ruang Lantai Dasar.
- **Pindah lantai**: antar-lantai berdenah, mode Potongan/Interior kini bertahan. Hanya pindah ke lantai tanpa denah yang kembali ke Gedung dan melepas semua geometri. Kedua jalur diuji.

### 9.3 Build produksi

`vite build` ke folder sementara, sehingga `frontend/dist` tidak diubah.

| Chunk | Ukuran (gzip) | Dimuat |
|---|---:|---|
| `CampusMapPage` | 99,5 KB (27,7 KB) | saat rute peta dibuka |
| `CampusScene` | 82,9 KB (23,5 KB) | lazy, bila WebGL tersedia |
| vendor three.js + R3F + drei | 1.068 KB (293 KB) | lazy bersama adegan, tidak di entry |
| `archGeometry` (pembangun + aturan tabrakan bersama) | 19,3 KB (7,9 KB) | bersama adegan |
| `DetailedFloorContent` (material, IBL, pascaproses, rumah boneka) | 434,3 KB (203,0 KB) | hanya saat lantai berdenah dipilih (pilot L4: 394 KB / 190 KB) |
| `room-index` | 41,1 KB (5,9 KB) | hanya saat pencarian dipakai, kampus BSD UAJ |
| `lantai-dasar` / `-1` / `-2` / `-4` / `-5` | 274 / 207 / 202 / 201 / 176 KB (30 / 24 / 26 / 26 / 23 KB) | per lantai; di rumah boneka semua lantai gedung |

Performa di perangkat fisik belum diukur (§10).

---

## 10. Batasan

1. **Penempatan di kampus** (rotasi dan offset) ESTIMATED; selisih terhadap OSM di sisi tenggara 5–8 m (laporan L4 §2.2).
2. **Skala utara–selatan** ESTIMATED (asumsi isotropik dari skala timur–barat).
3. **Perabot** berupa balok sederhana di posisi simbol denah. Arah kursi kelas ESTIMATED.
4. **Tinggi plafon, pintu, dan ambang** ESTIMATED; tidak ada potongan atau tampak.
5. **Fasad** lantai berdenah hanya mengikuti garis denah. Panel terakota per bidang ESTIMATED. Massa placeholder OSM tetap dipakai di mode Gedung untuk bagian di luar lantai terpilih.
6. **Performa** belum diukur di perangkat fisik. SwiftShader (headless) bukan ukuran GPU sebenarnya; lihat laporan L4 §9.3 untuk perbandingan antarpreset.
7. **Pintu buntu** (K4) bisa membuat beberapa bilik WC tidak bisa dimasuki di mode Interior.

---

## 11. Keputusan yang dibutuhkan

1. **Terima hasil dan izinkan commit.** Belum ada commit atau push; semua perubahan campus-map masih di working tree.
2. **Bukti visual di repo** (lanjutan keputusan L4 §10 no. 5): simpan sebagian kecil tangkapan (JPEG, ±1–2 MB total) di `docs/campus-map/img/`, atau tidak.
3. **Data dari pemilik gedung** untuk menutup konflik §7:
   - denah L3, L6, L7, L8, dan atap (K8, K9);
   - tabel padanan kode ruang S04 dengan ruang di denah (K7);
   - fungsi 19 ruang yang labelnya tidak terbaca (`unknown`), serta arah papan tulis ruang kuliah.
4. **Pengukuran performa di perangkat fisik** (laptop dan ponsel kelas menengah) sebelum preset otomatis dianggap final.
5. **`frontend/dist` belum dibangun ulang.** `npm run build` masih diperlukan sebelum rilis.
