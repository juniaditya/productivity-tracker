---
name: android-arsitek
description: Struktur dan keputusan teknis aplikasi Android Focus Ledger (cangkang Trusted Web Activity). Pakai sebelum menambah fitur Android, mengganti alamat situs, menaikkan Gradle/AGP/SDK, atau memilih antara perubahan di situs dan di aplikasi.
---
# Arsitek

- Aplikasi ini cangkang TWA: isinya situs di `src/`, cangkangnya `android/`. Kerjakan fitur di situs dulu; ubah cangkang hanya kalau butuh kemampuan Android.
- Jangan menambah Kotlin, Compose, atau pustaka lain tanpa kebutuhan nyata.
- `applicationId` (`app.focusledger.mobile`) tidak boleh berubah: Android akan menganggapnya aplikasi lain.
- Ganti alamat situs: `host`, `situs`, `asset_statements` di `strings.xml`, dan `res/xml/shortcuts.xml`. Situs baru harus menyajikan `assetlinks.json` yang sama.
- `/.well-known/assetlinks.json` dan `/manifest.webmanifest` harus terbuka tanpa login (`src/proxy.ts`).
- Menaikkan AGP: cocokkan Gradle, JDK, dan compileSdk dengan tabel resmi, lalu jalankan build penuh. AGP 9 adalah perubahan besar, kerjakan terpisah.

Disarikan dari android/skills `agp-9-upgrade` (Apache-2.0) dan dokumentasi Android.
