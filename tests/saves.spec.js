// Everything you can log or change is really saved, and stays saved.
// Each test drives the real page; the database is the fake in fake-supabase.js.

const { test, expect, openApp, db, entries, TODAY } = require('./app');

const YESTERDAY = '2026-03-09';

const sheet = (page) => page.getByRole('dialog');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const toast = (page) => page.getByRole('status');
// The toast's message, without its Undo button.
const message = (page) => toast(page).locator('span');

// The page reloaded, so anything still on screen came from the database.
async function reload(page) {
  await page.reload();
  await expect(page.getByText('Loading…')).toBeHidden();
}

async function logHeadache(page, { severity = 7, place = 'Temples' } = {}) {
  await page.getByRole('button', { name: 'Headache', exact: true }).click();
  await button(sheet(page), String(severity)).click();
  if (place) await button(sheet(page), place).click();
  await button(sheet(page), 'Save headache').click();
  await expect(message(page)).toHaveText(/Headache logged/);
}

// The month grid's row for a day.
const monthRow = (page, day) => page.locator('tbody tr', { has: page.getByRole('button', { name: `Note for ${day}` }) });

test.describe('symptoms', () => {
  test('a logged headache is saved and is still there after the toast and a reload', async ({ page }) => {
    await openApp(page);
    await logHeadache(page, { severity: 7, place: 'Temples' });

    // The old bug deleted the entry the moment the toast showed its Undo button.
    await expect(button(toast(page), 'Undo')).toBeVisible();
    await page.waitForTimeout(300);
    const [saved] = await entries(page);
    expect(saved).toMatchObject({ kind: 'symptom', severity: 7, day: TODAY, details: { name: 'Headache', location: 'Temples' } });
    expect(await entries(page)).toHaveLength(1);

    await reload(page);
    await expect(page.getByRole('button', { name: 'Edit Headache · 7/10' })).toBeVisible();
  });

  test('a headache shows in the month grid', async ({ page }) => {
    await openApp(page);
    await logHeadache(page, { severity: 6 });
    await page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name: 'Month' }).click();

    await expect(monthRow(page, TODAY).locator('span.bg-sym:visible')).toHaveText('6');
    await expect(page.locator('tfoot td.text-sym-ink').first()).toHaveText('1');
  });

  test('logging from the month grid shows up there right away', async ({ page }) => {
    await openApp(page, { hash: 'month' });
    await page.getByRole('button', { name: 'Log symptom' }).click();
    await button(sheet(page), 'Headache').click();
    await button(sheet(page), 'Save headache').click();

    await expect(monthRow(page, TODAY).locator('span.bg-sym:visible')).toHaveText('5');
  });

  test('undo removes what was just logged', async ({ page }) => {
    await openApp(page);
    await logHeadache(page);
    await button(toast(page), 'Undo').click();

    await expect.poll(() => entries(page)).toEqual([]);
    await expect(page.getByRole('button', { name: /^Edit Headache/ })).toHaveCount(0);
  });

  test('editing a symptom changes it instead of adding another', async ({ page }) => {
    await openApp(page);
    await logHeadache(page, { severity: 4 });
    await page.getByRole('button', { name: 'Edit Headache · 4/10' }).click();
    await button(sheet(page), '8').click();
    await button(sheet(page), 'Save changes').click();
    await expect(message(page)).toHaveText('Changes saved');

    const all = await entries(page);
    expect(all).toHaveLength(1);
    expect(all[0].severity).toBe(8);
  });

  test('deleting an entry from its panel removes it', async ({ page }) => {
    page.on('dialog', (dialog) => dialog.accept());
    await openApp(page);
    await logHeadache(page);
    await page.getByRole('button', { name: /^Edit Headache/ }).click();
    await button(sheet(page), 'Delete').click();

    await expect(message(page)).toHaveText('Deleted');
    expect(await entries(page)).toEqual([]);
  });
});

