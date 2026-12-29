// The Edge Function in supabase/functions/strava, with a fake Strava and a fake database around it.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const SOURCE = fs.readFileSync(path.join(__dirname, '../supabase/functions/strava/index.js'), 'utf8');
const soon = (hours) => new Date(Date.now() + hours * 3600000).toISOString();
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

function setup({ rows = [], strava = {}, env = {} } = {}) {
  const world = { rows, calls: [], handler: null };
  const settings = { SUPABASE_URL: 'https://db.test', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}', STRAVA_CLIENT_ID: '123', STRAVA_CLIENT_SECRET: 'the-secret', ...env };
  const Deno = { env: { get: (name) => settings[name] }, serve: (handler) => (world.handler = handler) };
  const fetch = async (address, options = {}) => {
    const url = new URL(address);
    const call = { path: url.pathname, query: url.searchParams, method: options.method ?? 'GET', headers: options.headers ?? {}, body: options.body };
    world.calls.push(call);
    if (url.pathname === '/auth/v1/user') return call.headers.Authorization === 'Bearer ana' ? json({ id: 'user-ana' }) : json({}, 401);
    if (url.pathname === '/rest/v1/strava_accounts') {
      const id = url.searchParams.get('user_id')?.replace('eq.', '');
      const token = url.searchParams.get('refresh_token')?.replace('eq.', '');
      const mine = world.rows.filter((r) => r.user_id === id && (!token || r.refresh_token === token));
      if (call.method === 'GET') return json(mine);
      if (call.method === 'PATCH') mine.forEach((r) => Object.assign(r, JSON.parse(call.body)));
      if (call.method === 'DELETE') world.rows = world.rows.filter((r) => !mine.includes(r));
      if (call.method === 'POST') world.rows.push(JSON.parse(call.body));
      return new Response(null, { status: 204 });
    }
    return strava[url.pathname](call, world);
  };
  new Function('Deno', 'fetch', 'console', SOURCE)(Deno, fetch, { error() {} });
  world.ask = async (body, token = 'ana') => {
    const response = await world.handler(new Request('https://f.test', { method: 'POST', headers: { Authorization: `Bearer ${token}`, Origin: 'https://balexandre.github.io' }, body: JSON.stringify(body) }));
    const text = await response.text();
    expect(text).not.toMatch(/the-secret|sb_secret|access-|refresh-/);   // nothing secret ever leaves
    return { status: response.status, body: JSON.parse(text), headers: response.headers };
  };
  return world;
}

const account = (fields = {}) => ({ user_id: 'user-ana', athlete_name: 'Ana', scope: 'activity:read_all', access_token: 'access-1', refresh_token: 'refresh-1', expires_at: soon(5), ...fields });
const other = { ...account(), user_id: 'user-bob', access_token: 'access-bob', refresh_token: 'refresh-bob' };
const fresh = { access_token: 'access-2', refresh_token: 'refresh-2', expires_at: Math.floor(Date.now() / 1000) + 21600, scope: 'read,activity:read_all', athlete: { firstname: 'Ana' } };
const TOKEN = '/api/v3/oauth/token';
const LIST = '/api/v3/athlete/activities';

test('only for people signed in to Daily Log', async () => {
  const world = setup({ rows: [other] });
  expect((await world.ask({ action: 'activities', since: '2026-01-01' }, 'nobody')).status).toBe(401);
  expect((await world.ask({ action: 'constructor' })).status).toBe(400);
  expect((await world.ask({ action: 'activities', since: '2026-01-01' })).body.code).toBe('not_connected');   // Bob's row is not Ana's
});

test('connecting keeps the tokens on the server', async () => {
  const world = setup({ strava: { [TOKEN]: (call) => (call.body.get('client_secret') === 'the-secret' && call.body.get('grant_type') === 'authorization_code' ? json(fresh) : json({}, 400)) } });
  const answer = await world.ask({ action: 'connect', code: 'a1b2c3d4e5f6a7b8' });
  expect(answer.body).toEqual({ athlete_name: 'Ana' });
  expect(answer.headers.get('Access-Control-Allow-Origin')).toBe('https://balexandre.github.io');
  expect(world.rows[0]).toMatchObject({ user_id: 'user-ana', access_token: 'access-2', refresh_token: 'refresh-2' });
});

test('says so when private activities were not shared, or the code is used up', async () => {
  let world = setup({ strava: { [TOKEN]: () => json({ ...fresh, scope: 'read' }) } });
  expect((await world.ask({ action: 'connect', code: 'a1b2c3d4e5f6a7b8' })).body.message).toMatch(/every box ticked/);
  expect(world.rows).toHaveLength(0);
  world = setup({ strava: { [TOKEN]: () => json({}, 400) } });
  expect((await world.ask({ action: 'connect', code: 'a1b2c3d4e5f6a7b8' })).body.message).toMatch(/only once/);
});

