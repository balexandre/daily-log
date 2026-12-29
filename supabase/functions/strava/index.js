// The part of the Strava connection that needs the app's secret, so it can't be in the website.
//
// The website calls it for the signed-in person with { action }:
//   start       → where to send them to approve the connection
//   connect     → swaps the code Strava gave them for tokens, and keeps those in strava_accounts
//   activities  → their activities since a day, with only the fields the app uses
//   disconnect  → tells Strava to forget the connection, and deletes it here
//
// Secrets: STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET (scripts/deploy-strava.sh sets them).

const SCOPE = 'activity:read_all';   // also the activities only you can see
const STRAVA = 'https://www.strava.com';
const ORIGINS = ['https://balexandre.github.io', 'http://localhost:8000', 'http://localhost:8010'];

const env = (name) => Deno.env.get(name);

class Problem extends Error {
  constructor(status, message, code = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// The key that may read the tokens. Supabase gives functions the new secret keys as JSON, and the old one by name.
function secretKey() {
  const keys = env('SUPABASE_SECRET_KEYS');
  const key = keys ? Object.values(JSON.parse(keys))[0] : null;
  return key ?? env('SUPABASE_SERVICE_ROLE_KEY');
}

async function supabase(path, { token = null, ...options } = {}) {
  const key = secretKey();
  // New secret keys go only in apikey; the old one is a token itself.
  const bearer = token ?? (key.startsWith('sb_') ? null : key);
  return await fetch(env('SUPABASE_URL') + path, {
    ...options,
    headers: { apikey: key, 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), ...options.headers },
  });
}

async function userOf(request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /i, '');
  const response = token ? await supabase('/auth/v1/user', { token }) : null;
  const user = response?.ok ? await response.json() : null;
  if (!user?.id) throw new Problem(401, 'Sign in to Daily Log first');
  return user.id;
}

// strava_accounts: one row per person ------------------------------------------------

const rowOf = (userId) => `/rest/v1/strava_accounts?user_id=eq.${encodeURIComponent(userId)}`;

async function database(path, options) {
  const response = await supabase(path, options);
  if (!response.ok) {
    console.error('Database', response.status, (await response.json().catch(() => ({}))).code);
    throw new Problem(500, 'The Strava connection could not be read or saved');
  }
  return response;
}

async function readAccount(userId) {
  return (await (await database(`${rowOf(userId)}&select=*`)).json())[0] ?? null;
}

const tokensFrom = (answer) => ({
  access_token: answer.access_token,
  refresh_token: answer.refresh_token,
  expires_at: new Date(answer.expires_at * 1000).toISOString(),
});

// Strava ---------------------------------------------------------------------------

