# Rencana kerja: Insight gabungan

Acuan: [desain.md](desain.md). Dikerjakan langsung di sesi ini, tanpa commit dan push.

## Batasan

- Timeline, Habits, Settings, dan database tidak diubah.
- Tidak ada library baru. Tes memakai `node --test` bawaan Node.
- Target: 300 menit per hari, 2.100 menit per minggu Senin–Minggu.

## File

| File | Isi |
|---|---|
| `src/lib/insight.ts` | Semua aturan hitung, tanpa React dan tanpa database |
| `src/lib/insight.test.ts` | Tes aturan hitung |
| `src/lib/supabase/read-pages.ts` | Membaca data per 1.000 baris |
| `src/app/(app)/(insight)/` | Halaman `/`, kerangka muat, dan pesan gagal |
| `src/components/insight/` | Tampilan: pemilih periode, grafik, pola waktu, reward, detail kategori |
| `src/app/globals.css` | Warna grafik terang dan gelap |
| `src/components/app-shell.tsx` | Menu menjadi empat |
| `next.config.ts` | `/insights` dialihkan ke `/` |

## Urutan

- [x] 1. Aturan hitung dan tesnya: periode, pembanding, skor, data tipis, streak, jam terbaik, hari tipikal, sesi, gangguan fokus, judul, pembacaan di atas 1.000 baris.
- [x] 2. Halaman, menu, pengalihan alamat, pemilih periode, dan skor.
- [x] 3. Komposisi waktu, peta setahun, pola waktu, dan reward.
- [x] 4. Detail kategori dan gangguan fokus.
- [x] 5. Hapus komponen yang tidak dipakai lagi, perbarui README.
- [x] 6. Tes, lint, build, lalu periksa di 375px, 768px, dan 1440px dalam mode terang dan gelap.

## Yang paling rawan

1. Data setahun lebih dari 1.000 baris harus terbaca semua.
2. Hari atau minggu kosong tidak boleh menurunkan skor atau memutus streak.
3. Periode berjalan dibandingkan dengan bagian yang sama dari periode sebelumnya.
4. Tidur yang melewati tengah malam tetap satu sesi.
5. Total di daftar kategori sama dengan total di detailnya.
