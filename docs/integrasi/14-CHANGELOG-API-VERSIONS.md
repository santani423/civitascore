# 14 — Changelog & Versi API

## 1. Versi API yang dikenal

| Provider | Versi di katalog | Sumber | Catatan |
|---|---|---|---|
| Neo Feeder | `ws-live2` | Materi LLDIKTI VI 2026 (`/ws/live2.php`, port 3003). Panduan WS v2.2 (2020, port 8082). | Kolom fungsi harus dicocokkan dengan `GetDictionary` instalasi kampus |
| SISTER | `1.0` | Panduan SISTER Cloud (`/ws.php/1.0`, `/ws-sandbox.php/1.0`) | API Reference belum dapat diakses dari lingkungan riset |
| Mock | `mock-1` | Internal | — |

## 2. Cara sistem menjaga versi

- `integration_providers.api_version` = versi yang terpasang di provider (diisi Integration Admin).
- `integration_mappings.api_version` = versi yang menjadi acuan mapping.
- Batch ditolak bila keduanya berbeda (`API_VERSION_MISMATCH`).
- Respons dengan bentuk tak terduga → `VERSION_MISMATCH`, tidak dianggap sukses.
- Batch & record menyimpan versi API dan versi mapping saat dibuat.

## 3. Prosedur saat provider memperbarui versi

1. Catat versi baru & tanggal di tabel §4 beserta sumber (surat edaran, rilis Neo Feeder).
2. Uji di sandbox: uji koneksi, `GetDictionary` untuk tiap mapping, tarik ulang referensi.
3. Ubah mapping (otomatis membuat versi draft baru), set `api_version` baru, pratinjau.
4. Perbarui `api_version` provider dan aktifkan mapping baru pada jendela waktu yang sama.
5. Jalankan batch kecil, catat hasil di [12-TESTING-AND-UAT](12-TESTING-AND-UAT.md).

## 4. Changelog

| Tanggal | Perubahan |
|---|---|
| 2026-12-20 | Fondasi Integration Layer: modul `Integration`, 11 tabel, adapter Neo Feeder/SISTER/Mock, Data Mapping Center, Integration Center UI, 15 permission & role Integration Admin, perintah artisan & penjadwal, 55 test. Registri 12 provider (2 beradapter + mock). Riset provider diverifikasi 2026-12-20. |

Catat juga perubahan versi provider di sini:

| Tanggal | Provider | Versi lama → baru | Sumber | Dampak mapping | Diuji (label) |
|---|---|---|---|---|---|
| | | | | | |
