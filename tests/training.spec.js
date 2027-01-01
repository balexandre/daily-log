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
const plan = async (page) => (await db(page)).training[0];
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
  for (const [n, text] of [[2, 'Tue ride · Sat HIIT'], [4, 'Tue ride · Wed strength · Fri ride · Sat HIIT'], [5, 'Tue ride · Wed strength · Fri strength · Sat HIIT · Sun ride']]) {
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
    activity('4', 'Swim', '2026-12-30', 5)] }) });
  await expect(toast(page)).toContainText('3 activities filled in from Strava');
  await expect(page.getByText('2 / 3', { exact: true })).toBeVisible();
  await expect(row(page, 'Tue')).toContainText(/22 min · 9 km · 152 W\s+Tap to add your effort/);
  await expect(page.getByText('Extra this week')).toBeVisible();
  const log = await entries(page);
  expect(log).toHaveLength(3);
  expect(log.find((e) => e.id === 'mine').details).toMatchObject({ minutes: 57, km: 9, effort: 4, note: 'windy', strava: { id: '1', heart_rate: 131, climb: 40 } });

  await row(page, 'Tue').click();
  await expect(sheet(page).getByRole('link', { name: 'View on Strava' })).toHaveAttribute('href', 'https://www.strava.com/activities/2');
  await button(sheet(page), 'Effort 5, Steady').click();
  await button(sheet(page), 'Save changes').click();
  await expect(row(page, 'Tue')).toContainText(/152 W\s+Effort 5/);
  expect((await entries(page)).find((e) => e.details.strava?.id === '2').details).toMatchObject({ effort: 5, watts: 152, slot: 'tue' });

  page.on('dialog', (d) => d.accept());
  await row(page, 'Tue').click();
  await button(sheet(page), 'Delete').click();
  await expect(page.getByText('1 / 3', { exact: true })).toBeVisible();
  await tab(page, 'Setup').click();
  await button(page, 'Check Strava now').click();
  await expect(toast(page)).toContainText('Nothing new on Strava');
  await expect(page.getByText(/Last check: nothing new/)).toBeVisible();
  expect(await entries(page)).toHaveLength(2);
});

