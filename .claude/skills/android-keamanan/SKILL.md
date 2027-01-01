---
name: android-keamanan
description: Keamanan aplikasi Android Focus Ledger - kunci tanda tangan, izin, koneksi, dan data. Pakai sebelum rilis APK, menambah izin atau intent-filter, atau menyentuh keystore.
---
# Keamanan

- Repo ini publik. Jangan commit `*.jks`, `*.keystore`, `keystore.properties`, atau kata sandi. Cek `git status` sebelum commit.
- Kunci hilang berarti aplikasi lama tidak bisa diperbarui. Ingatkan pengguna menyimpan dua salinan.
- Izin hanya `INTERNET`. Setiap tambahan harus punya alasan dan disetujui pengguna.
- Pertahankan `allowBackup="false"` dan `usesCleartextTraffic="false"`.
- Komponen `exported="true"` hanya LauncherActivity. FileProvider hanya untuk folder `twa_splash`.
- Data dilindungi Supabase Auth dan RLS di server, bukan oleh aplikasi.

Disarikan dari Drjacky/claude-android-ninja `android-security` dan `android-ci-cd` (Apache-2.0).
