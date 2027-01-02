# Desain: halaman Insight gabungan

Tanggal: 25 Desember 2026. Status: **disetujui**, sudah dibuat secara lokal, belum di-push.

## Tujuan

Aplikasi ini mencatat kegiatan per 15 menit. Halaman baru menjawab satu pertanyaan lewat visual: **"Apakah saya produktif dalam minggu, bulan, beberapa bulan, atau tahun ini?"**

Today dan Insights digabung. Kegiatan hari ini tetap dilihat di Timeline, dan habit yang belum dicentang tetap dilihat di Habits.

**Dianggap gagal kalau:** halaman kembali penuh tulisan, hari yang tidak dicatat dihitung sebagai hari malas, atau streak terasa menghukum.

## Keputusan pengguna

- Timeline sudah bagus dan tidak diubah.
- Today dan Insights menjadi satu halaman.
- Fokus pada rentang panjang, misalnya September sampai Desember atau setahun.
- Banyak visual, sedikit tulisan, ditambah satu kotak reward kecil.
- Produktif memakai klasifikasi kategori yang ada sekarang: Belajar, Kerja, Olahraga.
- Target 5 jam per hari.
- Pemilih periode terdiri dari empat tombol: Minggu, Bulan, Tahun, Custom.
- Tiga fitur dari data Timeline ikut masuk: detail kategori, hari tipikal, dan gangguan fokus.
- Push hanya setelah pengguna menyatakan cocok.

## Lingkup

| Berubah | Tidak berubah |
|---|---|
| Halaman pertama (`/`) menjadi Insight | Timeline (diubah belakangan, lihat bagian akhir) |
| `/insights` dialihkan ke `/` | Habits dan Settings (diubah belakangan, lihat bagian akhir) |
| Menu dari 5 menjadi 4: Insight, Timeline, Habits, Settings | Database dan cara menyimpan |

Yang hilang dari tampilan lama: ringkasan hari ini, daftar habit hari ini, persentase habit, dan perbandingan olahraga dengan belajar. Datanya tetap tersimpan.

## Susunan halaman

```
DESKTOP                                    HP: urutan sama, satu kolom
┌────────────────────────────────────────┐
│ [Minggu][Bulan][Tahun][Custom]  1 Sep – 25 Des 2026 │
├────────────────────────────────────────┤
│  (cincin)    5,8 j/hari   ▓▓▓▓▓▓ target 5 │
│    64%       ↗ +6 poin    ▣ 108/116 hari  │
├────────────────────────────────────────┤
│  batang bertumpuk: waktu habis ke mana    │
│  ● Belajar 142 j  ● Kerja 380 j  ...   →  │  sentuh: detail kategori
├────────────────────────────────────────┤
│  peta setahun: satu kotak per hari        │
├───────────────────┬────────────────────┤
│  [Jam terbaik]    │  reward mingguan    │
│  [Hari tipikal]   │                     │
└───────────────────┴────────────────────┘
```

Angka di sketch hanya contoh.

### 1. Pemilih periode

- Empat tombol: **Minggu** (Senin–Minggu), **Bulan**, **Tahun**, **Custom**. Bawaan: Bulan.
- **Custom** membuka pilihan tanggal mulai dan tanggal selesai, bebas sampai ke tanggalnya. Isi awalnya tanggal 1 tiga bulan lalu sampai hari ini, misalnya 1 September–25 Desember. Pilihan terakhir diingat di perangkat itu.
- Tanggal selesai tidak boleh sebelum tanggal mulai. Kalau terbalik, muncul pesan pendek di dekat kolomnya dan grafik tidak berubah.
- Panah ‹ › pindah ke periode sebelum atau sesudahnya, dan disembunyikan saat Custom dipilih. Batas mundur: 1 Januari tahun lalu. Tidak bisa maju melewati hari ini.
- Berganti periode tidak memuat ulang halaman.

### 2. Skor