test('any kind of activity counts, the planned kind first', async ({ page }) => {
  await openApp(page, { now: NOW, seed: seed() });
  const sort = (list, today = '2027-01-03') => page.evaluate(([list, today]) => {
    const [week] = Training.weeks('2026-12-28');
    const { fill, ask } = Strava.sort(list, Training.sessions(week), () => null, { today });
    return { fill: Object.fromEntries(fill.map((p) => [p.activity.id, p.session.slot])), ask };
  }, [list, today]);
  // A ride on HIIT day is the HIIT, a run instead of a walk counts, and a ride on a walk day makes up for the missed one.
  expect((await sort([activity('sat', 'Ride', '2027-01-02', 27), activity('run', 'Run', '2026-12-28', 30), activity('thu', 'Ride', '2026-12-31', 25)])).fill).toEqual({ run: 'mon', thu: 'tue', sat: 'sat' });
  // Something else on the day itself, and on a free day for one that was missed.
  expect((await sort([activity('swim', 'Swim', '2026-12-29', 30), activity('yoga', 'Yoga', '2027-01-01', 30)])).fill).toEqual({ swim: 'tue', yoga: 'wed' });
  // Two on one day: a question. The planned kind is suggested first, also when it was shorter, and the other for a missed one.
  expect(await sort([activity('walk', 'Walk', '2026-12-29', 60), activity('ride', 'Ride', '2026-12-29', 20)])).toEqual({ fill: {}, ask: [{ day: '2026-12-29', picks: { ride: 'tue', walk: 'mon' } }] });
  expect(await page.evaluate(() => [Strava.sportName('VirtualRide'), Strava.sportName(undefined)])).toEqual(['Virtual ride', 'Activity']);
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
  await page.evaluate(() => { Alpine.$data(document.querySelector('[x-data]')).stravaCheckedAt = 0; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
};
const byHand = (day, more = {}) => ({ id: 'mine', user_id: 'user-1', kind: 'exercise', at: `${day}T15:00:00Z`, day, symptom_id: null, severity: null,
  details: { type: 'workout', slot: 'tue', session: 'ride', name: 'Steady ride', size: 'full', minutes: 20, effort: 5, note: null, planned: { minutes: 20, effort: 5 }, ...more } });
const logged = async (page) => (await entries(page)).map((e) => `${e.details.slot ?? 'extra'} ${e.details.strava?.id ?? 'by hand'}`).sort();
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
    Alpine.$data(document.querySelector('[x-data]')).stravaCheckedAt = 0;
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

const pick = (page, name) => sheet(page).locator('label', { hasText: name }).locator('select');

test('two activities on a day: you choose, and it does not ask again', async ({ page }) => {
  const commute = activity('commute', 'Ride', '2026-12-29', 10, { watts: 90, meters: 3000 });
  const real = activity('real', 'Ride', '2026-12-29', 45, { meters: 21000 });
  await openApp(page, { now: '2026-12-29T19:00:00Z', hash: 'training', seed: seed({ strava_accounts: [ANA], activities: [commute] }) });
  await expect.poll(() => logged(page)).toEqual(['tue commute']);
  await change(page, { activities: [commute, real] });
  await comeBack(page);
  await expect(page.getByText('2 activities on Tuesday').locator('visible=true')).toBeVisible();
  await page.locator('main button:visible', { hasText: 'Choose' }).click();
  await expect(pick(page, 'Ride real')).toHaveValue('tue');   // the longest is suggested
  await expect(pick(page, 'Ride commute')).toHaveValue('');
  await button(sheet(page), 'Save').click();
  await expect(sheet(page)).toBeHidden();
  expect(await logged(page)).toEqual(['extra commute', 'tue real']);
  expect((await entries(page)).find((e) => e.details.slot).details).toMatchObject({ minutes: 45, km: 21, size: 'full' });
  expect((await entries(page)).find((e) => e.details.slot).details.watts).toBeUndefined();

  await page.reload();
  await expect(page.getByText('Ride commute')).toBeVisible();
  await expect(page.getByText('2 activities on Tuesday')).toHaveCount(0);

  // Changed your mind: both together.
  await button(page, 'Make it a session').click();
  await expect(pick(page, 'Ride real')).toHaveValue('tue');
  await pick(page, 'Ride commute').selectOption('tue');
  await button(sheet(page), 'Save').click();
  await expect(sheet(page)).toBeHidden();
  await expect(row(page, 'Tue')).toContainText('55 min · 24 km · 90 W');
  expect((await entries(page)).find((e) => e.details.slot).details.strava).toMatchObject({ id: 'real', also: ['commute'], name: 'Ride real + 1 more' });
  await comeBack(page);
  expect(await logged(page)).toEqual(['tue real']);
  await expect(page.getByText('Ride commute')).toHaveCount(0);

  // Deleting it forgets both.
  page.on('dialog', (d) => d.accept());
  await row(page, 'Tue').click();
  await button(sheet(page), 'Delete').click();
  await comeBack(page);
  expect(await logged(page)).toEqual([]);
});

test('two activities, two sessions, and swapping them keeps what you typed', async ({ page }) => {
  await openApp(page, { now: NOW, seed: seed({ strava_accounts: [ANA], activities: [activity('ride', 'Ride', '2026-12-30', 30), activity('gym', 'WeightTraining', '2026-12-30', 20, { meters: 0 })] }) });
  await page.locator('main button:visible', { hasText: 'Choose' }).click();   // from Today
  await expect(pick(page, 'Ride ride')).toHaveValue('tue');
  await expect(pick(page, 'WeightTraining gym')).toHaveValue('wed');
  await button(sheet(page), 'Save').click();
  await expect(sheet(page)).toBeHidden();
  expect(await logged(page)).toEqual(['tue ride', 'wed gym']);

  await tab(page, 'Training').click();
  await row(page, 'Wed').click();
  await sheet(page).getByRole('button', { name: /^Effort 6/ }).click();
  await button(sheet(page), 'Save changes').click();
  await expect(sheet(page)).toBeHidden();
  await page.waitForTimeout(400);   // Alpine throws when a fade is interrupted
  await page.evaluate(() => Alpine.$data(document.querySelector('[x-data]')).openStravaDay('2026-12-30'));
  await pick(page, 'Ride ride').selectOption('wed');
  await pick(page, 'WeightTraining gym').selectOption('tue');
  await button(sheet(page), 'Save').click();
  await expect(sheet(page)).toBeHidden();
  expect(await logged(page)).toEqual(['tue gym', 'wed ride']);
  expect((await entries(page)).find((e) => e.details.slot === 'wed').details).toMatchObject({ effort: 6, minutes: 30, km: 9 });
});

test('after you rated the day, a later walk is extra and nobody asks', async ({ page }) => {
  await openApp(page, { now: '2026-12-29T19:00:00Z', hash: 'training', seed: seed({ strava_accounts: [ANA], entries: [byHand('2026-12-29', { strava: { id: '1', sport: 'Ride' } })],
    activities: [activity('1', 'Ride', '2026-12-29', 22), activity('dog', 'Walk', '2026-12-29', 40)] }) });
  await expect(page.getByText('Extra this week')).toBeVisible();
  await expect(page.getByText('activities on Tuesday')).toHaveCount(0);
  expect(await logged(page)).toEqual(['extra dog', 'tue 1']);
});

test('something else instead: from Strava and by hand', async ({ page }) => {
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ strava_accounts: [ANA], activities: [activity('1', 'Run', '2026-12-29', 30)] }) });
  await expect(row(page, 'Tue')).toContainText(/Run\s+30 min · 9 km/);
  await row(page, 'Wed').click();
  await button(sheet(page), 'Swim').click();
  await expect(sheet(page)).toContainText('Suggested: Strength');
  await button(sheet(page), 'Done, save it').click();
  await expect(row(page, 'Wed')).toContainText(/Easy swim[\s\S]*instead of Strength/);
  await expect(page.getByText('2 / 3', { exact: true })).toBeVisible();
  await row(page, 'Wed').click();
  await expect(button(sheet(page), 'Swim')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { location.hash = 'today'; });
  await expect(page.getByText('Easy swim instead of Strength', { exact: false })).toBeVisible();
});

