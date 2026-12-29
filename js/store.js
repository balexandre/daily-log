// Everything that reads or writes your data goes through this file,
// so the screens never need to know the data lives in Supabase.

const DEFAULT_SYMPTOMS = [
  { name: 'Headache', rating: 'scale', locations: ['Forehead', 'Temples', 'Behind eyes', 'Back of head', 'One side'], show_on_today: true },
  { name: 'Belly pain', rating: 'scale', locations: ['Upper', 'Lower', 'Left side', 'Right side', 'All over'], show_on_today: true },
  { name: 'Bloating', rating: 'scale', locations: [], show_on_today: false },
  { name: 'Nausea', rating: 'scale', locations: [], show_on_today: false },
];

const DEFAULT_HABITS = ['Water 8+', 'Walk', 'Coffee < 2pm', 'Screens off 22h'];

const DEFAULT_MEAL_TAGS = ['Dairy', 'Gluten', 'Fatty / fried', 'Spicy', 'Sugar', 'Caffeine', 'Alcohol', 'Processed meat', 'Beans / onion'];

// Supabase sends at most 1000 rows per request; bigger reads are fetched in pages of this size.
const PAGE_SIZE = 1000;

const Dates = {
  // 'YYYY-MM-DD' in local time: the calendar day an entry belongs to.
  key(date = new Date()) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  parse(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  },
  addDays(key, n) {
    const d = Dates.parse(key);
    d.setDate(d.getDate() + n);
    return Dates.key(d);
  },
  range(from, to) {
    const keys = [];
    for (let k = from; k <= to; k = Dates.addDays(k, 1)) keys.push(k);
    return keys;
  },
  month(year, month) {
    return Dates.range(Dates.key(new Date(year, month, 1)), Dates.key(new Date(year, month + 1, 0)));
  },
  // 'HH:MM', 24-hour.
  hhmm(date) {
    const d = new Date(date);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  },
  // The moment `hhmm` on the day `key`.
  at(key, hhmm) {
    if (!key || !hhmm) throw new Error('Pick a day and a time');
    const [h, m] = hhmm.split(':').map(Number);
    const d = Dates.parse(key);
    d.setHours(h, m, 0, 0);
    return d;
  },
};