- Cincin menampilkan persentase produktif.
- Rata-rata jam produktif per hari, dengan batang menuju target 5 jam.
- Selisih poin dari periode sebelumnya, memakai ikon naik atau turun dan bukan warna saja.
- Jumlah hari tercatat dari hari yang sudah lewat.

### 3. Waktu habis ke mana

- Batang bertumpuk rata-rata jam per hari: Produktif, Istirahat, Hiburan, Distraksi, Netral.
- Minggu dan Bulan: satu batang per hari. Tahun: satu batang per bulan.
- Custom menyesuaikan panjangnya: sampai 31 hari per hari, 32–92 hari per minggu, lebih dari itu per bulan.
- Di bawah grafik ada daftar kategori dengan total jamnya, dari yang terbanyak. Menyentuh satu kategori membuka detailnya.

**Detail kategori** terbuka sebagai jendela di desktop dan lembar dari bawah di HP, memakai periode yang sedang dipilih:

- Total jam dan selisihnya dari periode sebelumnya.
- Batang jam dengan pembagian waktu yang sama seperti grafik di atas.
- Rincian per judul, misalnya JLPT N2 dan Anki: empat teratas, sisanya "Lainnya".
- Jam yang biasa dipakai dan sesi terlama.
- **Gangguan fokus**, khusus kategori produktif: cincin fokus, jam fokus, jam yang bertumpuk dengan distraksi, dan batang delapan minggu terakhir. Bagian ini hanya muncul kalau ada catatan yang bertumpuk pada periode itu.

### 4. Peta setahun

- Satu kotak per hari untuk tahun pada akhir periode. Makin pekat berarti makin banyak jam produktif: 0, sampai 2, sampai 4, sampai 6, lebih dari 6 jam.
- Kotak bergaris putus berarti belum dicatat. Tanggal yang belum tiba dibuat kosong.
- Di HP, peta dibagi menjadi dua baris, Januari–Juni dan Juli–Desember, supaya tidak perlu digeser ke samping.

### 5. Pola waktu

Satu kotak dengan dua tombol, **Jam terbaik** (bawaan) dan **Hari tipikal**.

**Jam terbaik**

- Peta hari × jam, tujuh baris dan dua belas kolom berisi dua jam.
- Kepekatan menunjukkan rata-rata porsi produktif pada jam itu, dari hari yang tercatat saja.

**Hari tipikal**

- Dua pita 24 jam yang ditumpuk, supaya perubahannya langsung terlihat.
- Pembanding pertama: bulan awal dan bulan akhir periode, misalnya Sep dan Des. Kalau periodenya hanya di dalam satu bulan, pembandingnya periode sebelumnya.
- Pembanding kedua: hari kerja (Senin–Jumat) dan akhir pekan.
- Nama kategori dan jamnya muncul saat potongan pita disentuh.

### 6. Reward mingguan

- Cincin kecil minggu ini, misalnya 28/35 jam.
- Angka streak dalam minggu.
- Delapan lingkaran untuk minggu terakhir: tercapai, dilindungi, terlewat, belum dicatat, berjalan. Masing-masing punya ikon sendiri.
- Tujuh milestone yang sudah ada tampil sebagai lencana ikon: terbuka atau terkunci. Nama dan syaratnya muncul saat disentuh.
- Kotak ini mengikuti sakelar **Milestones** yang sudah ada di Settings.

## Aturan hitung

