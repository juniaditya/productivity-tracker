---
name: android-rilis
description: Membuat versi baru APK Focus Ledger - penomoran, folder rilis, catatan perubahan, dan cara memasang. Pakai saat pengguna minta update, versi baru, atau file APK.
---
# Rilis

- Tanyakan dulu: apakah cangkangnya berubah? Kalau hanya situs, cukup rilis situs; tidak perlu APK.
- Naikkan `versiNama` (besar.fitur.perbaikan) dan `versiKode` (+1, tidak pernah turun) di `android/versi.properties`.
- Tulis `rilis-android/v<versi>/CATATAN.md`, lalu jalankan `scripts/rilis-android.sh`. Jangan menimpa folder versi lama. Skrip ikut memperbarui tombol unduh di Settings.
- Situs yang memuat `assetlinks.json` harus aktif sebelum APK dipasang.
- Commit dan push ke `main` hanya setelah pengguna setuju.
- Indonesia termasuk wilayah verifikasi pengembang Android sejak 30 September 2026. APK yang tidak terdaftar dipasang lewat "advanced flow" (sekali atur, tunggu 24 jam), lewat ADB, atau daftarkan paket dengan akun Limited Distribution (gratis, sampai 50 HP). Cek ulang aturannya: https://developer.android.com/developer-verification/guides

Disarikan dari Drjacky/claude-android-ninja `android-ci-cd` (Apache-2.0) dan dokumentasi versi Android.
