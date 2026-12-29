// The optional Training part: days a week, logging, and filling in sessions from Strava.

const { test, expect, openApp, db, entries } = require('./app');

const NOW = '2026-12-30T17:00:00Z';   // Wednesday of week 1
const training = (fields = {}) => ({ user_id: 'user-1', enabled: true, start_day: '2026-12-28', weeks: 12, paused_weeks: [], midweek: 'lift', created_at: '2026-12-28T08:00:00Z', days_history: [], strava_ignored: [], ...fields });
const ANA = { user_id: 'user-1', athlete_name: 'Ana', scope: 'activity:read_all', connected_at: '2026-01-01' };
const seed = ({ plan = {}, ...rest } = {}) => ({ session: { user: { id: 'user-1', email: 'me@example.com' } }, training: [training(plan)], ...rest });
const activity = (id, sport, day, minutes, more = {}) => ({ id, name: `${sport} ${id}`, sport, at: `${day}T16:00:00Z`, day, seconds: minutes * 60, meters: 9000, climb: 40, watts: null, heart_rate: 131.4, ...more });

const sheet = (page) => page.getByRole('dialog');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const toast = (page) => page.getByRole('status');
const row = (page, text) => page.locator('main button:visible', { hasText: text }).first();
const tab = (page, name) => page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name, exact: true });

test('off by default, also when the database has no training tables', async ({ page }) => {
  await openApp(page, { now: NOW, seed: { session: seed().session, missing: ['training', 'training_checkins', 'strava_accounts'] } });
  await expect(tab(page, 'Training')).toHaveCount(0);
  await expect(toast(page)).toBeHidden();
});

test('days a week: 2 to 5, from this week on', async ({ page }) => {
  await openApp(page, { now: '2027-01-06T17:00:00Z', hash: 'setup', seed: seed({ missing: ['strava_accounts'] }) });
  await expect(page.getByText('How many days a week do you want to have sessions?')).toBeVisible();
  await expect(page.getByText('Powered by Strava')).toHaveCount(0);   // migration 003 not run
  await expect(button(page, '3 days')).toHaveAttribute('aria-pressed', 'true');
  for (const [n, text] of [[2, 'Tue ride · Sat HIIT'], [4, 'Tue ride · Wed weights · Fri ride · Sat HIIT'], [5, 'Tue ride · Wed weights · Fri weights · Sat HIIT · Sun ride']]) {
    await button(page, `${n} days`).click();
    await expect(page.getByText(text, { exact: true })).toBeVisible();
    await expect(button(page, `${n} days`)).toHaveAttribute('aria-pressed', 'true');
  }
  expect((await db(page)).training[0].days_history).toEqual([{ from: '2026-12-28', days: 3 }, { from: '2027-01-04', days: 5 }]);
  await tab(page, 'Training').click();
  await expect(page.getByText('0 / 5', { exact: true })).toBeVisible();
  await button(page, 'Previous week').click();
  await expect(page.getByText('0 / 3', { exact: true })).toBeVisible();
});

test('every number of days gives that many sessions, every week', async ({ page }) => {
  await openApp(page, { now: NOW, seed: seed() });
  const wrong = await page.evaluate(() => [2, 3, 4, 5].flatMap((days) => ['lift', 'ride'].flatMap((midweek) => Training.weeks('2026-12-28', ['2027-01-11']).filter((w) => w.type !== 'pause').filter((week) => {
    const sessions = Training.sessions(week, { days, midweek });
    const core = sessions.filter((s) => s.core);
    return core.length !== days || core.some((s) => s.kind === 'free' || !s.minutes) || core.filter((s) => s.kind === 'hiit').length !== 1 || sessions.filter((s) => s.kind === 'walk').length !== 2;
  }).map((w) => [days, midweek, w.n]))));
  expect(wrong).toEqual([]);
});