| Ukuran | Cara hitung |
|---|---|
| Persentase produktif | jam produktif ÷ (produktif + hiburan + distraksi + netral). Istirahat seperti tidur tidak dihitung. |
| Rata-rata per hari | jam produktif ÷ hari tercatat. Hari ini tidak ikut, kecuali hanya hari ini yang tercatat, karena harinya belum selesai. |
| Hari tercatat | hari yang punya minimal satu aktivitas. |
| Aktivitas bertumpuk | dua aktivitas pada jam yang sama dihitung dua-duanya, sama seperti sekarang. |
| Pembanding | periode sebelumnya dengan jumlah hari lewat yang sama. Tampil "–" kalau hari tercatatnya kurang dari 3. |
| Target | 5 jam per hari, 35 jam per minggu Senin–Minggu. |
| Total per kategori | semua jam kategori itu pada periode terpilih. Jumlah semua kategori bisa melebihi 24 jam per hari karena aktivitas bertumpuk. |
| Rincian judul | huruf besar-kecil dan spasi di ujung diabaikan. Judul kosong atau sama dengan nama kategori masuk ke "Tanpa judul". |
| Jam yang biasa dipakai | rentang dua jam yang paling banyak terisi kategori itu. |
| Sesi terlama | blok kategori yang sama dan bersambung digabung, termasuk yang melewati tengah malam. |
| Hari tipikal | per 30 menit, kategori yang paling sering muncul di hari tercatat. Kalau lebih sering kosong, tampil "Belum dicatat". Setiap pita butuh minimal 3 hari tercatat. |
| Gangguan fokus | jam kategori produktif yang bertumpuk dengan kategori berklasifikasi Distraksi, dibagi total jam kategori itu. |
| Kategori diarsipkan | tetap dihitung, supaya riwayat lama tidak berubah. |

**Data tipis.** Kalau hari tercatat kurang dari separuh hari yang sudah lewat, cincin dibuat bergaris dan diberi label "Data belum lengkap". Tanpa ini, satu jam belajar dalam sebulan akan terlihat sebagai 100% produktif.

**Streak:**

1. Minggu yang mencapai 35 jam menambah streak.
2. Minggu tanpa catatan dilewati: tidak menambah dan tidak memutus.
3. Minggu yang tercatat tetapi meleset memakai pelindung. Streak tetap, tidak bertambah. Kalau streak masih 0, pelindung tidak terpakai.
4. Pelindung hanya ada satu dan terisi lagi setelah empat minggu tercapai. Kalau meleset saat pelindung kosong, streak kembali ke 0 dan pelindung terisi.
5. Minggu berjalan baru dihitung kalau sudah mencapai target, dan tidak pernah memutus streak.

Saat streak putus, tampilannya hanya kembali ke angka baru, tanpa pesan atau warna merah.

## Gaya visual

Identitas sekarang dipertahankan: hijau, font Geist, mode terang dan gelap. Saran amber dan bentuk membulat dari `ui-ux-pro-max` tidak dipakai karena kurang cocok untuk halaman padat data. Peta setahun terinspirasi "Year in Pixels" milik Daylio.

| Jenis waktu | Terang | Gelap |
|---|---|---|
| Produktif | `#00a07f` | `#00a888` |
| Istirahat | `#6a4ce2` | `#9887ef` |
| Hiburan | `#b98a00` | `#bd9000` |
| Distraksi | `#d92f4f` | `#e24d6b` |
| Netral | `#878787` | `#878787` |

Empat warna pertama lolos uji keterbacaan, termasuk untuk buta warna. Netral sengaja abu-abu.

- Detail kategori dan hari tipikal memakai warna kategori milik pengguna, sama seperti di Timeline. Karena warnanya bisa mirip, namanya selalu ada di legenda dan rincian.
- Kepekatan peta memakai satu warna, yaitu hijau Produktif.
- Tidak ada paragraf penjelasan di halaman. Label paling panjang tiga kata, dalam bahasa Indonesia. Nama menu Timeline, Habits, dan Settings tetap.
- Badge "Live data" tidak dipakai di halaman ini.
- Animasi hanya saat cincin dan batang berubah nilai, 200 ms, dan mati pada `prefers-reduced-motion`.

## Aksesibilitas

- Rincian grafik muncul saat disorot, disentuh, atau dipilih dengan keyboard. Kedua peta memakai satu titik fokus, lalu tombol panah untuk berpindah kotak.
- Legenda selalu terlihat, dan setiap grafik punya ringkasan untuk pembaca layar.
- Tombol minimal 44px di HP, dan fokus keyboard terlihat jelas.

## Keadaan khusus

