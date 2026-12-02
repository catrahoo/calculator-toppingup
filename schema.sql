CREATE TABLE IF NOT EXISTS produk (
  kode text PRIMARY KEY, nama text NOT NULL, pita text, harga_bal integer NOT NULL, harga_slof integer NOT NULL, harga_pak integer NOT NULL,
  baru boolean DEFAULT false, aktif boolean DEFAULT true, urut integer DEFAULT 0, updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS nota (
  id bigserial PRIMARY KEY, no_nota text UNIQUE NOT NULL, waktu timestamptz NOT NULL, promotor text NOT NULL, outlet text NOT NULL,
  hp_outlet text NOT NULL, items jsonb NOT NULL, total bigint NOT NULL, teks_nota text, created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS nota_promotor_waktu ON nota (promotor, waktu DESC);
