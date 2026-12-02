// Calculator ToppingUP — Cloudflare Worker + Neon Postgres
// Secret: DATABASE_URL (connection string Neon) — isi di Worker → Settings → Variables and Secrets
import { neon } from '@neondatabase/serverless';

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
        await sql`INSERT INTO nota (no_nota,waktu,promotor,outlet,hp_outlet,items,total,teks_nota)
          VALUES (${String(b.no_nota).slice(0, 40)}, ${b.waktu || new Date().toISOString()}, ${String(b.promotor).slice(0, 80)},
                  ${String(b.outlet).slice(0, 120)}, ${String(b.hp_outlet).replace(/\D/g, '').slice(0, 16)},
                  ${JSON.stringify(items)}::jsonb, ${total}, ${String(b.teks_nota || '').slice(0, 8000)})
          ON CONFLICT (no_nota) DO NOTHING`;
        return json({ ok: true, total });
      }

      // riwayat nota per promotor
      if (url.pathname === '/api/nota' && req.method === 'GET') {
        const promotor = url.searchParams.get('promotor') || '';
        if (!promotor) return json([]);
        const rows = await sql`SELECT no_nota,waktu,promotor,outlet,hp_outlet,items,total,teks_nota FROM nota
          WHERE promotor = ${promotor} ORDER BY waktu DESC LIMIT 50`;
        return json(rows);
      }

      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: e.message }, 500);
    }
  },
};