| Keadaan | Tampilan |
|---|---|
| Belum ada catatan sama sekali | ilustrasi peta kosong dan tombol "Catat" ke Timeline |
| Periode kosong | cincin kosong dengan "Belum dicatat", bukan 0% |
| Hari tipikal kurang dari 3 hari tercatat | pita bergaris putus dengan "Belum cukup data" |
| Semua judul sama dengan kategori | rincian judul disembunyikan, hanya total yang tampil |
| Gagal memuat | pesan pendek dan tombol "Coba lagi", bukan grafik kosong |
| Memuat | kerangka dengan ukuran yang sama supaya halaman tidak bergeser |

## Data

- Memakai tabel yang ada, tanpa perubahan database. Targetnya sudah pasti, jadi cukup disimpan sebagai satu nilai di kode.
- Data dibaca bertahap per 1.000 baris, seperti di ekspor backup. Tanpa ini, data setahun bisa terpotong diam-diam oleh batas bawaan Supabase.
- Server mengirim blok ringkas (tanggal, jam, kategori) sejak 1 Januari tahun lalu, lalu halaman menghitung ulang saat periode diganti. Judul baru diambil saat kategori dibuka.
- Judul dan sesi untuk detail kategori baru dimuat saat kategorinya dibuka, supaya halaman utama tetap ringan.
- Tidak ada library baru. Grafik dibuat dengan SVG dan CSS.

## Pilihan yang dipertimbangkan

| Pilihan | Hasil |
|---|---|
| **Satu halaman Insight dengan pemilih periode** | Dipilih. Satu tempat untuk semua rentang waktu. |
| Today tetap ada, Insight diperluas | Ditolak. Today mengulang isi Timeline dan Habits. |
| Detail kategori sebagai menu sendiri | Ditolak. Detailnya terbuka dari Insight supaya menu tetap empat. |
| Halaman terpisah untuk minggu, bulan, dan tahun | Ditolak. Menunya bertambah dan sulit membandingkan. |

Streak harian juga ditolak karena bertentangan dengan prinsip di README: hari kosong itu netral.

## Nanti, bukan sekarang

Rekap bergaya "Wrapped", perbandingan dua periode bebas, target per kategori, target yang bisa diubah di Settings, pola tidur, lencana jam seumur hidup, pencarian judul dan catatan, serta hubungan habit dengan produktivitas.

## Selesai kalau

1. September–Desember 2026 bisa dipilih dan langsung menampilkan skor, komposisi, dan pembandingnya.
2. Aturan hitung dan streak di atas punya tes otomatis, termasuk hari kosong, minggu meleset, sesi yang melewati tengah malam, aktivitas bertumpuk, dan data di atas 1.000 baris.
3. Tidak ada geseran ke samping di lebar 375px, 768px, dan 1440px, dalam mode terang dan gelap.
4. Total jam di detail kategori sama dengan yang di daftar kategori untuk periode yang sama.
5. Semua fungsi bisa dipakai dengan keyboard.
6. Build dan lint lolos, dan Timeline tidak berubah.

## Lanjutan: Timeline, Habits, dan Settings

Disetujui 25 Desember 2026: Tahap 1 dan 2, tanpa perubahan database. Kalender Timeline tetap seperti semula.

- **Timeline:** tombol Save now dan Save di formulir dihapus. Semua isian langsung tersimpan, simpan yang gagal diulang, dan perubahan dari perangkat lain digabung. Ketukan di celah sampai 3 jam mengisi seluruh celah; celah yang lebih panjang diisi 1 jam. Ada Salin kemarin, judul terakhir, Urungkan, dan aktivitas lewat tengah malam.
- **Habits:** daftar centang harian dengan progres Senin–Minggu, lalu tampilan sebulan. Urutan diatur sendiri, dan arsip bisa dipulihkan.
- **Settings:** preferensi langsung tersimpan, urutan kategori bisa diatur, kartu Git dihapus.

## Tahap 3: saran habit, target sendiri, dan pulihkan backup

Disetujui 25 Desember 2026.