test.describe('quick add', () => {
  const cases = [
    { tile: 'Coffee +1', kind: 'coffee', details: {}, title: 'Coffee' },
    { tile: 'Water +1', kind: 'water', details: {}, title: 'Water · 1 glass' },
    {
      tile: 'Meal', kind: 'meal', title: 'Dinner · Pasta',
      fill: async (s) => {
        await button(s, 'dinner').click();
        await s.getByPlaceholder('Pasta carbonara').fill('Pasta');
        await button(s, 'Dairy').click();
        await button(s, 'big').click();
      },
      save: 'Save dinner',
      details: { meal: 'dinner', name: 'Pasta', tags: ['Dairy'], portion: 'big' },
    },
    {
      tile: 'Drink', kind: 'drink', title: 'Drink · Red wine',
      fill: async (s) => {
        await s.getByPlaceholder('Glass of wine').fill('Red wine');
        await button(s, 'Alcohol').click();
      },
      details: { name: 'Red wine', tags: ['Alcohol'] },
    },
    { tile: 'Stress', kind: 'stress', title: 'Stress · high', fill: (s) => button(s, 'high').click(), details: { level: 'high' } },
    {
      tile: 'Exercise', kind: 'exercise', title: 'Workout · 45 min',
      fill: async (s) => {
        await button(s, 'workout').click();
        await s.getByRole('spinbutton').fill('45');
      },
      details: { type: 'workout', minutes: 45 },
    },
    { tile: 'Meds', kind: 'meds', title: 'Meds · Ibuprofen', fill: (s) => s.getByPlaceholder('Ibuprofen 400 mg').fill('Ibuprofen'), details: { name: 'Ibuprofen' } },
  ];

  for (const c of cases) {
    test(`${c.kind} is saved with what was entered`, async ({ page }) => {
      await openApp(page);
      await button(page, c.tile).click();
      if (c.fill) {
        await c.fill(sheet(page));
        await button(sheet(page), c.save ?? 'Save').click();
      }
      await expect(toast(page)).toBeVisible();
      await page.waitForTimeout(300);

      const all = await entries(page);
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ kind: c.kind, day: TODAY, details: c.details });

      await reload(page);
      await expect(page.getByRole('button', { name: `Edit ${c.title}` })).toBeVisible();
    });
  }

  test('on an earlier day it is saved on that day', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(page.getByRole('heading', { name: 'Yesterday' })).toBeVisible();
    await button(page, 'Coffee +1').click();
    await sheet(page).getByLabel('Time').fill('15:30');
    await button(sheet(page), 'Save').click();

    const [coffee] = await entries(page);
    expect(coffee.day).toBe(YESTERDAY);
    expect(coffee.at).toBe('2026-03-09T15:30:00.000Z'); // Lisbon is on UTC in March
  });

  test('changing the date of an entry moves it to that day', async ({ page }) => {
    await openApp(page);
    await button(page, 'Coffee +1').click();
    await page.getByRole('button', { name: 'Edit Coffee' }).click();
    await sheet(page).getByLabel('Day').fill('2026-03-08');
    await button(sheet(page), 'Save changes').click();

    await expect(message(page)).toHaveText(/Moved to/);
    expect((await entries(page)).map((e) => e.day)).toEqual(['2026-03-08']);
    await expect(page.getByRole('button', { name: 'Edit Coffee' })).toHaveCount(0);
  });
});

test.describe('the day', () => {
  test('check-in saves the day and the symptoms it asks about', async ({ page }) => {
    await openApp(page, { hash: 'setup' });
    // Ask about bloating in the check-in.
    await page.getByRole('button', { name: /^Bloating/ }).click();
    await sheet(page).getByLabel(/Ask about it in check-in/).check();
    await button(sheet(page), 'Save symptom').click();
    await expect(message(page)).toHaveText('Bloating saved');

    await page.getByRole('link', { name: 'Today' }).first().click();
    await button(page, 'Evening check-in').click();
    const s = sheet(page);
    await button(s, 'More sleep').click();
    await button(s, 'More sleep').click();
    await button(s, 'Good').click();
    await button(s, '6 glasses').click();
    await button(s, 'High').click();
    await button(s, 'Under 4 h').click();
    await button(s, 'A walk').click();
    await button(s, 'Yes').click();
    await button(s, 'Done for today').click();
    await expect(message(page)).toHaveText('Check-in saved');

    const data = await db(page);
    expect(data.days).toEqual([expect.objectContaining({
      day: TODAY, sleep_hours: 7.5, sleep_quality: 'good', water_glasses: 6, stress: 'high', screen_time: 'under4', exercise: 'walk',
    })]);
    const bloating = data.symptoms.find((x) => x.name === 'Bloating');
    expect(data.entries).toEqual([expect.objectContaining({ kind: 'symptom', symptom_id: bloating.id, day: TODAY, severity: null })]);

    // Opening it again shows what was saved.
    await reload(page);
    await button(page, 'Evening check-in').click();
    await expect(sheet(page).getByText('7 h 30')).toBeVisible();
  });

  test('habit marks save from Today and from the month grid', async ({ page }) => {
    await openApp(page);
    // Its name becomes "× Walk" once marked.
    const walk = page.locator('button[aria-pressed]', { hasText: 'Walk' });
    await walk.click();
    await expect(walk).toHaveAttribute('aria-pressed', 'true');
    const walkId = (await db(page)).habits.find((h) => h.name === 'Walk').id;
    await expect.poll(async () => (await db(page)).habit_marks).toEqual([expect.objectContaining({ habit_id: walkId, day: TODAY })]);

    await walk.click();
    await expect.poll(async () => (await db(page)).habit_marks).toEqual([]);

    await page.goto('http://daily-log.test/#month');
    await page.getByRole('button', { name: `Walk, ${YESTERDAY}` }).click();
    await expect.poll(async () => (await db(page)).habit_marks).toEqual([expect.objectContaining({ habit_id: walkId, day: YESTERDAY })]);
    await reload(page);
    await expect(page.getByRole('button', { name: `Walk, ${YESTERDAY}` })).toHaveText('×');
  });

  test('a note saves from the month grid', async ({ page }) => {
    await openApp(page, { hash: 'month' });
    await page.getByRole('button', { name: 'Note for 2026-03-05' }).first().click();
    await sheet(page).getByPlaceholder('One line about the day…').fill('Concert with Ana');
    await button(sheet(page), 'Save note').click();

    expect((await db(page)).days).toEqual([expect.objectContaining({ day: '2026-03-05', note: 'Concert with Ana' })]);
    await reload(page);
    await expect(monthRow(page, '2026-03-05')).toContainText('Concert with Ana');
  });
});