async function askForTokens(fields) {
  return await fetch(`${STRAVA}/api/v3/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: env('STRAVA_CLIENT_ID'), client_secret: env('STRAVA_CLIENT_SECRET'), ...fields }),
  });
}

function refuse(status) {
  if (status === 429) throw new Problem(429, 'Strava is busy. Try again in 15 minutes.');
  console.error('Strava', status);
  throw new Problem(502, 'Strava did not answer as expected. Try again later.');
}

const disconnected = () => new Problem(409, 'Strava is no longer connected. Connect it again in Setup.', 'not_connected');

// A working access token: they last 6 hours, and every refresh replaces the refresh token too.
async function accessToken(userId) {
  const account = await readAccount(userId);
  if (!account) throw disconnected();
  if (Date.parse(account.expires_at) > Date.now() + 5 * 60000) return account.access_token;

  const response = await askForTokens({ grant_type: 'refresh_token', refresh_token: account.refresh_token });
  if (response.ok) {
    const tokens = tokensFrom(await response.json());
    await database(rowOf(userId), { method: 'PATCH', body: JSON.stringify(tokens) });
    return tokens.access_token;
  }
  if (response.status !== 400 && response.status !== 401) refuse(response.status);
  // Another device may be refreshing at the same moment, which makes our refresh token the old one:
  // give it time to save the new tokens before deciding that the connection is gone.
  for (const wait of [0, 300, 700, 1500]) {
    await new Promise((done) => setTimeout(done, wait));
    const now = await readAccount(userId);
    if (!now) throw disconnected();
    if (now.refresh_token !== account.refresh_token) return now.access_token;
  }
  // Only the tokens Strava refused, never newer ones.
  await database(`${rowOf(userId)}&refresh_token=eq.${encodeURIComponent(account.refresh_token)}`, { method: 'DELETE' });
  const saved = await readAccount(userId);
  if (saved) return saved.access_token;
  throw disconnected();
}

const actions = {
  start() {
    return { client_id: env('STRAVA_CLIENT_ID'), scope: SCOPE };
  },

  async connect(userId, { code }) {
    if (typeof code !== 'string' || !/^[\w-]{10,200}$/.test(code)) throw new Problem(400, 'That is not a Strava code');
    const response = await askForTokens({ grant_type: 'authorization_code', code });
    if (response.status === 400 || response.status === 401) throw new Problem(400, 'Strava did not accept the code. It works only once, so connect again.');
    if (!response.ok) refuse(response.status);
    const answer = await response.json();
    if (!answer.scope?.includes(SCOPE)) throw new Problem(400, 'Strava did not share your activities. Connect again and leave every box ticked, also the one for private activities.');
    const account = { user_id: userId, athlete_name: answer.athlete?.firstname ?? null, scope: answer.scope, connected_at: new Date().toISOString(), ...tokensFrom(answer) };
    await database('/rest/v1/strava_accounts?on_conflict=user_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify(account),
    });
    return { athlete_name: account.athlete_name };
  },

  async activities(userId, { since }) {
    if (typeof since !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Problem(400, 'since must be a day');
    // A day earlier, so a time zone never hides the first one. The app picks by local day.
    const after = Math.floor(Date.parse(since) / 1000) - 86400;
    const token = await accessToken(userId);
    const list = [];
    for (let page = 1; page <= 3; page++) {
      const response = await fetch(`${STRAVA}/api/v3/athlete/activities?after=${after}&per_page=100&page=${page}`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 401) {
        // Access was taken away on Strava's side, or the permission to see activities wasn't given.
        await database(rowOf(userId), { method: 'DELETE' });
        throw disconnected();
      }
      if (!response.ok) refuse(response.status);
      const found = await response.json();
      list.push(...found);
      if (found.length < 100) break;
    }
    return {
      activities: list.map((a) => ({
        id: String(a.id),
        name: a.name,
        sport: a.sport_type ?? a.type,
        at: a.start_date,
        day: a.start_date_local.slice(0, 10),
        seconds: a.moving_time,
        meters: a.distance,
        climb: a.total_elevation_gain ?? null,
        watts: a.device_watts ? a.average_watts ?? null : null,   // measured, not estimated by Strava
        heart_rate: a.average_heartrate ?? null,
      })),
    };
  },

  async disconnect(userId) {
    const account = await readAccount(userId);
    if (!account) return {};
    const response = await fetch(`${STRAVA}/oauth/revoke`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${env('STRAVA_CLIENT_ID')}:${env('STRAVA_CLIENT_SECRET')}`)}` },
      body: new URLSearchParams({ token: account.refresh_token }),
    });
    // 400 or 401: Strava already forgot this connection, so only our side is left.
    if (!response.ok && response.status !== 400 && response.status !== 401) refuse(response.status);
    await database(rowOf(userId), { method: 'DELETE' });
    return {};
  },
};

async function handle(request) {
  const origin = request.headers.get('Origin');
  const headers = {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    const userId = await userOf(request);
    const { action, ...input } = await request.json().catch(() => ({}));
    if (!Object.hasOwn(actions, action ?? '')) throw new Problem(400, 'Unknown action');
    return new Response(JSON.stringify(await actions[action](userId, input)), { headers });
  } catch (e) {
    if (!(e instanceof Problem)) console.error(e.message);
    const { status = 500, code = null } = e;
    return new Response(JSON.stringify({ message: e instanceof Problem ? e.message : 'Something went wrong', code }), { status, headers });
  }
}

Deno.serve(handle);