test('a session logged by hand, then one day fewer: it stays visible', async ({ page }) => {
  await openApp(page, { now: '2027-01-01T17:00:00Z', hash: 'training', seed: seed({ plan: { days_history: [{ from: '2026-12-28', days: 4 }] } }) });
  await row(page, 'Fri').click();
  await button(sheet(page), 'Full').click();
  await button(sheet(page), 'Done, save it').click();
  await expect(page.getByText('1 / 4', { exact: true })).toBeVisible();
  await tab(page, 'Setup').click();
  await button(page, '3 days').click();
  await tab(page, 'Training').click();
  await expect(page.getByText('0 / 3', { exact: true })).toBeVisible();
  await expect(row(page, 'Fri')).toContainText('Steady ride');
});

test('Strava fills in sessions, keeps your effort, and never comes back after a delete', async ({ page }) => {
  const byHand = { id: 'mine', user_id: 'user-1', kind: 'exercise', at: '2026-12-28T17:00:00Z', day: '2026-12-28', symptom_id: null, severity: null, details: { type: 'walk', slot: 'mon', session: 'walk', name: '5 km walk', size: 'full', minutes: 60, km: 5, effort: 4, note: 'windy', planned: { minutes: 60, effort: 3 } } };
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ strava_accounts: [ANA], entries: [byHand], activities: [
    activity('1', 'Walk', '2026-12-28', 57), activity('2', 'VirtualRide', '2026-12-29', 22, { watts: 151.6 }), activity('3', 'WeightTraining', '2026-12-30', 18, { meters: 0 }),
    activity('4', 'Swim', '2026-12-30', 30), activity('5', 'Walk', '2026-12-30', 4)] }) });
  await expect(toast(page)).toContainText('3 sessions filled in from Strava');
  await expect(page.getByText('2 / 3', { exact: true })).toBeVisible();
  await expect(row(page, 'Tue')).toContainText('22 min · 9 km · 152 W · tap to add your effort');
  await expect(page.getByText('Also on Strava this week')).toBeVisible();
  const log = await entries(page);
  expect(log).toHaveLength(3);
  expect(log.find((e) => e.id === 'mine').details).toMatchObject({ minutes: 57, km: 9, effort: 4, note: 'windy', strava: { id: '1', heart_rate: 131, climb: 40 } });

  await row(page, 'Tue').click();
  await expect(sheet(page).getByRole('link', { name: 'View on Strava' })).toHaveAttribute('href', 'https://www.strava.com/activities/2');
  await button(sheet(page), 'Effort 5, Steady').click();
  await button(sheet(page), 'Save changes').click();
  await expect(row(page, 'Tue')).toContainText('152 W · effort 5');
  expect((await entries(page)).find((e) => e.details.strava?.id === '2').details).toMatchObject({ effort: 5, watts: 152, slot: 'tue' });

  page.on('dialog', (d) => d.accept());
  await row(page, 'Tue').click();
  await button(sheet(page), 'Delete').click();
  await expect(page.getByText('1 / 3', { exact: true })).toBeVisible();
  await tab(page, 'Setup').click();
  await button(page, 'Check Strava now').click();
  await expect(toast(page)).toContainText('Nothing new on Strava');
  await expect(page.getByText(/Checked at .*: nothing new/)).toBeVisible();
  expect(await entries(page)).toHaveLength(2);
});

test('matching: HIIT day, a moved ride, and never two for one session', async ({ page }) => {
  await openApp(page, { now: NOW, seed: seed() });
  const pairs = await page.evaluate((list) => {
    const [week] = Training.weeks('2026-12-28');
    return Strava.match(list, Training.sessions(week), () => null, '2027-01-03').map((p) => [p.activity.id, p.session.slot]);
  }, [activity('sat', 'Ride', '2027-01-02', 27), activity('thu', 'Ride', '2026-12-31', 25), activity('thu2', 'Ride', '2026-12-31', 20), activity('run', 'Run', '2026-12-31', 30)]);
  expect(Object.fromEntries(pairs)).toEqual({ sat: 'sat', thu: 'tue', run: 'thu' });
});