test.describe('in New York', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('an entry late in the evening belongs to that evening, not the next UTC day', async ({ page }) => {
    // 23:30 on 10 March in New York is already 11 March in UTC.
    await openApp(page, { now: '2026-03-11T03:30:00Z' });
    await button(page, 'Coffee +1').click();
    await expect(toast(page)).toBeVisible();

    const [coffee] = await entries(page);
    expect(coffee).toMatchObject({ day: TODAY, at: '2026-03-11T03:30:00.000Z' });
  });
});

test.describe('setup', () => {
  test('new symptoms, habits and meal tags are saved', async ({ page }) => {
    page.on('dialog', (dialog) => dialog.accept());
    await openApp(page, { hash: 'setup' });

    await button(page, '+ Add symptom').click();
    await sheet(page).getByPlaceholder('Heartburn').fill('Heartburn');
    await sheet(page).getByText('Yes / no').click();
    await sheet(page).getByLabel(/Show on Today/).check();
    await button(sheet(page), 'Add symptom').click();
    await expect(message(page)).toHaveText('Heartburn saved');

    await button(page, '+ Add habit').click();
    await sheet(page).getByPlaceholder('Cold shower').fill('Cold shower');
    await button(sheet(page), 'Add habit').click();
    await expect(message(page)).toHaveText('Cold shower saved');

    await page.getByLabel('New meal tag').fill('Tomato');
    await button(page, 'Add').click();
    await expect(message(page)).toHaveText('Tomato added');
    await button(page, 'Hide Dairy').click();

    const data = await db(page);
    expect(data.symptoms).toContainEqual(expect.objectContaining({ name: 'Heartburn', rating: 'yesno', show_on_today: true, archived: false }));
    expect(data.habits).toContainEqual(expect.objectContaining({ name: 'Cold shower', archived: false }));
    expect(data.meal_tags).toContainEqual(expect.objectContaining({ name: 'Tomato', archived: false }));
    await expect.poll(async () => (await db(page)).meal_tags.find((t) => t.name === 'Dairy').archived).toBe(true);

    // A yes/no symptom on Today saves without a severity, and shows a tick in the grid.
    await page.getByRole('link', { name: 'Today' }).first().click();
    await page.getByRole('button', { name: 'Heartburn', exact: true }).click();
    await button(sheet(page), 'Save heartburn').click();
    await expect(message(page)).toHaveText('Heartburn logged');
    expect(await entries(page)).toEqual([expect.objectContaining({ severity: null, details: expect.objectContaining({ name: 'Heartburn' }) })]);
    await page.getByRole('link', { name: 'Month' }).first().click();
    await expect(monthRow(page, TODAY).locator('span.bg-sym:visible')).toHaveText('✓');
  });

  test('the theme choice is kept after a reload', async ({ page }) => {
    await openApp(page, { hash: 'setup' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await button(page, 'Dark').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await reload(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(button(page, 'Dark')).toHaveAttribute('aria-pressed', 'true');

    await button(page, 'System').click();
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});
