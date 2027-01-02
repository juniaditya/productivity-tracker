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

# Rencana kerja: Tahap 3

Acuan: bagian Tahap 3 di [desain.md](desain.md). Dikerjakan langsung di sesi ini. Rilis disetujui 25 Desember 2026; migrasi database sudah diterapkan.

- [x] 1. Aturan target per tanggal di `insight.ts` (`targetOn`, `streakFor`) dan aturan saran di `habit-suggestion.ts`, dengan tes.
- [x] 2. Migrasi V6: tabel `daily_targets` dan fungsi `restore_backup(p_data, p_dry_run)`, diuji di Postgres lokal.
- [x] 3. `backup.ts`: kumpulkan dan periksa berkas backup, dengan tes. Rute ekspor lama dihapus.
- [x] 4. Tampilan: target dan backup di Settings, saran di Habits, target di Insight.
- [x] 5. Tes, lint, build, lalu periksa di browser pada 375px, 768px, dan 1440px.

Yang paling rawan: berkas backup lama yang barisnya dobel, kategori atau habit yang sudah ganti nama, pulihkan dua kali, gagal di tengah jalan, dan streak lama setelah target diubah.

Urutan rilis: migrasi database dulu, baru push. Kode baru membaca tabel yang belum ada di database lama.

# Rencana kerja: mengisi Timeline

Acuan: bagian terakhir di [desain.md](desain.md). Rilis disetujui 26 Desember 2026, tanpa migrasi database.

- [x] 1. Aturan jam di `src/lib/timeline.ts` (`draftAt`, `nextFree`, `resizeEdge`, `categoryHabits`), dengan tes.
- [x] 2. Popup di `src/components/timeline-popup.tsx`, menggantikan `timeline-block-editor.tsx`.
- [x] 3. Kalender satu layar, membesar di HP, tarikan, dan Urungkan di `src/components/timeline-editor.tsx`.
- [x] 4. Tes, lint, build, lalu periksa di browser pada HP, tablet, dan laptop.
- [x] 5. Disetujui pengguna, lalu rilis. Belum dicoba di HP sungguhan.

## Dua kegiatan di satu waktu

- [x] 1. Aturan di `src/lib/timeline.ts` (`sharedRoomAt`, `placeDraft`, `sideBlocks`, `resizeEdge`), dengan tes.
- [x] 2. Baris tindakan dan "Sambil apa?" di `src/components/timeline-popup.tsx`.
- [x] 3. Tarikan yang menabrak dan kotak samping di `src/components/timeline-editor.tsx`.
- [x] 4. Tes, lint, build, lalu periksa di browser pada HP, tablet, dan laptop.
- [x] 5. Disetujui pengguna, lalu rilis. Belum dicoba di HP sungguhan.

## Popup "Bilah" dan kegiatan lewat tengah malam

- [x] 1. Aturan di `src/lib/timeline.ts` (`splitNights`, `joinNights`, `settle`, batas dua hari) dan `src/lib/category-icon.ts`, dengan tes.
- [x] 2. Popup baru di `src/components/timeline-popup.tsx`.
- [x] 3. Kalender yang menyambung ke hari besok di `src/components/timeline-editor.tsx`.
- [x] 4. Tes, lint, build, lalu periksa di browser pada HP, tablet, dan laptop.
- [x] 5. Disetujui pengguna, lalu rilis. Belum dicoba di HP sungguhan.

## Geser hari dan kerangka muat

- [x] 1. Geser ke samping, tahan untuk menandai, dan minggu di sebelahnya dibaca lebih dulu di `src/components/timeline-editor.tsx`.
- [x] 2. Kerangka per halaman (`loading.tsx`) dan `src/components/skeleton.tsx`.
- [x] 3. Tes, lint, build, lalu periksa di browser pada HP, tablet, dan laptop.
- [x] 4. Disetujui pengguna, lalu rilis. Belum dicoba di HP sungguhan.

# Rencana kerja: aplikasi Android

- [x] 1. Identitas aplikasi di situs: manifest, ikon, dan `assetlinks.json`.
- [x] 2. Proyek `android/`, skrip `scripts/rilis-android.sh`, dan folder `rilis-android/`.
- [x] 3. Skill per tugas di `.claude/skills/`: arsitek, tampilan, keamanan, uji, rilis.
- [x] 4. APK 1.0.0 dibangun, ditandatangani, dan diperiksa isinya.
- [x] 5. Disetujui pengguna, lalu rilis situs.
- [x] 6. Tombol unduh di bagian paling bawah Settings.
- [x] 7. Dirilis versi 1.0.1: memperbaiki 1.0.0 yang langsung tertutup saat dibuka (ditemukan di emulator Android 14).
- [ ] 8. Coba di HP sungguhan.