const Store = {
  client: null,
  user: null,

  init() {
    const config = window.DAILY_LOG_CONFIG;
    if (!config) throw new Error('js/config.js is missing. Create it with: bash scripts/make-config.sh');
    this.client = supabase.createClient(config.supabaseUrl, config.supabaseKey);
  },

  // Supabase answers { data, error }; this turns the error into an exception.
  async run(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  },

  // Reads every row of a query, a page at a time. `build` makes a fresh query for each page.
  async all(build) {
    const rows = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const page = await this.run(build().range(from, from + PAGE_SIZE - 1));
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
    }
  },

  table(name) {
    return this.client.from(name);
  },

  mine(row) {
    return { ...row, user_id: this.user.id };
  },

  // Inserts a new row, or updates the given fields of an existing one.
  save(table, row) {
    const query = row.id
      ? this.table(table).update(this.mine(row)).eq('id', row.id)
      : this.table(table).insert(this.mine(row));
    return this.run(query.select().single());
  },

  // Account ---------------------------------------------------------------

  async currentUser() {
    const { data } = await this.client.auth.getSession();
    this.user = data.session?.user ?? null;
    return this.user;
  },

  async signIn(email, password) {
    const data = await this.run(this.client.auth.signInWithPassword({ email, password }));
    this.user = data.user;
    return this.user;
  },

  // Returns the user when they can start right away, or null when Supabase
  // first wants them to confirm their email.
  async signUp(email, password) {
    const data = await this.run(this.client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: location.origin + location.pathname },
    }));
    this.user = data.session ? data.user : null;
    return this.user;
  },

  async signOut() {
    await this.run(this.client.auth.signOut());
    this.user = null;
  },

  // Calls back when the session ends, also when Supabase no longer accepts it.
  onSignedOut(callback) {
    this.client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') callback();
    });
  },

  // A new account starts with a few common symptoms, habits and meal tags.
  async ensureDefaults() {
    const [symptoms, habits, mealTags] = await Promise.all([
      this.run(this.table('symptoms').select('id').limit(1)),
      this.run(this.table('habits').select('id').limit(1)),
      this.run(this.table('meal_tags').select('id').limit(1)),
    ]);
    if (!symptoms.length) {
      await this.run(this.table('symptoms').insert(DEFAULT_SYMPTOMS.map((s, i) => this.mine({ ...s, position: i }))));
    }
    if (!habits.length) {
      await this.run(this.table('habits').insert(DEFAULT_HABITS.map((name, i) => this.mine({ name, position: i }))));
    }
    if (!mealTags.length) {
      await this.run(this.table('meal_tags').insert(DEFAULT_MEAL_TAGS.map((name, i) => this.mine({ name, position: i }))));
    }
  },

  // What you track -----------------------------------------------------------

  listSymptoms() {
    return this.run(this.table('symptoms').select('*').eq('archived', false).order('position').order('created_at'));
  },

  saveSymptom(symptom) {
    return this.save('symptoms', symptom);
  },

  listHabits() {
    return this.run(this.table('habits').select('*').eq('archived', false).order('position').order('created_at'));
  },

  saveHabit(habit) {
    return this.save('habits', habit);
  },

  listMealTags() {
    return this.run(this.table('meal_tags').select('*').eq('archived', false).order('position').order('created_at'));
  },

  // Adding a tag you once hid brings it back instead of failing on the duplicate name.
  addMealTag(name, position) {
    const row = this.mine({ name, position, archived: false });
    return this.run(this.table('meal_tags').upsert(row, { onConflict: 'user_id,name' }).select().single());
  },

  saveMealTag(tag) {
    return this.save('meal_tags', tag);
  },

  // What happened --------------------------------------------------------------

  entries(from, to, kind = null) {
    return this.all(() => {
      let query = this.table('entries').select('*').gte('day', from).lte('day', to).order('at').order('id');
      if (kind) query = query.eq('kind', kind);
      return query;
    });
  },

  addEntry(entry) {
    return this.run(this.table('entries').insert(this.mine(entry)).select().single());
  },

  updateEntry(id, fields) {
    return this.run(this.table('entries').update(fields).eq('id', id).select().single());
  },

  deleteEntry(id) {
    return this.run(this.table('entries').delete().eq('id', id));
  },

  days(from, to) {
    return this.all(() => this.table('days').select('*').gte('day', from).lte('day', to).order('day'));
  },

  // Saves only the fields given; the rest of that day's row stays as it was.
  saveDay(day, fields) {
    const row = this.mine({ day, ...fields, updated_at: new Date().toISOString() });
    return this.run(this.table('days').upsert(row, { onConflict: 'user_id,day' }).select().single());
  },

  marks(from, to) {
    return this.all(() => this.table('habit_marks').select('habit_id, day').gte('day', from).lte('day', to).order('day').order('habit_id'));
  },

  setMark(habitId, day, on) {
    if (on) {
      const row = this.mine({ habit_id: habitId, day });
      return this.run(this.table('habit_marks').upsert(row, { onConflict: 'habit_id,day', ignoreDuplicates: true }));
    }
    return this.run(this.table('habit_marks').delete().eq('habit_id', habitId).eq('day', day));
  },

  // Training (optional) -------------------------------------------------------

  // Your training settings, or null when you never turned it on. A database without the
  // table yet (migration 002) counts as off, so it doesn't bother people who don't use it.
  async training() {
    try {
      return (await this.run(this.table('training').select('*').limit(1)))[0] ?? null;
    } catch (e) {
      if (e?.code === 'PGRST205') return null;
      throw e;
    }
  },

  saveTraining(fields) {
    return this.run(this.table('training').upsert(this.mine(fields), { onConflict: 'user_id' }).select().single());
  },

  trainingCheckins() {
    return this.all(() => this.table('training_checkins').select('*').order('week'));
  },

  saveTrainingCheckin(checkin) {
    return this.run(this.table('training_checkins').upsert(this.mine(checkin), { onConflict: 'user_id,week' }).select().single());
  },

  // Your Strava connection, never its tokens: null when not connected, undefined when the
  // database doesn't have it yet (migration 003).
  async stravaAccount() {
    try {
      return (await this.run(this.table('strava_accounts').select('user_id, athlete_name, connected_at').limit(1)))[0] ?? null;
    } catch (e) {
      if (e?.code === 'PGRST205') return undefined;
      throw e;
    }
  },

  // The function on Supabase that talks to Strava (supabase/functions/strava).
  async stravaCall(action, input = {}) {
    const { data, error } = await this.client.functions.invoke('strava', { body: { action, ...input } });
    if (!error) return data;
    const answer = await error.context?.json?.().catch(() => null);
    const missing = error.context?.status === 404 ? 'The Strava function isn’t on Supabase yet. Run scripts/deploy-strava.sh.' : 'Strava can’t be reached right now';
    throw Object.assign(new Error(answer?.code !== 'NOT_FOUND' && answer?.message ? answer.message : missing), { code: answer?.code });
  },

  // The last few different meals, newest first, so they can be logged again in one tap.
  async recentMeals() {
    const meals = await this.run(this.table('entries').select('details').eq('kind', 'meal').order('at', { ascending: false }).limit(100));
    const seen = new Map();
    for (const { details } of meals) {
      const key = details.name?.toLowerCase();
      if (key && !seen.has(key)) seen.set(key, { name: details.name, tags: details.tags ?? [] });
    }
    return [...seen.values()].slice(0, 6);
  },

  async exportAll() {
    // Each table with columns that order it without ties: otherwise a page can repeat or skip rows.
    const order = {
      symptoms: ['created_at', 'id'], habits: ['created_at', 'id'], meal_tags: ['created_at', 'id'],
      entries: ['at', 'id'], days: ['day'], habit_marks: ['day', 'habit_id'],
      training: ['user_id'], training_checkins: ['week'],
    };
    const tables = Object.keys(order);
    const rows = await Promise.all(tables.map((name) => this.all(() => order[name].reduce((query, column) => query.order(column), this.table(name).select('*')))
      .catch((e) => {
        if (e?.code === 'PGRST205' && name.startsWith('training')) return [];   // migration 002 not run
        throw e;
      })));
    return {
      exported_at: new Date().toISOString(),
      ...Object.fromEntries(tables.map((name, i) => [name, rows[i]])),
    };
  },
};