- **Saran habit:** di editor habit, pilih kategori dan durasi minimal. Kalau total kategori itu di Timeline pada tanggal tersebut mencapai batas, Habits menampilkan saran dengan tombol Centang. Habit tidak pernah tercentang sendiri. Memakai tabel lama `habit_rules`.
- **Target harian:** 1–12 jam per 30 menit di Settings, mingguan 7 kali lipatnya. Berlaku mulai Senin minggu ini. Minggu lama memakai target lamanya, dan sebelum target pertama diatur nilainya 5 jam.
- **Backup:** dibaca dengan urutan tetap. Sebelumnya data di atas 1.000 baris bisa terlewat atau dobel. Berkas dibuat di browser supaya tidak terkena batas ukuran respons server.
- **Pulihkan backup:** hanya mengisi yang kosong, dengan ringkasan sebelum konfirmasi dan backup otomatis. Berjalan dalam satu transaksi.

| Data | Yang ditambahkan |
|---|---|
| Timeline | Tanggal yang belum punya aktivitas sama sekali |
| Centang habit | Tanggal yang belum punya centang sama sekali, dan semua centang habit yang baru dipulihkan |
| Kategori, habit, saran, target, lencana | Yang belum ada. Dicocokkan dengan id, lalu nama |
| Zona waktu dan preferensi | Tidak diubah |

Pilihan yang ditolak: "Ganti semuanya", karena menghapus catatan setelah tanggal backup.

## Mengisi Timeline: satu layar dengan popup

Disetujui 26 Desember 2026, tanpa perubahan database. Ini mengganti baris kategori di atas kalender, formulir aktivitas, dan aturan isi celah di bagian Lanjutan.

- **Satu layar:** 00:00–24:00 selalu pas di layar. Di HP, kalender membesar selama popup terbuka karena 15 menit di tampilan penuh hanya beberapa piksel.
- **Isi:** ketuk area kosong. Jam mulai menyambung dari aktivitas sebelumnya kalau jaraknya sampai 3 jam. Ketuk kategori untuk menyimpan, lalu popup maju ke waktu kosong berikutnya.
- **Empat cara mengatur waktu:** tarik kotak baru, tarik di area kosong, tombol durasi, dan tombol ±15 menit.
- **Durasi "Biasa":** nilai tengah durasi kategori itu selama 60 hari terakhir, atau 1 jam kalau belum ada data.
- **Batas bersama:** menggeser batas dua aktivitas yang menempel mengubah keduanya. Di celah, batas berhenti di aktivitas berikutnya.
- **Detail:** judul, tanggal, jam persis, catatan, lanjut besok, dan gandakan.
- **Tempat popup:** di bawah pada HP, di samping kolom hari pada tampilan minggu, dan di kanan pada tampilan hari atau HP yang direbahkan.
- **Urungkan:** sampai 50 langkah, dan tidak menghapus isian dari perangkat lain.

Pilihan yang ditolak: Kuas (mudah meleset di HP) dan Pola (perkiraan bisa tersimpan sebagai fakta).

### Dua kegiatan di satu waktu

Disetujui 26 Desember 2026, tanpa perubahan database.

- **Baris tindakan:** Sambil, Pecah dua, Detail, dan Hapus menjadi baris abu-abu berikon di dasar popup, supaya tidak mirip tombol kategori.
- **Menabrak dari jam kosong:** kotak baru boleh ditarik melewati kegiatan lain. Kotaknya pindah ke samping dan popup bertanya "Sambil apa?". Ditarik kembali, ia menjadi kegiatan biasa.
- **Cara lain:** tombol Sambil di popup. Di HP, menarik langsung di atas kegiatan tidak lagi membuat kegiatan kedua karena sering terjadi tanpa sengaja.
- **Batas menahan** sekitar 15 menit, supaya menempelkan dua kegiatan tetap mudah.
- **Kegiatan lain tidak berubah.** Memperpanjang kegiatan yang tampil di samping tidak menggeser yang lain. Paling banyak dua kegiatan di jam yang sama.
- **Yang tampil di samping** dihitung dari isinya karena database tidak menyimpannya: kategori Distraksi dulu, lalu yang jumlahnya lebih sedikit, lalu yang lebih pendek.