test('an extra ride does not take a session you still have to do', async ({ page }) => {
  const plan = { ...four };
  const rides = [activity('tue', 'Ride', '2026-12-29', 22), activity('extra', 'Ride', '2026-12-30', 15)];
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ plan, strava_accounts: [ANA], activities: rides }) });
  await expect.poll(() => logged(page)).toEqual(['tue tue', 'wed extra']);
  await page.clock.setFixedTime(new Date('2027-01-01T18:00:00Z'));
  await change(page, { activities: [...rides, activity('fri', 'Ride', '2027-01-01', 25)] });
  await page.reload();
  await comeBack(page);
  await expect.poll(() => logged(page)).toEqual(['fri fri', 'tue tue', 'wed extra']);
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

// Good weeks and extras ------------------------------------------------------------

test('adding an extra activity from the Training screen', async ({ page }) => {
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ missing: ['strava_accounts'] }) });
  await expect(page.getByText('Make it a good week', { exact: true })).toBeVisible();
  await button(page, '+ Add activity').click();
  await button(sheet(page), 'Swim').click();
  await sheet(page).getByLabel('Minutes').fill('30');
  await button(sheet(page), 'Add it').click();
  await expect(toast(page)).toContainText('Swim added');
  await expect(page.getByText('One more activity makes this a good week', { exact: false })).toBeVisible();
  expect((await entries(page))[0]).toMatchObject({ kind: 'exercise', day: '2026-12-30', details: { extra: true, name: 'Swim', minutes: 30 } });
  expect((await entries(page))[0].details.km).toBeUndefined();

  await row(page, 'Tue').click();
  await button(sheet(page), 'Done, save it').click();
  await expect(toast(page)).toContainText('That makes it a good week!');
  await expect(page.getByText('A good week', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Good week' })).toHaveCount(1);

  page.on('dialog', (d) => d.accept());
  await page.locator('main button:visible', { hasText: 'Swim' }).click();
  await expect(button(sheet(page), 'Swim')).toHaveAttribute('aria-pressed', 'true');
  await button(sheet(page), 'Delete').click();
  await expect(page.getByText('One more activity makes this a good week', { exact: false })).toBeVisible();
});