test('connecting: from this browser, and by pasting the code', async ({ page }) => {
  await openApp(page, { now: NOW, hash: 'setup', seed: seed() });
  let asked;
  await page.route('https://www.strava.com/**', (route) => { asked = new URL(route.request().url()); return route.fulfill({ body: 'Strava', contentType: 'text/html' }); });
  await page.getByRole('button', { name: 'Connect with Strava' }).click();
  await page.waitForURL('https://www.strava.com/**');
  expect(Object.fromEntries(asked.searchParams)).toMatchObject({ client_id: '123', scope: 'activity:read_all', response_type: 'code', approval_prompt: 'force', redirect_uri: 'http://daily-log.test/' });

  await page.goto(`http://daily-log.test/?state=${asked.searchParams.get('state')}&code=abcdef1234567890&scope=read,activity:read_all`);
  await expect(page.getByText('Connected as Ana', { exact: false })).toBeVisible();
  expect(page.url()).toBe('http://daily-log.test/#setup');
  expect((await db(page)).calls.find((c) => c.action === 'connect').code).toBe('abcdef1234567890');

  page.on('dialog', (d) => d.accept());
  await button(page, 'Disconnect').click();
  await page.getByText('I got a code to paste').click();
  await page.getByLabel('Code from Strava').fill(' 9876543210abcdef ');
  await button(page, 'Connect').click();
  await expect(page.getByText('Connected as Ana', { exact: false })).toBeVisible();
});

test('a plan that starts later: Strava is not asked yet', async ({ page }) => {
  await openApp(page, { now: NOW, hash: 'setup', seed: seed({ plan: { start_day: '2027-01-04' }, strava_accounts: [ANA], stravaError: { status: 502, body: { message: 'Strava did not answer as expected. Try again later.' } } }) });
  await expect(page.getByText('so there\'s nothing to fill in yet')).toBeVisible();
  await button(page, 'Check Strava now').click();
  await expect(toast(page)).toContainText('Sessions fill in once your plan starts');
  expect((await db(page)).calls ?? []).toEqual([]);
});

test('a code this browser did not ask for is shown, never used', async ({ page }) => {
  await openApp(page, { now: NOW, seed: seed() });
  await page.goto('http://daily-log.test/?state=someone-elses&code=abcdef1234567890');
  await expect(page.getByRole('heading', { name: 'Almost connected' })).toBeVisible();
  await expect(page.getByText('abcdef1234567890')).toBeVisible();
  expect((await db(page)).calls ?? []).toEqual([]);
});

test('the function is missing, or Strava dropped the connection', async ({ page }) => {
  await openApp(page, { now: NOW, hash: 'setup', seed: seed({ stravaError: { status: 404, body: { code: 'NOT_FOUND', message: 'Requested function was not found' } } }) });
  await page.getByRole('button', { name: 'Connect with Strava' }).click();
  await expect(toast(page)).toContainText('isn’t on Supabase yet');
  await page.evaluate((ana) => {
    const state = JSON.parse(localStorage.getItem('fake-db'));
    Object.assign(state, { strava_accounts: [ana], stravaError: { status: 409, body: { code: 'not_connected', message: 'Strava is no longer connected. Connect it again in Setup.' } } });
    localStorage.setItem('fake-db', JSON.stringify(state));
  }, ANA);
  await page.reload();
  await expect(toast(page)).toContainText('no longer connected');
  await expect(page.getByRole('button', { name: 'Connect with Strava' })).toBeVisible();
});

// Strava together with what you log yourself --------------------------------------

