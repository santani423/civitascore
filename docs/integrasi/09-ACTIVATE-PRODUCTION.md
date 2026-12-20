# 09 — Aktivasi Production

Production berarti **data nyata dikirim ke sistem nasional**. Aktivasi hanya dilakukan setelah semua syarat di bawah terpenuhi dan dicatat.

## Syarat (gerbang)

| # | Syarat | Bukti |
|---|---|---|
| 1 | Akses resmi diterbitkan lembaga (akun/kredensial production atas nama institusi, bukan personal) | Surat/email resmi, dicatat di **Catatan akses** provider |
| 2 | Persetujuan pemilik data (Wakil Rektor/BAA untuk akademik, Biro SDM untuk dosen) | Memo persetujuan |
| 3 | Uji sandbox lulus untuk setiap operasi yang akan dipakai | Catatan **SANDBOX TESTED** di [12-TESTING-AND-UAT](12-TESTING-AND-UAT.md) |
| 4 | Mapping aktif ditinjau dengan kamus provider production | Tanggal aktivasi & versi mapping |
| 5 | Value map lengkap untuk referensi production (tarik ulang. Nilai sandbox dan production disimpan terpisah.) | Halaman Data referensi |
| 6 | UAT operator selesai | Berita acara UAT |
| 7 | Penilaian dampak pelindungan data untuk data sensitif | DPIA ([13-PRIVACY-COMPLIANCE](13-PRIVACY-COMPLIANCE.md)) |
| 8 | Worker antrean & penjadwal berjalan di server production | Monitoring server |

## Langkah

1. Provider → Konfigurasi:
   - **Status akses resmi:** `ACCESS_GRANTED` (sistem menolak production tanpa status ini: `PRODUCTION_ACCESS_REQUIRED`).
   - **Base URL production:** alamat resmi (Neo Feeder production kampus / `https://sister-api.kemdikbud.go.id/ws.php/1.0`).
   - **Environment:** Production + centang konfirmasi "data nyata akan dikirim".
2. **Kredensial** → Production → simpan kredensial resmi.
3. **Uji koneksi** → status harus **PRODUCTION_CONNECTED**. Status ini tidak pernah muncul hanya karena URL/kredensial diisi.
4. **Tarik ulang data referensi** untuk environment production, lalu periksa value map.
5. **Kapabilitas terverifikasi:** centang hanya operasi NEEDS_VERIFICATION yang sudah lulus di sandbox. Operasi lain diblokir (`CAPABILITY_NOT_VERIFIED`).
6. Jalankan batch production pertama yang **kecil** (mis. satu kelas/satu prodi), setujui lewat maker-checker, lalu verifikasi hasilnya di Neo Feeder/SISTER bersama operator lembaga.
7. Catat hasil sebagai **PRODUCTION VERIFIED** (tanggal, operasi, jumlah record, verifikator).
8. Perluas cakupan bertahap. Jadwalkan `integration:sync` hanya setelah beberapa periode manual berjalan baik.

## Pengamanan otomatis

- Perubahan environment saat record masih di antrean → record menjadi NEEDS_MANUAL_REVIEW, tidak dikirim ke environment baru.
- Perubahan konfigurasi mereset status koneksi, sehingga uji koneksi harus diulang.
- Mapping dengan versi API berbeda dari provider ditolak (`API_VERSION_MISMATCH`).
- Provider dinonaktifkan → antrean ditunda tanpa menghitung percobaan.

## Kembali ke sandbox / menghentikan

- **Nonaktifkan** provider untuk menghentikan pengiriman segera.
- **Cabut** kredensial production bila ada indikasi kebocoran, lalu minta kredensial baru ke lembaga.
- Mengubah environment kembali ke Sandbox tidak menghapus referensi eksternal production.