test('the row of good weeks: a pause keeps it, a missed week starts a new one', async ({ page }) => {
  await openApp(page, { now: NOW, seed: seed() });
  const rows = await page.evaluate(() => {
    const of = (counts, paused, today) => {
      const weeks = Training.weeks('2026-12-28', paused);
      const { row, best } = Training.goodWeeks(weeks, (w) => counts[weeks.indexOf(w)] ?? 0, today);
      return [row, best];
    };
    return [
      of([2, 3, 0], [], '2027-01-12'),               // this week can still become one
      of([2, 3, 0, 2], [], '2027-01-19'),            // the third was missed
      of([2, 3, 0, 2], ['2027-01-11'], '2027-01-19'), // the third was paused
      of([2, 2, 1], [], '2027-01-17'),               // Sunday: still open
      of([2, 2, 1], [], '2027-01-18'),
      of([], [], '2026-12-20'),
    ];
  });
  expect(rows).toEqual([[2, 2], [1, 2], [3, 3], [2, 2], [0, 2], [0, 0]]);
});

test('an extra added by hand is completed by Strava, not added twice', async ({ page }) => {
  const swim = { id: 'x', user_id: 'user-1', kind: 'exercise', at: '2026-12-29T10:00:00Z', day: '2026-12-29', symptom_id: null, severity: null, details: { type: 'workout', extra: true, name: 'Swim', minutes: 30, effort: 6 } };
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ strava_accounts: [ANA], entries: [swim], activities: [activity('s', 'Swim', '2026-12-29', 32, { meters: 1500 })] }) });
  await expect.poll(() => logged(page)).toEqual(['extra s']);
  expect((await entries(page))[0].details).toMatchObject({ name: 'Swim', minutes: 32, km: 1.5, effort: 6 });
  await comeBack(page);
  expect(await logged(page)).toEqual(['extra s']);
});

test('exercise logged from Today counts too, short strolls do not', async ({ page }) => {
  const quick = (id, minutes) => ({ id, user_id: 'user-1', kind: 'exercise', at: '2026-12-29T10:00:00Z', day: '2026-12-29', symptom_id: null, severity: null, details: { type: 'walk', minutes } });
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ entries: [quick('a', 20), quick('b', 5)] }) });
  await expect(page.getByText('One more activity makes this a good week', { exact: false })).toBeVisible();
  await expect(page.getByText('Tue · 20 min')).toBeVisible();
});

test('opening and closing every kind of card, one after the other, throws nothing', async ({ page }) => {
  const strava = (id, sport) => ({ id, name: `${sport} ${id}`, sport, climb: 40, heart_rate: 131 });
  const extra = { id: 'x', user_id: 'user-1', kind: 'exercise', at: '2026-12-29T10:00:00Z', day: '2026-12-29', symptom_id: null, severity: null, details: { type: 'workout', extra: true, name: 'Morning swim', minutes: 30, strava: strava('s', 'Swim') } };
  await openApp(page, { now: '2027-01-03T17:00:00Z', hash: 'training', seed: seed({ entries: [byHand('2026-12-29', { strava: strava('1', 'VirtualRide') }), extra] }) });
  const open = [() => row(page, 'Tue'), () => row(page, 'Sat'), () => row(page, 'Wed'), () => row(page, 'Mon'), () => page.locator('main button:visible', { hasText: 'Morning swim' }), () => button(page, '+ Add activity'), () => page.locator('main button:visible', { hasText: 'Glute bridge' })];
  for (const which of [...open, ...open.reverse()]) {
    await which().click();
    await expect(sheet(page)).toBeVisible();
    await page.waitForTimeout(100);
    await button(sheet(page), 'Close').click();
    await expect(sheet(page)).toBeHidden();
  }
});

// The plan is a suggestion ------------------------------------------------------------