Pilihan yang ditolak: Sisipkan dan Menyela, yang mengurung kegiatan kedua di dalam satu kegiatan.

### Popup "Bilah" dan kegiatan lewat tengah malam

Disetujui 1 Januari 2027, tanpa perubahan database. Ini mengganti susunan popup dan batas 24:00 di bagian sebelumnya.

- **Popup:** bilah kecil melayang. Jam mulai, jam selesai, dan lama adalah tombol yang membuka pengaturannya. Kategori berupa ikon bulat, diurutkan dari yang paling sering dipakai, dengan jam selesainya ("s.d. 05:00"). Di HP satu baris yang digeser ke samping, di laptop semuanya tampil.
- **Ikon kategori** ditebak dari nama (`src/lib/category-icon.ts`). Yang tidak dikenali memakai huruf depan, karena database tidak menyimpan ikon.
- **Menyambung:** tampilan hari tetap pas 00:00–24:00, dan di bawahnya langsung hari besok. Tarikan yang ditahan di tepi bawah menggulir kalender. Di tampilan minggu, tarik ke kolom sebelahnya atau tahan di bawah kolom.
- **Satu kegiatan di layar, dua baris di database:** dipecah di tengah malam saat disimpan, disambung lagi saat dibaca kalau kategori, judul, dan catatannya sama. Hapus, ganti, pindah, dan urungkan berlaku untuk keduanya. Selesai paling lambat 23:45 besok.
- **Kebiasaan lama tidur** dihitung dari tidur utuh, bukan dari potongannya.
- **Setelah popup ditutup** kalender kembali ke hari semula.
- **Di Detail**, jam selesai yang lebih kecil dari jam mulai menunggu tombol "Lanjut sampai … besok", karena bisa jadi jamnya belum selesai diketik.

Pilihan yang ditolak: popup Penggaris, Ubin, Balok, Roda, dan Saran; kalender Ekor malam (tidur lewat jam 6 tidak muat) dan Dua hari (kolom sempit di HP).

### Gerak jari dan waktu tunggu

- **Tetap satu layar:** di HP 00:00–24:00 tampil sekaligus, tidak digulir (pilihan C).
- **Geser ke samping** di tampilan hari mengganti hari. Hari di sebelahnya ikut terlihat selama digeser.
- **Naik turun tidak membuat apa pun.** Ketuk untuk mengisi, tahan lalu tarik untuk menandai rentang jam, tahan kegiatan lalu tarik untuk memindahkan. Mouse tetap bisa langsung menarik.
- **Minggu sebelum dan sesudahnya dibaca lebih dulu**, jadi pindah minggu biasanya tanpa menunggu. Isinya lalu dicocokkan lagi dengan server.
- **Kerangka sesuai halaman:** Insight, Timeline, Habits, dan Settings punya bentuk masing-masing. Tanggal yang belum dibaca memakai kerangka kalender.

## Aplikasi Android

Dibuat 1 Januari 2027, tanpa perubahan database.

- **Bentuk:** cangkang Trusted Web Activity di `android/` yang membuka situs satu layar penuh. Website tetap ada, dan di laptop bisa dipasang dari Chrome atau Edge.
- **Pembaruan:** perubahan situs langsung muncul di aplikasi. APK baru hanya untuk perubahan cangkang, satu folder per versi di `rilis-android/`.
- **Bukti kepemilikan:** `public/.well-known/assetlinks.json` berisi sidik jari kunci. Berkas itu dan `manifest.webmanifest` terbuka tanpa login.
- **Kunci tanda tangan** disimpan pengguna, tidak di repo.
- **Unduh:** kartu "Aplikasi Android" di bagian paling bawah Settings, berisi versi, ukuran, dan tombol Unduh. Skrip rilis memperbaruinya sendiri.

Pilihan yang ditolak: `.exe` (tidak jalan di Android) dan menulis ulang aplikasi dengan Kotlin atau React Native (dua aplikasi yang harus dirawat untuk isi yang sama).
