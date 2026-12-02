// Calculator ToppingUP — Cloudflare Worker + Neon Postgres
// Secret: DATABASE_URL (connection string Neon) — isi di Worker → Settings → Variables and Secrets
import { neon } from '@neondatabase/serverless';

// tanda tangan: hanya data URL gambar, maks ±150 KB
const ttd = v => (typeof v === 'string' && /^data:image\/(png|jpeg);base64,/.test(v) && v.length < 200000) ? v : null;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (!env.DATABASE_URL) return json({ error: 'DATABASE_URL belum diset' }, 500);
    const sql = neon(env.DATABASE_URL);

    try {
      // daftar produk aktif (harga 2)
      if (url.pathname === '/api/produk' && req.method === 'GET') {
        const rows = await sql`SELECT kode,nama,pita,harga_bal,harga_slof,harga_pak,baru,urut FROM produk WHERE aktif ORDER BY urut`;
        return json(rows);
      }

      // simpan nota
      if (url.pathname === '/api/nota' && req.method === 'POST') {
        const b = await req.json();
        if (!b.no_nota || !b.promotor || !b.outlet || !b.hp_outlet || !Array.isArray(b.items) || !b.items.length)
          return json({ error: 'Data nota tidak lengkap' }, 400);
        // hitung ulang total dari item (jangan percaya total kiriman)
        const items = b.items.slice(0, 200).map(i => ({
          kode: String(i.kode).slice(0, 20), nama: String(i.nama).slice(0, 80), satuan: String(i.satuan).slice(0, 10),
          qty: Math.max(0, parseInt(i.qty) || 0), harga: Math.max(0, parseInt(i.harga) || 0),
        }));
        const total = items.reduce((a, i) => a + i.qty * i.harga, 0);
        const no = String(b.no_nota).slice(0, 40), waktu = b.waktu || new Date().toISOString();
        const promotor = String(b.promotor).slice(0, 80), outlet = String(b.outlet).slice(0, 120);
        const kc = b.kode_customer ? String(b.kode_customer).slice(0, 20) : null;
        const ins = await sql`INSERT INTO nota (no_nota,waktu,promotor,outlet,hp_outlet,items,total,teks_nota,kode_customer,alamat,ttd_promotor,ttd_toko)
          VALUES (${no}, ${waktu}, ${promotor}, ${outlet}, ${String(b.hp_outlet).replace(/\D/g, '').slice(0, 16)},
                  ${JSON.stringify(items)}::jsonb, ${total}, ${String(b.teks_nota || '').slice(0, 8000)}, ${kc}, ${String(b.alamat || '').slice(0, 300)}, ${ttd(b.ttd_promotor)}, ${ttd(b.ttd_toko)})
          ON CONFLICT (no_nota) DO NOTHING RETURNING id`;
        // detail item untuk tracking histori selling per toko (1 slof = 10 pak)
        if (ins.length) await sql`INSERT INTO nota_item (no_nota,waktu,kode_customer,outlet,promotor,kode_produk,nama_produk,satuan,qty,qty_pak,harga,subtotal)
          SELECT ${no}, ${waktu}, ${kc}, ${outlet}, ${promotor}, x->>'kode', x->>'nama', x->>'satuan', (x->>'qty')::int,
                 CASE WHEN x->>'satuan'='slof' THEN (x->>'qty')::int*10 ELSE (x->>'qty')::int END,
                 (x->>'harga')::int, (x->>'qty')::int*(x->>'harga')::int
          FROM jsonb_array_elements(${JSON.stringify(items)}::jsonb) x`;
        // simpan nomor WA toko untuk saran kunjungan berikutnya
        const hpWa = String(b.hp_outlet).replace(/\D/g, '').slice(0, 16);
        if (kc && /^62\d{8,13}$/.test(hpWa)) await sql`UPDATE customer SET hp_wa=${hpWa}, hp_wa_at=now() WHERE kode=${kc}`;
        return json({ ok: true, total });
      }

      // riwayat nota per promotor
      if (url.pathname === '/api/nota' && req.method === 'GET') {
        const promotor = url.searchParams.get('promotor') || '';
        if (!promotor) return json([]);
        const rows = await sql`SELECT no_nota,waktu,promotor,outlet,hp_outlet,items,total,teks_nota,kode_customer,alamat FROM nota
          WHERE promotor = ${promotor} ORDER BY waktu DESC LIMIT 50`;
        return json(rows);
      }

      // cari customer (nama / kode)
      if (url.pathname === '/api/customer' && req.method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        if (q.length < 2) return json([]);
        const like = '%' + q.replace(/[%_]/g, '') + '%';
        const zona = url.searchParams.get('zona') || null;
        const rows = await sql`SELECT kode,nama,alamat,kelurahan,kecamatan,kota,hp,hp_wa,sales_group FROM customer
          WHERE aktif AND (${zona}::text IS NULL OR sales_group = ${zona}) AND (lower(nama) LIKE ${like} OR kode LIKE ${like})
          ORDER BY (lower(nama) LIKE ${q.replace(/[%_]/g, '') + '%'}) DESC, nama LIMIT 25`;
        return json(rows);
      }

      // daftar zona promotor (Sales Group customer aktif)
      if (url.pathname === '/api/zona' && req.method === 'GET') {
        const rows = await sql`SELECT sales_group zona, count(*)::int n FROM customer WHERE aktif AND sales_group IS NOT NULL GROUP BY 1 ORDER BY 1`;
        return json(rows);
      }

      // histori selling per toko
      if (url.pathname === '/api/customer/history' && req.method === 'GET') {
        const kode = url.searchParams.get('kode') || '';
        if (!kode) return json({ error: 'kode kosong' }, 400);
        const [cust] = await sql`SELECT kode,nama,alamat,kelurahan,kecamatan,kota,hp,sales_group FROM customer WHERE kode=${kode}`;
        const produk = await sql`SELECT kode_produk, max(nama_produk) nama_produk, sum(qty_pak)::int total_pak, sum(subtotal)::bigint total_rp,
            count(DISTINCT no_nota)::int jml_nota, max(waktu) terakhir
          FROM nota_item WHERE kode_customer=${kode} GROUP BY kode_produk ORDER BY total_pak DESC`;
        const nota = await sql`SELECT no_nota,waktu,promotor,items,total,teks_nota,hp_outlet FROM nota WHERE kode_customer=${kode} ORDER BY waktu DESC LIMIT 30`;
        return json({ customer: cust || null, produk, nota });
      }

      // admin: upload customer list (ZSDR35) — butuh PIN
      if (url.pathname.startsWith('/api/admin/')) {
        const pin = req.headers.get('x-admin-pin') || '';
        const [st] = await sql`SELECT value FROM app_setting WHERE key='admin_pin'`;
        if (!st || pin !== st.value) return json({ error: 'PIN admin salah' }, 401);

        if (url.pathname === '/api/admin/customer' && req.method === 'POST') {
          const b = await req.json();
          const rows = (b.rows || []).slice(0, 2000).filter(r => r.kode && r.nama);
          const col = k => rows.map(r => (r[k] == null ? null : String(r[k]).slice(0, 300)));
          await sql`INSERT INTO customer (kode,nama,alamat,kelurahan,kecamatan,kota,hp,sales_group,salesman,cust_group,aktif,batch,updated_at)
            SELECT k,n,a,kl,kc,kt,h,sg,sm,cg,true,${String(b.batch)},now()
            FROM unnest(${col('kode')}::text[],${col('nama')}::text[],${col('alamat')}::text[],${col('kelurahan')}::text[],${col('kecamatan')}::text[],
                        ${col('kota')}::text[],${col('hp')}::text[],${col('sales_group')}::text[],${col('salesman')}::text[],${col('cust_group')}::text[])
                 AS t(k,n,a,kl,kc,kt,h,sg,sm,cg)
            ON CONFLICT (kode) DO UPDATE SET nama=EXCLUDED.nama,alamat=EXCLUDED.alamat,kelurahan=EXCLUDED.kelurahan,kecamatan=EXCLUDED.kecamatan,
              kota=EXCLUDED.kota,hp=EXCLUDED.hp,sales_group=EXCLUDED.sales_group,salesman=EXCLUDED.salesman,cust_group=EXCLUDED.cust_group,
              aktif=true,batch=EXCLUDED.batch,updated_at=now()`;
          return json({ ok: true, n: rows.length });
        }
        // selesai import: toko yang tidak ada di file terbaru dinonaktifkan
        if (url.pathname === '/api/admin/customer/finish' && req.method === 'POST') {
          const b = await req.json();
          const off = await sql`UPDATE customer SET aktif=false WHERE aktif AND batch IS DISTINCT FROM ${String(b.batch)} RETURNING kode`;
          const [c] = await sql`SELECT count(*)::int n FROM customer WHERE aktif`;
          return json({ ok: true, aktif: c.n, nonaktif: off.length });
        }
        if (url.pathname === '/api/admin/stat' && req.method === 'GET') {
          const [c] = await sql`SELECT count(*) FILTER (WHERE aktif)::int aktif, max(updated_at) terakhir FROM customer`;
          return json(c);
        }
      }

      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: e.message }, 500);
    }
  },
};
