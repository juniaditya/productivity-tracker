---
name: android-uji
description: Pengujian aplikasi Android Focus Ledger sebelum dikirim ke pengguna. Pakai setelah build APK, setelah mengubah proxy/manifest/assetlinks, atau saat aplikasi menampilkan bilah alamat.
---
# Uji

1. Situs tanpa login: `/manifest.webmanifest` dan `/.well-known/assetlinks.json` membalas 200 JSON; `/timeline` tetap dialihkan ke login.
2. `npm test`, `npx tsc --noEmit`, `npx next build`.
3. APK: `apksigner verify`, lalu `aapt2 dump badging` untuk nama paket, versi, izin, dan SDK.
4. Sidik jari APK sama dengan `assetlinks.json` (diperiksa `scripts/rilis-android.sh`).
5. **Pasang dan buka APK-nya sebelum dikirim ke pengguna**, di HP atau emulator, lalu cek `adb logcat -b crash`. Versi 1.0.0 lolos langkah 1–4 tetapi langsung tertutup saat dibuka.
6. Di HP: pasang menimpa versi lama, masuk, isi Timeline, tombol kembali, mode gelap, unduh dan pulihkan backup, tanpa internet.

Muncul bilah alamat = verifikasi gagal: cek langkah 1 di situs yang aktif dan langkah 4, lalu pasang ulang.
Laporkan apa yang belum diuji, terutama kalau belum dicoba di HP sungguhan.

Disarikan dari android/skills `testing-setup` (Apache-2.0) dan rcosteira79/android-skills `android-testing` (MIT).