const change = (page, fields) => page.evaluate((f) => {
  const state = JSON.parse(localStorage.getItem('fake-db'));
  localStorage.setItem('fake-db', JSON.stringify({ ...state, ...f }));
}, fields);
// Coming back to the app after more than 15 minutes.
const comeBack = async (page) => {
  await page.evaluate(() => { localStorage.removeItem('strava-checked'); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
};
const byHand = (day, more = {}) => ({ id: 'mine', user_id: 'user-1', kind: 'exercise', at: `${day}T15:00:00Z`, day, symptom_id: null, severity: null,
  details: { type: 'workout', slot: 'tue', session: 'ride', name: 'Steady ride', size: 'full', minutes: 20, effort: 5, note: null, planned: { minutes: 20, effort: 5 }, ...more } });
const logged = async (page) => (await entries(page)).map((e) => `${e.details.slot} ${e.details.strava?.id ?? 'by hand'}`).sort();
const four = { days_history: [{ from: '2026-12-28', days: 4 }] };

test('a card open while Strava has news: one entry, with your effort and the measured time', async ({ page }) => {
  await openApp(page, { now: '2026-12-29T18:00:00Z', hash: 'training', seed: seed({ strava_accounts: [ANA] }) });
  await row(page, 'Tue').click();
  await change(page, { activities: [activity('1', 'Ride', '2026-12-29', 22)] });
  await comeBack(page);
  expect(await entries(page)).toEqual([]);
  await button(sheet(page), 'Effort 6, Working').or(sheet(page).getByRole('button', { name: /^Effort 6/ })).first().click();
  await button(sheet(page), 'Done, save it').click();
  await expect.poll(() => logged(page)).toEqual(['tue 1']);
  expect((await entries(page))[0].details).toMatchObject({ effort: 6, minutes: 22, km: 9 });
});

test('a card opened while the check is still running is left alone', async ({ page }) => {
  await openApp(page, { now: '2026-12-29T18:00:00Z', hash: 'training', seed: seed({ strava_accounts: [ANA] }) });
  await change(page, { activities: [activity('1', 'Ride', '2026-12-29', 22)] });
  await page.evaluate(() => {
    const real = Store.stravaCall.bind(Store);
    Store.stravaCall = async (...a) => { await new Promise((r) => setTimeout(r, 500)); return real(...a); };
    localStorage.removeItem('strava-checked');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await row(page, 'Tue').click();
  await page.waitForTimeout(800);
  expect(await entries(page)).toEqual([]);
  await button(sheet(page), 'Done, save it').click();
  await expect.poll(() => logged(page)).toEqual(['tue 1']);
});

test('logged on another device: neither Strava nor a second save adds it again', async ({ page }) => {
  await openApp(page, { now: '2026-12-29T18:00:00Z', hash: 'training', seed: seed({ strava_accounts: [ANA] }) });
  await change(page, { entries: [byHand('2026-12-29', { note: 'from the phone' })], activities: [activity('1', 'Ride', '2026-12-29', 22)] });
  await comeBack(page);
  expect(await logged(page)).toEqual(['tue 1']);
  expect((await entries(page))[0].details).toMatchObject({ note: 'from the phone', effort: 5, minutes: 22 });

  await change(page, { entries: [], activities: [] });
  await page.reload();
  await row(page, 'Tue').click();
  await change(page, { entries: [byHand('2026-12-29', { strava: { id: '1', minutes: 22 }, minutes: 22, effort: null, note: 'from the phone' })] });
  await button(sheet(page), 'Done, save it').click();
  await expect(sheet(page)).toBeHidden();
  expect(await logged(page)).toEqual(['tue 1']);
  expect((await entries(page))[0].details).toMatchObject({ minutes: 22, note: 'from the phone' });
});

test('a moved ride you logged by hand counts once', async ({ page }) => {
  await openApp(page, { now: '2027-01-02T19:00:00Z', hash: 'training', seed: seed({ plan: four, strava_accounts: [ANA], entries: [byHand('2026-12-31')], activities: [activity('1', 'Ride', '2026-12-31', 22)] }) });
  await expect.poll(() => logged(page)).toEqual(['tue 1']);
  await expect(page.getByText('1 / 4', { exact: true })).toBeVisible();
});

test('a short commute gives way to the real ride, unless you already rated it', async ({ page }) => {
  const commute = activity('commute', 'Ride', '2026-12-29', 10, { watts: 90 });
  const real = activity('real', 'Ride', '2026-12-29', 45, { meters: 21000 });
  await openApp(page, { now: '2026-12-29T19:00:00Z', hash: 'training', seed: seed({ strava_accounts: [ANA], activities: [commute] }) });
  await expect.poll(() => logged(page)).toEqual(['tue commute']);
  await change(page, { activities: [commute, real] });
  await comeBack(page);
  await comeBack(page);   // and it doesn't flip back
  expect(await logged(page)).toEqual(['tue real']);
  const { details } = (await entries(page))[0];
  expect(details).toMatchObject({ minutes: 45, km: 21, size: 'full' });
  expect(details.watts).toBeUndefined();

  const keeps = await page.evaluate(([a, e]) => [Strava.replaces(a, e), Strava.replaces(a, { ...e, details: { ...e.details, effort: 4 } }), Strava.replaces(a, { ...e, details: { ...e.details, strava: { minutes: 27 } } })],
    [real, byHand('2026-12-29', { effort: null, strava: { minutes: 10 } })]);
  expect(keeps).toEqual([true, false, false]);
});

test('an extra ride does not take a session you still have to do', async ({ page }) => {
  const plan = { ...four };
  const rides = [activity('tue', 'Ride', '2026-12-29', 22), activity('extra', 'Ride', '2026-12-30', 15)];
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ plan, strava_accounts: [ANA], activities: rides }) });
  await expect.poll(() => logged(page)).toEqual(['tue tue']);
  await page.clock.setFixedTime(new Date('2027-01-01T18:00:00Z'));
  await change(page, { activities: [...rides, activity('fri', 'Ride', '2027-01-01', 25)] });
  await page.reload();
  await comeBack(page);
  await expect.poll(() => logged(page)).toEqual(['fri fri', 'tue tue']);
});

