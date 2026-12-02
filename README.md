# Calculator ToppingUP

Kalkulator nota topping up untuk promotor (tampilan HP). Harga memakai **Harga 2** (PT Gawih Jaya, berlaku 16 Nov 2026).
Nota dikirim ke WhatsApp outlet (tanpa printer) dan tersimpan di database.

**Stack:** Cloudflare Worker (static assets + API) · Neon Postgres (project `calculator-toppingup`)

## Fitur
- Input promotor, nama outlet, No HP/WA outlet
- Pilih produk (cari), satuan Pak / Slof / Bal, jumlah → subtotal & total otomatis
- Preview nota → **Simpan & Kirim via WA** (wa.me ke nomor outlet)
- Riwayat nota per promotor + kirim ulang WA
- Draft tersimpan di HP; nota tetap tersimpan lokal bila sinyal hilang, disinkron otomatis

## API
- `GET /api/produk` — daftar produk aktif
- `POST /api/nota` — simpan nota (total dihitung ulang di server)
- `GET /api/nota?promotor=NAMA` — 50 nota terakhir

## Database
`schema.sql` (tabel `produk`, `nota`) dan `seed.sql` (Harga 2). Update harga: jalankan ulang `seed.sql` versi baru (upsert per kode).

## Deploy
Cloudflare → Workers & Pages → Create → Import repository → pilih repo ini (build otomatis tiap push).
Lalu Settings → Variables and Secrets → tambah secret `DATABASE_URL` (connection string Neon).

Develop Program By Nurman Catra
