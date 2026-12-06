# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · **Bahasa Indonesia** · [Nederlands](nl.md) · [Polski](pl.md)

[Unduh WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Kode sumber 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Catatan rilis](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Kelola WordPress dari **ChatGPT dan Codex**. IdeaPress menjalankan alat WordPress melalui MCP dan mengembalikan hasilnya dalam percakapan yang sama. Koneksi berjalan tanpa antarmuka percakapan terpisah atau kunci API model.

## Komponen

- **WordPress Bridge 1.0.0** mendukung berkas tema, pratinjau, penerbitan, pemulihan, dan impor media.
- **Server MCP 1.0.0** menggunakan Streamable HTTP dan OAuth/PKCE, serta melindungi kredensial koneksi.
- **Paket ChatGPT/Codex** dibuat dari URL publik server dan berisi manifes, koneksi OAuth, ikon, dan panduan.
- **Dasbor koneksi** untuk menambah situs, mengizinkan klien, dan meninjau perubahan. Menu mendukung papan ketik dan bantuan berbahasa Persia dapat dicari di `/#help` atau dibuka dari halaman masuk.

Satu pemilik dapat mengelola beberapa situs dan koneksi OAuth dengan kuota bersama. Transfer berkas langsung mendukung Worker 1.0.0 dan Bridge 0.8.0 atau lebih baru. [Transfer berkas dan gambar unggulan (bahasa Persia)](../NATIVE-MEDIA.fa.md)

## Penerapan di Cloudflare

Rilis ini mencakup Worker, penyimpanan D1 persisten, OAuth, migrasi, dan konfigurasi Wrangler. [Penyiapan paket gratis (bahasa Persia)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Untuk peningkatan versi, salin `cloudflare/wrangler.jsonc` dan `cloudflare/.secrets.json` ke lokasi yang sama. Pertahankan nama Worker, ID D1, dan `ENCRYPTION_KEY`. Jika binding Browser atau Queue belum ada, jalankan `npm run cf:upgrade`. Selanjutnya jalankan `npm ci`, `npm run cf:build`, dan `npm run cf:deploy`. Gunakan `npm.cmd` di Windows CMD. Periksa versi aktif di `/health`.

## Menjalankan server Node

Gunakan Node.js 24.18 atau lebih baru dan npm. Pembuatan ulang ZIP WordPress membutuhkan Python 3. ZIP yang dirilis dapat langsung dipasang.

```sh
npm ci
npm run setup
npm start
```

Buka `http://localhost:3100` dan masuk dengan `ADMIN_PASSWORD` dari `.env`. Jaga kerahasiaan berkas tersebut. Untuk klien web, sediakan layanan melalui HTTPS dan atur `PUBLIC_URL` ke origin publiknya.

Pasang `dist/ideapress-bridge-1.0.0.zip` di WordPress. Di **Situs Saya**, masukkan URL HTTPS publik dan tingkat akses, lalu buka tautan dan setujui koneksi di WordPress. Anda juga dapat memulai dari **Perkakas → IdeaPress**. Kata sandi aplikasi adalah opsi lanjutan. Jaga kerahasiaan kata sandi utama WordPress. Instalasi satu situs dengan HTTPS publik didukung.

## Menghubungkan ChatGPT dan Codex

Setelah server tersedia melalui HTTPS, unduh paket dari halaman koneksi atau buat paket dengan pemeriksaan daring.

```sh
npm run package:chatgpt
```

`dist/ideapress-chatgpt-codex-1.0.0.zip` berisi `plugin.json`, `mcp.json`, dan panduan bersama. Paket memakai endpoint publik dan tidak menyimpan kredensial. Pasang di akun klien setelah layanan diterapkan. [Penyiapan OAuth, klien, dan CLI (bahasa Persia)](../CHATGPT-CODEX.fa.md)

## Kemampuan dan persetujuan

Katalog berisi 112 alat untuk situs, konten, media, komentar, kategori, tag, revisi, pengaturan, tema, berkas, pratinjau, penerbitan, dan pemulihan. Termasuk operasi Elementor dan pembaruan massal yang didukung.

Koneksi dimulai dalam mode ketat. Mode seimbang memungkinkan pemilik memberi izin awal untuk tindakan berisiko rendah per situs dan koneksi. Setujui perubahan sensitif melalui dasbor atau kartu persetujuan yang kompatibel. Persetujuan dapat mencakup hingga 20 suntingan item yang sama dalam 30 menit. Aktivasi kode dan perubahan status terbit perlu persetujuan terpisah. Usulan kedaluwarsa setelah 30 menit. Penulisan berkas membutuhkan hash versi yang dibaca. Operasi gagal tidak diulang otomatis.

Penerbitan tema memerlukan pratinjau yang telah ditinjau dan cadangan terbaru untuk berkas dan basis data. PHP pada berkas tema diperiksa dengan PHP CLI. Cuplikan bawaan memakai pengurai PHP. Koneksi MCP berjalan tanpa `OPENAI_API_KEY`.

## Pengujian dan hosting

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Jalankan `npx playwright install chromium` dan `npm run test:browser` untuk pengujian peramban. Perbandingan visual memerlukan situs staging dan acuan yang ditinjau. Gunakan disk persisten untuk SQLite, cadangkan `.env` bersama data, dan jalankan satu instans Node. Di Cloudflare, lindungi D1 dan kunci enkripsi privat di Worker Secrets. Kedua opsi dirancang untuk satu pemilik.

[Penerapan](../DEPLOYMENT.md) · [Alat](../TOOLS.md) · [Arsitektur dan keamanan](../ARCHITECTURE.md) · [Validasi](../VALIDATION.md) · [Dasbor (bahasa Persia)](../WORKSPACE-0.10.fa.md) · [Staging (bahasa Persia)](../STAGING.fa.md) · [Riwayat perubahan](../../CHANGELOG.md)

IdeaPress dikembangkan secara independen dengan lisensi GPL-2.0-or-later. [Perbandingan WPVibe (bahasa Persia)](../WPVIBE-REVIEW.fa.md) · [Catatan 0.9.0 (bahasa Persia)](../REVIEW-0.9.fa.md) · [Perbaikan 0.9.1 (bahasa Persia)](../HOTFIX-0.9.1.fa.md)