test('nothing from before the start day counts', async ({ page }) => {
  await openApp(page, { now: '2027-01-02T19:00:00Z', hash: 'training', seed: seed({ plan: { ...four, start_day: '2026-12-31' }, strava_accounts: [ANA], activities: [activity('early', 'Ride', '2026-12-29', 22)] }) });
  await expect.poll(async () => (await db(page)).calls?.length).toBe(1);
  await page.waitForTimeout(300);
  expect(await entries(page)).toEqual([]);
});

test('Strava busy: asked once, no red message, and Setup says why', async ({ page }) => {
  await openApp(page, { now: NOW, hash: 'setup', seed: seed({ strava_accounts: [ANA], stravaError: { status: 429, body: { message: 'Strava is busy. Try again in 15 minutes.' } } }) });
  for (let i = 0; i < 3; i++) await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('the last check failed: Strava is busy', { exact: false })).toBeVisible();
  await expect(toast(page)).toBeHidden();
  expect((await db(page)).calls).toHaveLength(1);
  await button(page, 'Check Strava now').click();
  await expect(toast(page)).toContainText('Strava is busy');
});

test('changing the days keeps earlier weeks, also after moving the start', async ({ page }) => {
  await openApp(page, { now: '2027-01-06T17:00:00Z', hash: 'setup', seed: seed({ plan: { days_history: [{ from: '2027-01-04', days: 5 }] } }) });
  await button(page, '4 days').click();
  await expect(button(page, '4 days')).toHaveAttribute('aria-pressed', 'true');
  expect((await db(page)).training[0].days_history).toEqual([{ from: '2026-12-28', days: 5 }, { from: '2027-01-04', days: 4 }]);
});

test('the kilometres of a Strava ride can be cleared and typed again', async ({ page }) => {
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ strava_accounts: [ANA], activities: [activity('1', 'Ride', '2026-12-29', 22)] }) });
  await expect(row(page, 'Tue')).toContainText('9 km');
  await row(page, 'Tue').click();
  const km = sheet(page).getByRole('spinbutton', { name: 'Kilometres' });
  await km.fill('');
  await km.fill('9.4');
  await button(sheet(page), 'Save changes').click();
  await expect(row(page, 'Tue')).toContainText('9.4 km');
});