test('picking rowing for the HIIT day: the week, Strava and the log follow', async ({ page }) => {
  await openApp(page, { now: '2027-01-02T09:00:00Z', hash: 'training', seed: seed({ plan: { swaps: {}, rower: false } }) });
  await row(page, 'Sat').click();
  await button(sheet(page), 'Row').click();
  await expect(sheet(page)).toContainText('Steady row');
  await expect(sheet(page)).toContainText('20 to 24 strokes a minute');
  await expect(sheet(page)).toContainText('Suggested: HIIT');
  await button(sheet(page), 'Close').click();
  await expect(row(page, 'Sat')).toContainText('instead of HIIT');
  expect((await plan(page)).swaps).toEqual({ '2027-01-02': 'row' });

  await row(page, 'Sat').click();   // and back
  await button(sheet(page), 'HIIT').click();
  await expect(sheet(page)).toContainText('HIIT · One-minutes');
  expect((await plan(page)).swaps).toEqual({});
  await button(sheet(page), 'Row').click();
  await sheet(page).getByLabel('Kilometres').fill('4.2');
  await sheet(page).getByRole('button', { name: /^Effort 5/ }).click();
  await button(sheet(page), 'Done, save it').click();
  await expect(row(page, 'Sat')).toContainText(/Steady row[\s\S]*10 min · 4.2 km[\s\S]*Effort 5[\s\S]*instead of HIIT/);
  expect((await entries(page))[0].details).toMatchObject({ session: 'row', swapped: 'hiit', slot: 'sat', km: 4.2 });
});

test('a day shows the colour of what you did, also in the 12-week grid', async ({ page }) => {
  const ride = { ...byHand('2026-12-30', { slot: 'wed', session: 'lift', name: 'Weights', strava: { id: '1', sport: 'VirtualRide', name: 'Zwift' }, minutes: 12, km: 5, watts: 147, effort: 5 }) };
  await openApp(page, { now: NOW, hash: 'training', seed: seed({ entries: [ride] }) });
  await expect(row(page, 'Wed')).toContainText(/Virtual ride[\s\S]*12 min · 5 km · 147 W[\s\S]*Effort 5[\s\S]*instead of Strength/);
  await expect(row(page, 'Wed').locator('span.bg-ride')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Show Week 1 of 12' }).locator('span.bg-ride')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Show Week 1 of 12' }).locator('span.bg-lift')).toHaveCount(0);
  await row(page, 'Wed').click();   // no weights to do any more
  await expect(sheet(page)).toContainText('instead of Strength');
  await expect(sheet(page).getByText('Squat to a chair')).toBeHidden();
  await sheet(page).getByRole('button', { name: /^Effort 6/ }).click();
  await button(sheet(page), 'Save changes').click();
  await expect(row(page, 'Wed')).toContainText(/Virtual ride[\s\S]*Effort 6/);
});