test('activities: only the fields the app uses, and no estimated watts', async () => {
  const ride = { id: 17000000000000001n.toString(), name: 'Evening', sport_type: 'VirtualRide', start_date: '2026-12-29T17:00:00Z', start_date_local: '2026-12-29T18:00:00Z', moving_time: 1210, distance: 9120, total_elevation_gain: 0, average_watts: 152.4, device_watts: true, average_heartrate: 131.2, start_latlng: [55, 12], map: { id: 'x' } };
  const world = setup({ rows: [account(), other], strava: { [LIST]: (call) => (call.headers.Authorization === 'Bearer access-1' ? json([ride, { ...ride, id: 2, device_watts: false }]) : json({}, 401)) } });
  const { activities } = (await world.ask({ action: 'activities', since: '2026-12-28' })).body;
  expect(activities[0]).toEqual({ id: '17000000000000001', name: 'Evening', sport: 'VirtualRide', at: '2026-12-29T17:00:00Z', day: '2026-12-29', seconds: 1210, meters: 9120, climb: 0, watts: 152.4, heart_rate: 131.2 });
  expect(activities[1].watts).toBeNull();
});

test('an old token is refreshed and both new tokens are kept', async () => {
  const world = setup({ rows: [account({ expires_at: soon(-1) }), other], env: { SUPABASE_SECRET_KEYS: undefined, SUPABASE_SERVICE_ROLE_KEY: 'old-key' },
    strava: { [TOKEN]: (call) => (call.body.get('refresh_token') === 'refresh-1' ? json(fresh) : json({}, 400)), [LIST]: (call) => (call.headers.Authorization === 'Bearer access-2' ? json([]) : json({}, 401)) } });
  expect((await world.ask({ action: 'activities', since: '2026-12-28' })).status).toBe(200);
  expect(world.rows[0]).toMatchObject({ access_token: 'access-2', refresh_token: 'refresh-2' });
  expect(world.rows[1].access_token).toBe('access-bob');
});

test('two devices refreshing at once: the slower one uses the new tokens', async () => {
  const world = setup({ rows: [account({ expires_at: soon(-1) })],
    strava: { [TOKEN]: (call, w) => { Object.assign(w.rows[0], { access_token: 'access-9', refresh_token: 'refresh-9' }); return json({}, 400); }, [LIST]: (call) => (call.headers.Authorization === 'Bearer access-9' ? json([]) : json({}, 401)) } });
  expect((await world.ask({ action: 'activities', since: '2026-12-28' })).status).toBe(200);
});

test('access taken away on Strava, a busy Strava, and disconnecting', async () => {
  let world = setup({ rows: [account(), other], strava: { [LIST]: () => json({}, 401) } });
  expect((await world.ask({ action: 'activities', since: '2026-12-28' })).body.code).toBe('not_connected');
  expect(world.rows).toEqual([other]);
  world = setup({ rows: [account()], strava: { [LIST]: () => json({}, 429) } });
  expect((await world.ask({ action: 'activities', since: '2026-12-28' })).status).toBe(429);
  expect(world.rows).toHaveLength(1);
  world = setup({ rows: [account(), other], strava: { '/oauth/revoke': (call) => (call.headers.Authorization === `Basic ${btoa('123:the-secret')}` && call.body.get('token') === 'refresh-1' ? new Response() : json({}, 401)) } });
  expect((await world.ask({ action: 'disconnect' })).status).toBe(200);
  expect(world.rows).toEqual([other]);
});

test('two devices refreshing at the very same moment stay connected', async () => {
  let used = false;
  const world = setup({ rows: [account({ expires_at: soon(-1) })], strava: {
    [TOKEN]: async () => {
      if (used) return json({}, 400);
      used = true;
      await new Promise((done) => setTimeout(done, 80));   // the first one is still busy when the second is refused
      return json(fresh);
    },
    [LIST]: (call) => (call.headers.Authorization === 'Bearer access-2' ? json([]) : json({}, 401)) } });
  const ask = () => world.ask({ action: 'activities', since: '2026-12-28' });
  expect((await Promise.all([ask(), ask()])).map((a) => a.status)).toEqual([200, 200]);
  expect(world.rows[0]).toMatchObject({ refresh_token: 'refresh-2' });
});

test('a refresh token Strava keeps refusing ends the connection', async () => {
  const world = setup({ rows: [account({ expires_at: soon(-1) }), other], strava: { [TOKEN]: () => json({}, 400) } });
  expect((await world.ask({ action: 'activities', since: '2026-12-28' })).body.code).toBe('not_connected');
  expect(world.rows).toEqual([other]);
});

test('disconnecting works when Strava already forgot us, but not when Strava is down', async () => {
  for (const [status, left] of [[400, 0], [401, 0], [503, 1]]) {
    const world = setup({ rows: [account()], strava: { '/oauth/revoke': () => json({}, status) } });
    expect((await world.ask({ action: 'disconnect' })).status).toBe(left ? 502 : 200);
    expect(world.rows).toHaveLength(left);
  }
});
