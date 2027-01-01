---
name: android-tampilan
description: Tampilan aplikasi Android Focus Ledger - ikon, layar pembuka, warna bilah sistem, mode gelap, dan kenyamanan sentuh. Pakai saat mengubah ikon, splash, warna, atau tata letak HP.
---
# Tampilan

- Ikon adaptif: gambar utama di dalam 66 dari 108 dp bagian tengah, plus versi `monochrome`. Sumber web ada di `public/icons/`; ubah keduanya bersama.
- Warna latar cangkang, `manifest.ts`, dan `viewport.themeColor` harus sama dengan `--background` di `globals.css`, terang dan gelap, supaya tidak berkedip saat dibuka.
- Hormati `env(safe-area-inset-*)` sekali saja per tepi; jangan jarak ganda.
- Target sentuh minimal 44 px. Tombol kembali menutup popup dulu.
- Ikuti `desain.md`: sedikit teks, bahasa Indonesia, kalender Timeline tetap.
- Tunjukkan contoh dulu sebelum mengubah tampilan.

Disarikan dari android/skills `edge-to-edge` (Apache-2.0), disesuaikan karena aplikasi ini tidak memakai Compose.