test('what you can train with decides the plan', async ({ page }) => {
  await openApp(page, { now: '2027-01-03T18:00:00Z', hash: 'setup', seed: seed({ plan: { swaps: {}, rower: false, gear: null, days_history: [{ from: '2026-12-28', days: 5 }] } }) });
  const gear = (name) => page.getByRole('group', { name: 'What can you train with?' }).getByRole('button', { name });
  await expect(gear('Indoor bike')).toHaveAttribute('aria-pressed', 'true');   // what the plan used before you answered
  await expect(page.getByText('Tue ride · Wed strength · Fri strength · Sat HIIT · Sun ride')).toBeVisible();
  await gear('Rowing machine').click();
  await expect(page.getByText('Tue ride · Wed strength · Fri strength · Sat HIIT · Sun row')).toBeVisible();
  expect((await plan(page)).gear).toEqual(['bike', 'dumbbells', 'box', 'rower']);
  for (const name of ['Indoor bike', 'Rowing machine', 'Dumbbells', 'Sturdy box']) {
    await gear(name).click();
    await expect(gear(name)).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(page.getByText('Nothing ticked: brisk walks', { exact: false })).toBeVisible();
  await expect(page.getByText('Tue walk · Wed strength · Fri strength · Sat HIIT · Sun walk')).toBeVisible();

  await tab(page, 'Training').click();
  await expect(row(page, 'Sat')).toContainText('exercises');
  await expect(page.getByText('0 / 2', { exact: true })).toBeVisible();   // the bonus walks only
  await row(page, 'Fri').click();
  await button(sheet(page), 'Full').click();   // two missed, so it opens as the 10-minute version
  await expect(sheet(page).getByRole('heading', { name: 'Push-up against a wall' })).toBeVisible();
  await expect(sheet(page).getByText('Dumbbell, kg').first()).toBeHidden();
});

test('every set of gear gives a full plan that needs nothing else', async ({ page }) => {
  await openApp(page, { now: NOW, seed: seed() });
  const wrong = await page.evaluate(() => {
    const ids = Object.keys(GEAR);
    const needs = { ride: ['bike', 'road'], row: ['rower'], run: ['shoes'] };
    const tools = { row: 'dumbbells', press: 'dumbbells', bandrow: 'band', bandpress: 'band', stepup: 'box' };
    const bad = new Set();
    for (let bits = 0; bits < 2 ** ids.length; bits++) {
      const gear = ids.filter((_, i) => bits & (2 ** i));
      for (const days of [2, 3, 4, 5]) for (const midweek of ['lift', 'ride']) for (const week of Training.weeks('2026-12-28', ['2027-01-11']).filter((w) => w.type !== 'pause')) {
        const sessions = Training.sessions(week, { days, midweek, gear });
        if (sessions.filter((s) => s.core && s.minutes > 0 && s.kind !== 'free').length !== days) bad.add(`${gear} ${days}: count`);
        for (const s of sessions.filter((s) => s.kind !== 'free')) {
          if (needs[s.kind] && !needs[s.kind].some((g) => gear.includes(g))) bad.add(`${gear}: ${s.kind}`);
          if (s.kind === 'hiit' && Training.hiit(s.hiit).place === 'bike' && !gear.includes('bike')) bad.add(`${gear}: HIIT on the bike`);
          for (const short of [false, true]) for (const phase of Training.phases(s, short)) for (const m of phase.moves) {
            if (!EXERCISES[m]) bad.add(`no drawing for ${m}`);
            if (tools[m] && !gear.includes(tools[m])) bad.add(`${gear}: ${m}`);
          }
        }
      }
    }
    return [...bad].slice(0, 10);
  });
  expect(wrong).toEqual([]);
  // Two kinds take turns, and so do dumbbells and a band.
  const kinds = await page.evaluate(() => Training.weeks('2026-12-28').slice(0, 4).map((w) => Training.sessions(w, { days: 5, gear: ['bike', 'rower', 'shoes', 'dumbbells', 'band'] })).map((s) => `${s[6].kind} ${s[2].moves[1]}`));
  expect(kinds).toEqual(['run row', 'row bandrow', 'run row', 'row bandrow']);
});

test('without migrations 004 and 005 a pick still works, it just is not remembered', async ({ page }) => {
  await openApp(page, { now: NOW, hash: 'training', seed: seed() });
  await row(page, 'Wed').click();
  await button(sheet(page), 'Run').click();
  await button(sheet(page), 'Done, save it').click();
  await expect(row(page, 'Wed')).toContainText(/Easy run[\s\S]*instead of Strength/);
  await tab(page, 'Setup').click();
  await expect(page.getByText('What can you train with?')).toHaveCount(0);
});

test('how long ago Strava was checked, with the exact time on hover and tap', async ({ page }) => {
  await openApp(page, { now: '2027-01-02T10:00:00Z', hash: 'setup', seed: seed({ strava_accounts: [ANA] }) });
  const checked = page.getByRole('button', { name: /^checked / });
  await expect(checked).toHaveText('checked just now');
  await page.clock.setFixedTime(new Date('2027-01-02T10:35:00Z'));
  const minute = () => page.evaluate(() => { Alpine.$data(document.querySelector('[x-data]')).clock = Date.now(); });
  await minute();
  await expect(checked).toHaveText('checked 35m ago');
  await expect(checked).toHaveAttribute('title', /2 January 2027|January 2, 2027/);
  await checked.click();
  await expect(toast(page)).toContainText('Last checked Saturday');

  // A check that fails doesn't count, and the time is still there after a reload.
  await page.clock.setFixedTime(new Date('2027-01-02T13:10:00Z'));
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('fake-db')); localStorage.setItem('strava-failed', Date.now()); localStorage.setItem('fake-db', JSON.stringify(d)); });
  await page.reload();
  await expect(checked).toHaveText('checked 3h ago');
  page.on('dialog', (d) => d.accept());
  await button(page, 'Disconnect').click();
  await expect(checked).toHaveCount(0);
});
