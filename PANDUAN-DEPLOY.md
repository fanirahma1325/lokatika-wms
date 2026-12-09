# Lokatika 5.0 — Panduan Deploy (Netlify + sinkron)

Versi ini menyinkronkan **Backoffice, iPad, dan HP** lewat server kecil (Netlify Functions + Netlify Blobs).
Data, transaksi, dan akun disimpan di server, jadi semua perangkat melihat data yang sama.

> **Penting:** jangan deploy dengan *seret-lepas folder* (Netlify Drop). Cara itu hanya mengunggah
> halaman, servernya tidak ikut jalan, sehingga aplikasi kembali ke "mode perangkat" (data per browser,
> tidak sinkron). Pakai **GitHub** atau **Netlify CLI** seperti di bawah.

## Isi folder

| Folder/file | Fungsi |
|---|---|
| `public/` | Seluruh halaman: `admin.html` (Backoffice), `index.html` (iPad), `hp.html` (HP), `login.html`, `masuk.html` |
| `netlify/functions/api.mjs` | Server sinkron (`/api/*`): login, sesi, data, transaksi, akun, perangkat aktif |
| `netlify.toml` | Pengaturan Netlify (publish `public`, functions, header keamanan) |
| `package.json` | Dependensi `@netlify/blobs` |
| `dev-server.mjs` | Server uji lokal (tanpa Netlify) |

## Cara A — lewat GitHub (disarankan)

1. Buat repository baru di GitHub (boleh *private*), unggah **isi** folder `lokatika` ini (bukan zip-nya).
2. Di Netlify: **Add new site → Import an existing project → GitHub** → pilih repo tersebut.
   Untuk mengganti situs lama `lokatikawms`, buka situs itu → **Site configuration → Build & deploy → Link repository**.
3. Pengaturan build:
   - Build command: *(kosongkan)*
   - Publish directory: `public`
   - Functions directory: `netlify/functions` (otomatis terbaca dari `netlify.toml`)
4. **Deploy**. Setiap `git push` berikutnya akan otomatis ter-deploy ulang.

## Cara B — lewat Netlify CLI

```bash
cd lokatika
npm install
npx netlify-cli login
npx netlify-cli link          # pilih situs lokatikawms (atau buat baru)
npx netlify-cli deploy --prod
```

## Setelah deploy — wajib dicek

1. Buka `https://<situs>/admin.html` → masuk admin. Di halaman login harus tertulis **"Server sinkron aktif"**.
2. **Segera ganti password bawaan** di *Backoffice → Pengaturan & data → Akun*:

   | Akun | Password bawaan | Akses |
   |---|---|---|
   | `admin` | `AdminLokatika26` | Backoffice + iPad + HP |
   | `petugas1` | `gudang123` | iPad + HP |
   | `petugas2` | `gudang456` | iPad + HP |

   Admin juga bisa menambah/menonaktifkan akun petugas di sana.
3. Pindai QR "Buka di HP dan iPad" di Backoffice, lalu login dengan akun petugas di masing-masing perangkat.
4. Catat satu transaksi di iPad → dalam ±8 detik muncul di Backoffice (*Ringkasan → Aktivitas terbaru*) dan stok di HP ikut berubah.

## Alamat halaman

- Backoffice (admin saja): `/admin.html` → login di `/login.html`
- iPad: `/` → login petugas di `/masuk.html`
- HP: `/hp.html` → login petugas di `/masuk.html`

Sesi: admin 8 jam, petugas 12 jam. Salah password 5× → akun dikunci 60 detik.

## Yang baru di 5.0

- **Semua menu kerja di depan.** iPad: Cari · Ambil · Simpan · Hitung · Stok · Peta · Lainnya, dan halaman depan berisi tombol besar. HP: Cari · Ambil · Simpan · Hitung · Stok.
- **Stok gudang** di ketiga aplikasi: jumlah barang yang ada sekarang (status Aman/Menipis/Habis, per jenis, per satuan, cari & filter, ekspor CSV). Tab **Barang keluar** berisi rekap pengambilan.
- **Transaksi bergrafik** di Backoffice: per hari, komposisi, per petugas, jam sibuk.
- **Ringkasan, Denah & slotting, Rekomendasi** dibuat ringkas; analisis lengkap dilipat.
- **Tema light & clean** (`public/css/clean.css`, dimuat paling akhir di semua halaman): hanya tampilan, tidak mengubah ID/class/JS. Logo `assets/logo-gudang.svg` diberi `textLength` agar tulisan tidak terpotong di perangkat mana pun.
- **Tika**, asisten gudang (tombol mengambang di iPad & HP). Tanpa pengaturan apa pun Tika menjawab dari data Lokatika (offline).

## Opsional

- **Tika dengan AI** — isi environment variable `ANTHROPIC_API_KEY` (kunci API Anthropic) di Netlify → Project configuration → Environment variables, lalu deploy ulang. Pertanyaan bebas akan dijawab AI dengan data gudang sebagai konteks. Model bisa diganti lewat `LOKATIKA_AI_MODEL` (bawaan: `claude-haiku-5-5`). Pemakaian API berbayar sesuai akun Anthropic.

- **Environment variable `LOKATIKA_SECRET`** (Site configuration → Environment variables): isi teks acak panjang
  untuk kunci tanda tangan sesi. Jika kosong, server membuat kunci sendiri dan menyimpannya di Blobs.
- **Kuota:** setiap perangkat yang membuka aplikasi mengecek perubahan tiap 8 detik (berhenti saat tab/aplikasi
  tidak terlihat). Untuk pemakaian gudang beberapa perangkat, ini masih jauh di bawah kuota gratis Netlify.

## Uji di laptop (tanpa Netlify)

```bash
cd lokatika
node dev-server.mjs
# buka http://localhost:8888  (data uji tersimpan di folder .data/)
```

## Catatan data

Nama barang di `public/data.json` sudah dianonimkan (`ETIKET CONTOH xxxx`, `SKU-xxxx`); jumlah dan lokasi mengikuti data asli.
Jangan unggah file data asli bernama barang ke repository publik.
