// A stand-in for supabase-js, served instead of the CDN copy during tests.
//
// It answers the same calls js/store.js makes (from, select, insert, update, upsert, delete,
// eq, gte, lte, order, limit, range, single, and a few auth calls), against tables kept in
// localStorage so they survive a page reload. Like the real database it rejects unknown
// columns, values the schema doesn't allow, and rows that belong to someone else, so a
// wrong write fails the test instead of passing quietly.

(() => {
  const KEY = 'fake-db';

  // Columns and defaults, from supabase/schema.sql and supabase/migrations.
  const TABLES = {
    symptoms: {
      id: true,
      columns: ['id', 'user_id', 'name', 'rating', 'locations', 'show_on_today', 'ask_in_checkin', 'position', 'archived', 'created_at'],
      defaults: { rating: 'scale', locations: [], show_on_today: false, ask_in_checkin: false, position: 0, archived: false },
    },
    habits: {
      id: true,
      columns: ['id', 'user_id', 'name', 'position', 'archived', 'created_at'],
      defaults: { position: 0, archived: false },
    },
    meal_tags: {
      id: true,
      columns: ['id', 'user_id', 'name', 'position', 'archived', 'created_at'],
      defaults: { position: 0, archived: false },
      unique: [['user_id', 'name']],
    },
    entries: {
      id: true,
      columns: ['id', 'user_id', 'kind', 'at', 'day', 'symptom_id', 'severity', 'details', 'created_at'],
      defaults: { symptom_id: null, severity: null, details: {} },
    },
    days: {
      columns: ['user_id', 'day', 'note', 'sleep_hours', 'sleep_quality', 'water_glasses', 'stress', 'screen_time', 'exercise', 'weight_kg', 'updated_at'],
      defaults: { note: null, sleep_hours: null, sleep_quality: null, water_glasses: null, stress: null, screen_time: null, exercise: null, weight_kg: null },
      unique: [['user_id', 'day']],
    },
    training: {
      columns: ['user_id', 'enabled', 'start_day', 'weeks', 'paused_weeks', 'midweek', 'created_at', 'days_history', 'strava_ignored', 'swaps', 'rower', 'gear'],
      defaults: { enabled: false, weeks: 12, paused_weeks: [], midweek: 'lift', days_history: [], strava_ignored: [] },
      unique: [['user_id']],
    },
    training_checkins: {
      columns: ['user_id', 'week', 'energy', 'pain', 'blocker', 'next'],
      defaults: { energy: null, pain: null, blocker: null, next: 'same' },
      unique: [['user_id', 'week']],
    },
    strava_accounts: { columns: ['user_id', 'athlete_name', 'scope', 'connected_at'], defaults: {}, unique: [['user_id']] },
    habit_marks: {
      columns: ['user_id', 'habit_id', 'day'],
      defaults: {},
      unique: [['habit_id', 'day']],
    },
  };

  const oneOf = (...values) => (v) => v === null || v === undefined || values.includes(v);
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  // The schema's check constraints and not-null columns.
  const CHECKS = {
    symptoms: { name: (v) => typeof v === 'string' && v.length > 0, rating: oneOf('scale', 'yesno') },
    habits: { name: (v) => typeof v === 'string' && v.length > 0 },
    meal_tags: { name: (v) => typeof v === 'string' && v.length > 0 },
    entries: {
      kind: (v) => ['symptom', 'meal', 'coffee', 'water', 'drink', 'stress', 'exercise', 'meds'].includes(v),
      day: (v) => DAY.test(v),
      at: (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)),
      severity: (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 10),
      details: (v) => v !== null && typeof v === 'object',
    },
    days: {
      day: (v) => DAY.test(v),
      sleep_hours: (v) => v === null || v === undefined || (typeof v === 'number' && v >= 0 && v < 100),
      sleep_quality: oneOf('poor', 'ok', 'good'),
      water_glasses: (v) => v === null || v === undefined || (Number.isInteger(v) && v >= 0),
      stress: oneOf('low', 'medium', 'high'),
      screen_time: oneOf('under4', '4to8', 'over8'),
      exercise: oneOf('none', 'walk', 'workout'),
    },
    training: { start_day: (v) => DAY.test(v), weeks: (v) => v === undefined || (v >= 1 && v <= 12), midweek: oneOf('lift', 'ride'), days_history: (v) => Array.isArray(v), strava_ignored: (v) => Array.isArray(v), swaps: (v) => v === undefined || (typeof v === 'object' && v !== null && !Array.isArray(v)), rower: (v) => v === undefined || typeof v === 'boolean', gear: (v) => v == null || (Array.isArray(v) && v.every((g) => ['bike', 'road', 'rower', 'shoes', 'dumbbells', 'band', 'box'].includes(g))) },
    training_checkins: { week: (v) => DAY.test(v), next: oneOf('easier', 'same', 'harder') },
    habit_marks: { day: (v) => DAY.test(v), habit_id: (v) => typeof v === 'string' },
  };

  const load = () => {
    const db = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const name of Object.keys(TABLES)) db[name] ??= [];
    db.nextId ??= 1;
    db.session ??= null;
    return db;
  };
  const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
  const clone = (v) => JSON.parse(JSON.stringify(v));

  class DbError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }

  function check(table, row, db) {
    const spec = TABLES[table];
    for (const column of Object.keys(row)) {
      if (!spec.columns.includes(column)) throw new DbError('PGRST204', `Could not find the '${column}' column of '${table}'`);
    }
    for (const [column, ok] of Object.entries(CHECKS[table] ?? {})) {
      if (column in row && !ok(row[column])) throw new DbError('23514', `${table}.${column} can't be ${JSON.stringify(row[column])}`);
    }
    const uid = db.session?.user.id;
    if (!uid) throw new DbError('42501', 'Not signed in');
    if ('user_id' in row && row.user_id !== uid) throw new DbError('42501', `Row-level security: ${table} row for another user`);
  }

  function sameKey(a, b, columns) {
    return columns.every((c) => a[c] === b[c]);
  }

  class Query {
    constructor(table) {
      if (!TABLES[table]) throw new Error(`Unknown table ${table}`);
      this.table = table;
      this.action = 'select';
      this.columns = '*';
      this.returning = false;
      this.filters = [];
      this.orders = [];
    }

    select(columns = '*') {
      if (this.action !== 'select') this.returning = true;
      this.columns = columns;
      return this;
    }
    insert(rows) { this.action = 'insert'; this.payload = [].concat(rows); return this; }
    update(fields) { this.action = 'update'; this.payload = fields; return this; }
    upsert(rows, { onConflict, ignoreDuplicates = false } = {}) {
      this.action = 'upsert';
      this.payload = [].concat(rows);
      this.conflict = onConflict.split(',').map((c) => c.trim());
      this.ignoreDuplicates = ignoreDuplicates;
      return this;
    }
    delete() { this.action = 'delete'; return this; }

    eq(column, value) { this.filters.push((r) => r[column] === value); return this; }
    gte(column, value) { this.filters.push((r) => r[column] >= value); return this; }
    lte(column, value) { this.filters.push((r) => r[column] <= value); return this; }
    order(column, { ascending = true } = {}) { this.orders.push([column, ascending]); return this; }
    limit(n) { this.limitTo = n; return this; }
    range(from, to) { this.rangeOf = [from, to]; return this; }
    single() { this.one = true; return this; }

    then(resolve, reject) {
      return new Promise((done) => done(this.run())).then(resolve, reject);
    }

    run() {
      try {
        const db = load();
        // Tables of a migration that hasn't been run, listed by the test.
        if (db.missing?.includes(this.table)) throw new DbError('PGRST205', `Could not find the table 'public.${this.table}' in the schema cache`);
        const run = { select: this.runSelect, insert: this.runInsert, update: this.runUpdate, upsert: this.runUpsert, delete: this.runDelete }[this.action];
        let rows = run.call(this, db);
        save(db);
        if (this.action !== 'select' && !this.returning) return { data: null, error: null };
        rows = this.shape(rows);
        if (this.one) {
          if (rows.length !== 1) throw new DbError('PGRST116', `Expected 1 row, got ${rows.length}`);
          return { data: rows[0], error: null };
        }
        return { data: rows, error: null };
      } catch (e) {
        return { data: null, error: { code: e.code, message: e.message } };
      }
    }

    // Only the signed-in user's rows, like row-level security.
    mine(db) {
      const uid = db.session?.user.id;
      return db[this.table].filter((r) => r.user_id === uid && this.filters.every((f) => f(r)));
    }

    runSelect(db) {
      const rows = this.mine(db);
      for (const [column, ascending] of [...this.orders].reverse()) {
        rows.sort((a, b) => (a[column] === b[column] ? 0 : (a[column] < b[column]) === ascending ? -1 : 1));
      }
      let result = rows;
      if (this.rangeOf) result = result.slice(this.rangeOf[0], this.rangeOf[1] + 1);
      if (this.limitTo !== undefined) result = result.slice(0, this.limitTo);
      return result;
    }

    fill(db, row) {
      const spec = TABLES[this.table];
      const filled = { ...clone(spec.defaults), user_id: db.session?.user.id, ...clone(row) };
      if (spec.id && !filled.id) filled.id = `${this.table}-${db.nextId++}`;
      if (spec.columns.includes('created_at')) filled.created_at ??= new Date().toISOString();
      return filled;
    }

    unique(db, row, except = null) {
      for (const columns of TABLES[this.table].unique ?? []) {
        if (db[this.table].some((r) => r !== except && sameKey(r, row, columns))) {
          throw new DbError('23505', `Duplicate ${this.table} (${columns.join(', ')})`);
        }
      }
    }

    runInsert(db) {
      return this.payload.map((row) => {
        check(this.table, row, db);
        const filled = this.fill(db, row);
        check(this.table, filled, db);
        this.unique(db, filled);
        const strava = (e) => e.details?.strava?.id;
        if (this.table === 'entries' && strava(filled) && db.entries.some((e) => strava(e) === strava(filled))) throw new DbError('23505', 'Duplicate activity');
        db[this.table].push(filled);
        return filled;
      });
    }

    runUpdate(db) {
      check(this.table, this.payload, db);
      return this.mine(db).map((row) => {
        Object.assign(row, clone(this.payload));
        return row;
      });
    }

    // Like PostgREST: a clash on the conflict columns updates only the columns sent.
    runUpsert(db) {
      return this.payload.flatMap((row) => {
        check(this.table, row, db);
        const existing = db[this.table].find((r) => sameKey(r, { user_id: db.session?.user.id, ...row }, this.conflict));
        if (existing) {
          if (this.ignoreDuplicates) return [];
          Object.assign(existing, clone(row));
          return [existing];
        }
        const filled = this.fill(db, row);
        this.unique(db, filled);
        db[this.table].push(filled);
        return [filled];
      });
    }

    runDelete(db) {
      const gone = this.mine(db);
      db[this.table] = db[this.table].filter((r) => !gone.includes(r));
      return gone;
    }

    shape(rows) {
      const wanted = this.columns.split(',').map((c) => c.trim());
      return rows.map((row) => (wanted.includes('*') ? clone(row) : Object.fromEntries(wanted.map((c) => [c, clone(row[c])]))));
    }
  }

  const auth = {
    onAuthStateChange() {},
    async getSession() {
      return { data: { session: load().session }, error: null };
    },
    async signInWithPassword({ email }) {
      const db = load();
      db.session = { user: { id: 'user-1', email } };
      save(db);
      return { data: { user: db.session.user, session: db.session }, error: null };
    },
    async signUp(credentials) {
      return auth.signInWithPassword(credentials);
    },
    async signOut() {
      const db = load();
      db.session = null;
      save(db);
      return { error: null };
    },
  };

  // Stands in for the "strava" Edge Function (it has its own tests in strava-function.spec.js).
  const functions = {
    async invoke(name, { body }) {
      const db = load();
      (db.calls ??= []).push(body);
      let data = {};
      if (body.action === 'start') data = { client_id: '123', scope: 'activity:read_all' };
      if (body.action === 'connect') db.strava_accounts = [{ user_id: 'user-1', athlete_name: 'Ana', scope: 'activity:read_all', connected_at: '2026-01-01' }];
      if (body.action === 'disconnect') db.strava_accounts = [];
      if (body.action === 'activities') data = { activities: db.activities ?? [] };
      save(db);
      if (db.stravaError) return { data: null, error: { context: { status: db.stravaError.status, json: async () => db.stravaError.body } } };
      return { data, error: null };
    },
  };

  window.supabase = {
    createClient: () => ({ auth, functions, from: (table) => new Query(table) }),
  };
})();
