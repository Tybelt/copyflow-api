import express from 'express';
import cors from 'cors';
import pg from 'pg';

const { Pool } = pg;
const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

const pool = new Pool({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  max: 10,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err) => {
  console.error('Unexpected PG pool error:', err);
});

async function query(sql, params = []) {
  const client = await pool.connect();
  try {
    const result = await client.query(sql, params);
    return result.rows;
  } finally {
    client.release();
  }
}

app.get('/api/health', async (_req, res) => {
  try {
    const rows = await query('select now() as server_time');
    res.json({
      ok: true,
      serverTime: rows[0].server_time,
      config: {
        host: process.env.PGHOST || null,
        port: process.env.PGPORT || null,
        database: process.env.PGDATABASE || null,
        user: process.env.PGUSER || null,
        passwordSet: Boolean(process.env.PGPASSWORD),
      },
    });
  } catch (error) {
    console.error('health error', error);
    res.status(500).json({
      ok: false,
      error: String(error?.message || error),
      code: error?.code || null,
      config: {
        host: process.env.PGHOST || null,
        port: process.env.PGPORT || null,
        database: process.env.PGDATABASE || null,
        user: process.env.PGUSER || null,
        passwordSet: Boolean(process.env.PGPASSWORD),
      },
    });
  }
});

app.get('/api/top-wallets', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 10), 50);
    const rows = await query(
      `
      select
        rank,
        wallet,
        trust_score,
        pnl,
        volume,
        updated_at
      from public.site_top_wallets_v
      order by rank asc
      limit $1
      `,
      [limit]
    );

    res.json({ ok: true, count: rows.length, data: rows });
  } catch (error) {
    console.error('top-wallets error', error);
    res.status(500).json({
      ok: false,
      error: String(error?.message || error),
      code: error?.code || null,
    });
  }
});

app.get('/api/trust-trends', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 10), 50);
    const days = Math.min(Number(req.query.days || 7), 90);

    const rows = await query(
      `
      with top_wallets as (
        select wallet
        from public.site_top_wallets_v
        order by rank asc
        limit $1
      )
      select
        t.bucket_date,
        t.wallet,
        t.series_label,
        t.trust_score
      from public.site_trust_trends_v t
      join top_wallets w on w.wallet = t.wallet
      where t.bucket_date >= current_date - ($2::int - 1)
      order by t.bucket_date asc, t.series_label asc
      `,
      [limit, days]
    );

    res.json({ ok: true, count: rows.length, data: rows });
  } catch (error) {
    console.error('trust-trends error', error);
    res.status(500).json({
      ok: false,
      error: String(error?.message || error),
      code: error?.code || null,
    });
  }
});

app.get('/api/recent-trades', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 25), 100);
    const rows = await query(
      `
      select
        wallet,
        market_title,
        side,
        trade_size_usd,
        traded_at,
        age_seconds
      from public.site_recent_trades_v
      order by traded_at desc
      limit $1
      `,
      [limit]
    );

    res.json({ ok: true, count: rows.length, data: rows });
  } catch (error) {
    console.error('recent-trades error', error);
    res.status(500).json({
      ok: false,
      error: String(error?.message || error),
      code: error?.code || null,
    });
  }
});

app.get('/api/market-mix', async (req, res) => {
  try {
    const hours = Math.min(Number(req.query.hours || 24), 720);
    const rows = await query(
      `
      select
        category,
        percent_of_volume,
        volume_usd
      from public.site_market_mix_v
      where hours_window = $1
      order by volume_usd desc
      `,
      [hours]
    );

    res.json({ ok: true, count: rows.length, data: rows });
  } catch (error) {
    console.error('market-mix error', error);
    res.status(500).json({
      ok: false,
      error: String(error?.message || error),
      code: error?.code || null,
    });
  }
});

app.get('/api/system-stats', async (_req, res) => {
  try {
    const rows = await query(
      `
      select *
      from public.site_system_stats_v
      limit 1
      `
    );

    res.json({ ok: true, data: rows[0] || null });
  } catch (error) {
    console.error('system-stats error', error);
    res.status(500).json({
      ok: false,
      error: String(error?.message || error),
      code: error?.code || null,
    });
  }
});

app.listen(port, '0.0.0.0', () => {
  console.log(`copyflow api listening on ${port}`);
});
