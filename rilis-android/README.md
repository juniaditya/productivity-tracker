# Rilis aplikasi Android

Satu folder per versi: `v<versi>/FocusLedger-v<versi>.apk`, `CATATAN.md` (isi perubahan), dan `SHA256.txt`.

**Kapan perlu APK baru?** Hanya kalau cangkangnya berubah: ikon, nama, izin, alamat situs, atau syarat Android. Perubahan tampilan dan fitur di situs langsung muncul di aplikasi tanpa pasang ulang.

| Bagian | Naik ketika | Contoh |
| --- | --- | --- |
| Pertama | Perubahan besar | 1.4.2 → 2.0.0 |
| Kedua | Fitur baru di aplikasi | 1.0.0 → 1.1.0 |
| Ketiga | Perbaikan kecil | 1.1.0 → 1.1.1 |

Membuat versi baru: ubah `android/versi.properties`, tulis `rilis-android/v<versi>/CATATAN.md`, lalu jalankan `scripts/rilis-android.sh`. Skrip ini juga memperbarui tombol unduh di bagian bawah Settings (`public/unduh/` dan `src/lib/android-app.json`).

**Kunci tanda tangan tidak ada di repo ini.** Tanpa kunci yang sama, versi baru tidak bisa dipasang menimpa versi lama.
