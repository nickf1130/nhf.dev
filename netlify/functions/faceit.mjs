// Runs on Netlify's servers, not in the browser, so the API key stays secret.
// The key comes from the FACEIT_API_KEY environment variable set in the Netlify dashboard.
// cs2.html fetches /api/faceit and gets back only the numbers below.

const API = 'https://open.faceit.com/data/v4';
const NICKNAME = 'hoax';
const REGION = 'NA';

async function get(path) {
  const key = (process.env.FACEIT_API_KEY ?? '').trim(); // trim: a pasted key often carries a space or newline
  if (!key) throw new Error('FACEIT_API_KEY is not set for this deploy');
  const res = await fetch(API + path, { headers: { Authorization: 'Bearer ' + key } });
  // FACEIT's error body says what was wrong; it never contains the key.
  if (!res.ok) throw new Error(path + ' returned ' + res.status + ': ' + (await res.text()).slice(0, 300));
  return res.json();
}

export default async () => {
  try {
    const player = await get('/players?nickname=' + encodeURIComponent(NICKNAME) + '&game=cs2');
    const id = player.player_id;

    const rankings = '/rankings/games/cs2/regions/' + REGION;
    const [stats, games, ranking, first, thousandth] = await Promise.all([
      get('/players/' + id + '/stats/cs2'),
      get('/players/' + id + '/games/cs2/stats?limit=20'),
      get(rankings + '/players/' + id + '?limit=1').catch(() => null),
      get(rankings + '?offset=0&limit=1').catch(() => null),
      get(rankings + '?offset=999&limit=1').catch(() => null),
    ]);

    // Per-match stats for the last 20 matches, newest first. Lifetime stats don't have ADR or K/R.
    const recent = games.items.map((g) => g.stats);
    const sum = (key) => recent.reduce((total, s) => total + Number(s[key]), 0);
    const avg = (key) => sum(key) / recent.length;
    const results = recent.map((s) => s['Result'] === '1');

    const data = {
      nickname: player.nickname,
      avatar: player.avatar?.startsWith('https://') ? player.avatar : '',
      topElo: first?.items?.[0]?.faceit_elo ?? null,
      cutoffElo: thousandth?.items?.[0]?.faceit_elo ?? null,
      level: player.games.cs2.skill_level,
      elo: player.games.cs2.faceit_elo,
      position: ranking?.position ?? null,
      matches: Number(stats.lifetime['Matches']),
      kda: [avg('Kills'), avg('Deaths'), avg('Assists')],
      kd: sum('Kills') / sum('Deaths'),
      kr: avg('K/R Ratio'),
      adr: avg('ADR'),
      hs: avg('Headshots %'),
      winrate: (results.filter(Boolean).length / results.length) * 100,
      recent: results.slice(0, 5),
    };

    // Browsers keep it 1 minute; Netlify's CDN keeps it 5, so FACEIT sees at most ~1 request per 5 minutes.
    return Response.json(data, {
      headers: {
        'Cache-Control': 'public, max-age=60',
        'Netlify-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (err) {
    console.error(err);
    return Response.json({ error: 'faceit unavailable' }, { status: 502 });
  }
};

export const config = { path: '/api/faceit' };
