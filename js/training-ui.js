// The optional Training part on screen: adds its state and buttons to the component in app.js.

// Joins two components without running their getters (a plain {...spread} would).
const withTraining = (component) => Object.defineProperties(component, Object.getOwnPropertyDescriptors(trainingPart()));

function trainingPart() {
  return {
    training: null,          // your settings row; null until you first turn Training on
    trainingCheckins: [],
    sessionLog: [],          // logged sessions, from week 1 until today
    extraLog: [],            // other exercise you logged, on top of the plan
    weighings: [],           // days with a weight
    shownWeek: null,         // the Monday of the week on the Training screen
    weightInput: '',
    strava: undefined,       // { athlete_name… } when connected, null when not, undefined when the database can't do it yet
    stravaActivities: [],    // recent activities, since the plan started
    stravaAsk: [],           // days with more than one: [{ day, picks: { activity id: suggested slot } }]
    stravaCheckedAt: 0,
    stravaCode: '',          // pasted by hand, when Strava came back in another browser
    stravaReturn: null,      // the code Strava sent back to this page
    stravaBusy: false,
    stravaSeenAt: Number(localStorage.getItem('strava-checked')),   // the last check that worked, on this device
    clock: Date.now(),       // moves every minute, for "35m ago"
    stravaNote: '',          // how the last check went, shown on the card

    TRAINING_KINDS, PLAN_LENGTHS, SESSION_DAYS, EFFORTS, HIIT_MENU, HIIT_PLACES, GEAR, EXERCISES, TRAINING_RULES, ACTIVITIES, ACTIVITY_KINDS,

    get trainingOn() {
      return !!this.training?.enabled;
    },

    async loadTraining() {
      this.training = await Store.training();
      if (!this.trainingOn) return;
      this.today = Dates.key();
      const from = Training.monday(this.training.start_day);
      const [, days, checkins, strava] = await Promise.all([
        this.loadSessions(),
        Store.days(from, this.today),
        Store.trainingCheckins(),
        Store.stravaAccount(),
      ]);
      this.strava = strava;
      this.weighings = days.filter((d) => d.weight_kg != null);
      this.trainingCheckins = checkins;
      this.weightInput = this.weighings.find((d) => d.day === this.today)?.weight_kg ?? '';
      if (!this.trainingWeeks.some((w) => w.monday === this.shownWeek)) this.shownWeek = this.closestWeek(this.today).monday;
    },

    // What's logged right now, also from another device.
    async loadSessions() {
      const entries = await Store.entries(Training.monday(this.training.start_day), Dates.key(), 'exercise');
      this.sessionLog = entries.filter((e) => e.details?.slot);
      this.extraLog = entries.filter((e) => !e.details?.slot);
    },

    clearTraining() {
      this.training = null;
      this.trainingCheckins = [];
      this.sessionLog = [];
      this.extraLog = [];
      this.weighings = [];
      this.shownWeek = null;
      this.weightInput = '';
      this.strava = undefined;
      this.stravaActivities = [];
      this.stravaAsk = [];
      this.stravaCheckedAt = 0;
      this.stravaCode = '';
      this.stravaNote = '';
      this.stravaSeen(0);
    },

    // Setup ------------------------------------------------------------------

    async toggleTraining() {
      const enabled = !this.trainingOn;
      await Store.saveTraining({ enabled, start_day: this.training?.start_day ?? Dates.key() });
      await this.loadTraining();
      this.syncStrava();
      this.showToast(enabled ? 'Training is on' : 'Training is off. What you logged is kept');
    },

    async setTrainingStart(day) {
      if (!day) return;
      await Store.saveTraining({ start_day: day });
      this.shownWeek = null;
      await this.loadTraining();
      this.showToast(`The plan starts ${this.shortDate(this.training.start_day)}`);
    },

    // A longer plan carries on after the weeks you've done; a shorter one stops earlier.
    async setPlanLength(weeks) {
      await Store.saveTraining({ start_day: this.training.start_day, weeks });
      await this.loadTraining();
      this.showToast(`The plan is ${weeks} weeks`);
    },

    get sessionDays() {
      const monday = Training.monday(this.today > this.training.start_day ? this.today : this.training.start_day);
      return Training.daysFor(this.training.days_history, monday);
    },

    // Counts from this week on; the weeks before keep the number they had.
    async setSessionDays(days) {
      const { start_day, days_history = [] } = this.training;
      const first = Training.monday(start_day);
      const monday = Training.monday(this.today > start_day ? this.today : start_day);
      const history = days_history.filter((h) => h.from < monday);
      if (!history.length && monday > first) history.push({ from: first, days: Training.daysFor(days_history, first) });
      await Store.saveTraining({ start_day, days_history: [...history, { from: monday, days }] });
      await this.loadTraining();
      this.showToast(`${days} days a week, from this week on`);
    },

    // "Tue ride · Wed weights · Sat HIIT", for the number of days you chose.
    get sessionDaysText() {
      const week = { type: 'plan', n: 1, monday: Training.monday(this.today) };
      return Training.sessions(week, { days: this.sessionDays, midweek: this.training.midweek, gear: this.gear })
        .filter((s) => s.core).map((s) => `${this.weekdayOf(s.day)} ${s.kind === 'hiit' ? 'HIIT' : TRAINING_KINDS[s.kind].label.toLowerCase()}`).join(' · ');
    },

    async setMidweek(midweek) {
      await Store.saveTraining({ start_day: this.training.start_day, midweek });
      await this.loadTraining();
    },

    // What you can train with. Before you answered: what the plan used until then.
    get gear() {
      return this.training.gear ?? [...DEFAULT_GEAR, ...(this.training.rower ? ['rower'] : [])];
    },

    async toggleGear(id) {
      const gear = this.gear.includes(id) ? this.gear.filter((g) => g !== id) : [...this.gear, id];
      await Store.saveTraining({ start_day: this.training.start_day, gear });
      await this.loadTraining();
      this.showToast('Your plan is updated');
    },

    // Weeks and days -----------------------------------------------------------

    get trainingWeeks() {
      return this.training ? Training.weeks(this.training.start_day, this.training.paused_weeks, this.training.weeks) : [];
    },

    // The week a day is in, or the first or last one when it's outside the plan.
    closestWeek(day) {
      const weeks = this.trainingWeeks;
      return weeks.findLast((w) => w.monday <= day) ?? weeks[0];
    },

    get week() {
      return this.trainingWeeks.find((w) => w.monday === this.shownWeek) ?? this.closestWeek(this.today);
    },

    shiftWeek(delta) {
      const weeks = this.trainingWeeks;
      const i = weeks.findIndex((w) => w.monday === this.week.monday);
      this.shownWeek = weeks[i + delta]?.monday ?? this.shownWeek;
    },

    checkinFor(monday) {
      return this.trainingCheckins.find((c) => c.week === monday);
    },

    // The plan of a week with what you picked instead; `swaps` can be given to try something out.
    planOf(week, swaps = this.training.swaps) {
      const { midweek, days_history } = this.training;
      const next = this.checkinFor(Dates.addDays(week.monday, -7))?.next;
      return Training.sessions(week, { next, midweek, gear: this.gear, swaps, days: Training.daysFor(days_history, week.monday) });
    },

    sessionsOf(week) {
      if (!week || week.type === 'pause') return [];
      // Days of week 1 before the plan starts have nothing planned and don't count.
      return this.planOf(week).map((s) => {
        const plan = s.day < this.training.start_day ? { slot: s.slot, day: s.day, kind: 'free', title: 'Before you start', core: false } : s;
        // Something you logged stays visible, also when its day has no session any more.
        const d = plan.kind === 'free' ? this.logged(plan)?.details : null;
        return d ? { ...plan, kind: d.session, title: d.name, minutes: d.minutes ?? 0, hiit: d.hiit, rounds: d.rounds, effort: d.planned?.effort ?? 3 } : plan;
      });
    },

    // The logged entry for a planned session: any day of its week counts.
    logged(session) {
      const monday = Training.monday(session.day);
      return this.sessionLog.find((e) => e.details.slot === session.slot && Training.monday(e.day) === monday);
    },

    // What you did for a planned session, for its row: null when nothing is logged yet.
    didFor(session) {
      const d = this.logged(session)?.details;
      return d ? { ...Training.did(d), effort: d.effort, numbers: this.numbersText(d) } : null;
    },

    numbersText(d) {
      return [d.minutes && `${d.minutes} min`, d.km && `${d.km} km`, d.watts && `${d.watts} W`].filter(Boolean).join(' · ');
    },

    // The kinds in the plan and in your log, for the legend.
    get legendKinds() {
      const used = new Set(this.trainingWeeks.flatMap((w) => this.sessionsOf(w)).map((s) => this.didFor(s)?.kind ?? s.kind));
      return Object.keys(TRAINING_KINDS).filter((k) => used.has(k));
    },

    weekTitle(week) {
      return week?.type === 'pause' ? 'Paused week' : week?.type === 'comeback' ? 'Easy week back' : `Week ${week?.n} of ${this.training?.weeks}`;
    },

    weekDates(week) {
      const date = (key) => Dates.parse(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
      return week ? `${date(week.monday)} – ${date(Dates.addDays(week.monday, 6))}` : '';
    },

    weekNote(week) {
      if (!week) return '';
      if (week.type === 'pause') return 'Nothing planned. The plan waits for you.';
      if (week.type === 'comeback') return `About half the load. Next week you carry on with week ${week.n}.`;
      const plan = Training.numbers(week, this.checkinFor(Dates.addDays(week.monday, -7))?.next);
      return [plan.label, plan.changed && `A bit ${plan.changed}, as you chose in the check-in`, this.gear.includes(plan.noteNeeds) && plan.note].filter(Boolean).join('. ');
    },

    // Planned against done, for the numbers above the week.
    weekStats(week) {
      const sessions = this.sessionsOf(week);
      const minutes = (list) => list.reduce((sum, m) => sum + (m ?? 0), 0);
      const core = sessions.filter((s) => s.core);
      const walks = sessions.filter((s) => !s.core && (s.suggested ?? s).kind === 'walk');   // also when you picked something else that day
      return {
        core: core.filter((s) => this.logged(s)).length,
        coreTotal: core.length,
        planned: minutes(core.map((s) => s.minutes)),
        done: minutes(core.map((s) => this.logged(s)?.details.minutes)),
        walksTotal: walks.length,
        walks: walks.filter((s) => this.logged(s)).length,
      };
    },

    // Good weeks -----------------------------------------------------------------

    extrasOf(week) {
      return this.extraLog.filter((e) => Training.monday(e.day) === week.monday);
    },

    // Everything you did in a week: planned, walks and extras.
    weekCount(week) {
      const mine = (e) => Training.monday(e.day) === week.monday && e.day >= this.training.start_day;
      return this.sessionLog.filter(mine).length + this.extraLog.filter((e) => mine(e) && e.details?.minutes >= Strava.MIN_MINUTES).length;
    },

    get goodWeeks() {
      return Training.goodWeeks(this.trainingWeeks, (w) => this.weekCount(w), this.today);
    },

    isGoodWeek(week) {
      return this.weekCount(week) >= Training.GOOD_WEEK;
    },

    get goodWeekTitle() {
      const { row, list } = this.goodWeeks;
      if (row > 1) return `${row} good weeks in a row`;
      if (row === 1) return list.at(-1)?.good ? 'A good week' : '1 good week so far';
      return 'Make it a good week';
    },

    get goodWeekText() {
      const { row, best, list } = this.goodWeeks;
      const now = this.trainingWeeks.find((w) => w.monday === Training.monday(this.today));
      const record = best > row ? ` Your best row is ${best}.` : '';
      if (!now) return list.length ? `You had ${list.filter((w) => w.good).length} good weeks in this plan.${record}` : 'Two activities make a good week, from the day your plan starts.';
      if (now.type === 'pause') return `This week is paused. Your row waits for you.${record}`;
      const count = this.weekCount(now);
      return (count >= 2 ? 'This week is in. Anything more is a bonus.'
        : count === 1 ? 'One down. One more activity makes this a good week, and 10 minutes is enough.'
          : 'Two activities this week, 10 minutes each is enough.') + record;
    },

    // Saves something, and says so when it made the week a good one.
    async cheer(day, action) {
      const week = { monday: Training.monday(day) };
      const before = this.isGoodWeek(week);
      const result = await action();
      if (!before && this.isGoodWeek(week) && this.toast) this.toast.message += ' · That makes it a good week!';
      return result;
    },

    // Something extra, on top of the plan. Opens empty, or with one you logged.
    openExtra(entry = null) {
      const d = entry?.details ?? {};
      const today = Dates.key();
      const sunday = Dates.addDays(this.week.monday, 6);
      this.form = {
        id: entry?.id ?? null, extra: true, strava: d.strava ?? null, name: d.name ?? 'Walk', minutes: d.minutes ?? 20, km: d.km ?? '', watts: d.watts ?? null, effort: d.effort ?? null,
        date: entry?.day ?? (sunday < today ? sunday : today), time: entry ? Dates.hhmm(entry.at) : sunday < today ? '12:00' : Dates.hhmm(new Date()),
      };
      this.sheet = 'extra';
    },

    async saveExtra() {
      const { id, name, minutes, km, watts, effort, strava, date, time } = this.form;
      if (!(Number(minutes) > 0)) throw new Error('How many minutes was it?');
      const details = { type: name === 'Walk' ? 'walk' : 'workout', extra: true, name, minutes: Number(minutes), effort };
      if (Number(km) > 0 && (strava || this.hasDistance(name))) details.km = Number(km);
      if (watts) details.watts = watts;
      if (strava) details.strava = strava;
      await this.cheer(date, () => this.saveEntry({ kind: 'exercise', at: Dates.at(date, time), details }, { id, message: `${name} added` }));
    },

    hasDistance(name) {
      return ['Walk', 'Run', 'Ride', 'Row'].includes(name);
    },

    extraText(entry) {
      const d = entry.details ?? {};
      return [this.weekdayOf(entry.day), this.numbersText(d), d.effort && `effort ${d.effort}`].filter(Boolean).join(' · ');
    },

    weekdayOf(day, style = 'short') {
      return Dates.parse(day).toLocaleDateString(undefined, { weekday: style });
    },

    // The plan for the day on the Today screen, or null outside the plan.
    get daySession() {
      const week = this.trainingWeeks.find((w) => w.monday === Training.monday(this.day));
      return this.trainingOn ? this.sessionsOf(week).find((s) => s.day === this.day) ?? null : null;
    },

    get dayWeek() {
      return this.trainingWeeks.find((w) => w.monday === Training.monday(this.day));
    },

    get suggestShort() {
      if (!this.trainingOn) return false;
      const sessions = this.trainingWeeks.filter((w) => w.monday <= this.today).flatMap((w) => this.sessionsOf(w));
      return Training.missedTwo(sessions, (s) => this.logged(s), this.today, Dates.key(this.training.created_at));
    },

    async togglePause() {
      const { monday, type } = this.week;
      const paused = this.training.paused_weeks.filter((w) => w !== monday);
      if (type !== 'pause') paused.push(monday);
      await Store.saveTraining({ start_day: this.training.start_day, paused_weeks: paused });
      await this.loadTraining();
      this.showToast(type === 'pause' ? 'The week is back on' : 'Week paused. The plan moves along with you');
    },

    // One session: how to do it, and logging it -----------------------------------

    openSession(session) {
      if (session.kind === 'free') return;
      const entry = this.logged(session);
      if (entry) return this.editSession(entry);
      const today = Dates.key();
      const inWeek = Training.monday(session.day) === Training.monday(today);
      this.form = {
        id: null, session, size: session.core && this.suggestShort ? 'short' : 'full', hiit: session.hiit ?? null,
        minutes: 0, effort: null, watts: '', km: session.km ?? '', kg: this.lastKg(),
        date: inWeek ? today : session.day, time: inWeek ? Dates.hhmm(new Date()) : '12:00',
        locked: Training.monday(session.day) > today, note: '',
      };
      this.resetMinutes();
      this.sheet = 'session';
    },

    editSession(entry) {
      const d = entry.details;
      const week = this.trainingWeeks.find((w) => w.monday === Training.monday(entry.day)) ?? this.closestWeek(entry.day);
      // What it was when you logged it, also if the plan has changed since.
      const kind = d.strava || !d.instead ? d.session : Training.did(d).kind;
      const suggested = d.swapped ?? d.session;
      const session = { ...this.planFor(week, d.slot, kind), day: entry.day, ...(kind === d.session && { title: d.name, rounds: d.rounds, blocks: d.blocks }), ...d.planned, suggested: suggested === kind ? undefined : { kind: suggested } };
      this.form = {
        id: entry.id, session, size: d.size, hiit: d.hiit ?? session.hiit ?? null, strava: d.strava ?? null, minutes: d.minutes ?? '', effort: d.effort ?? null, watts: d.watts ?? '',
        km: d.km ?? '', kg: { ...d.kg }, date: entry.day, time: Dates.hhmm(entry.at), locked: false, note: d.note ?? '',
      };
      this.sheet = 'session';
    },

    // A day's session, as the plan has it or as another kind.
    planFor(week, slot, kind = null) {
      const plan = this.planOf(week, {}).find((s) => s.slot === slot);
      if (!kind || kind === plan.kind) return plan;
      if (plan.kind !== 'free') return this.planOf(week, { [plan.day]: kind }).find((s) => s.slot === slot);
      return { ...Training.activity(kind, { ...Training.numbers(week), gear: this.gear, n: week.n }), slot, day: plan.day, core: plan.core, n: week.n };
    },

    // Picking something else for a day. Remembered right away, so the week and Strava know about it.
    async pickKind(kind) {
      const { id, session } = this.form;
      if (session.kind === kind) return;
      const monday = Training.monday(session.day);
      const week = this.trainingWeeks.find((w) => w.monday === monday && w.type !== 'pause') ?? this.closestWeek(session.day);
      const plan = this.planFor(week, session.slot);
      const picked = { ...this.planFor(week, session.slot, kind), day: session.day };
      if (!id && this.training.swaps !== undefined) {   // the database has no room for it before migration 004
        const { [plan.day]: _, ...others } = this.training.swaps;
        this.training = await Store.saveTraining({ start_day: this.training.start_day, swaps: kind === plan.kind ? others : { ...others, [plan.day]: kind } });
      }
      Object.assign(this.form, { session: picked, hiit: picked.hiit ?? null, km: picked.km ?? '', watts: '' });
      if (!id) this.resetMinutes();
    },

    // In the open panel: what Strava says you did, when that isn't the planned session.
    get formDid() {
      const { strava, session } = this.form;
      const did = strava && Training.did({ strava, session: session.kind });
      return did && did.kind !== session.kind ? did : null;
    },

    // The session in the open panel, with the HIIT you picked.
    get formSession() {
      const { session, hiit } = this.form;
      if (session?.kind !== 'hiit') return session;
      const picked = { ...session, hiit };
      return { ...picked, title: `HIIT · ${Training.hiit(hiit).name}`, minutes: Training.total(Training.segments(picked)) };
    },

    get formSegments() {
      return this.formSession ? Training.segments(this.formSession, this.form.size === 'short') : null;
    },

    // From warm-up to stretching: when, how hard and what to do.
    get formPhases() {
      return this.formSession ? Training.phases(this.formSession, this.form.size === 'short') : [];
    },

    get hiitPlace() {
      return this.form.hiit ? Training.hiit(this.form.hiit).place : null;
    },

    // On the bike or with exercises: back to the planned one when it fits, otherwise another each week.
    setHiitPlace(place) {
      const planned = this.form.session.hiit;
      this.form.hiit = Training.hiit(planned).place === place ? planned : Training.hiitFor(place, this.form.session.n);
      this.resetMinutes();
    },

    get formPlan() {
      const s = this.formSession;
      if (!s) return {};
      if (this.form.size === 'short') {
        return { minutes: 10, effort: s.kind === 'hiit' ? Math.min(7, s.effort) : s.effort, effortTo: null };
      }
      return { minutes: s.minutes, effort: s.effort, effortTo: s.effortTo ?? null };
    },

    resetMinutes() {
      this.form.minutes = this.formPlan.minutes;
    },

    // The dumbbell weights you used last time.
    lastKg() {
      return { ...(this.sessionLog.findLast((e) => e.details.kg)?.details.kg ?? {}) };
    },

    effortInfo(n) {
      return EFFORTS[n - 1];
    },

    async saveSession() {
      const { id, session, size, hiit, minutes, effort, watts, km, kg, date, time, note } = this.form;
      const at = Dates.at(date, time);
      if (!id && Training.monday(date) !== Training.monday(session.day)) throw new Error('Pick a day in the same week as the session');
      const number = (v) => (Number(v) > 0 ? Number(v) : null);
      const details = {
        type: session.kind === 'walk' ? 'walk' : 'workout',
        slot: session.slot, session: session.kind, name: this.formSession.title, size, minutes: number(minutes), effort, note: note.trim() || null,
        planned: { minutes: this.formSession.minutes, effort: session.effort, effortTo: session.effortTo ?? null },
      };
      if (this.form.strava) details.strava = this.form.strava;
      if (session.kind === 'walk' || number(km)) details.km = number(km);
      if (session.kind === 'hiit') Object.assign(details, { hiit, blocks: session.blocks ?? null });
      if (session.suggested) details.swapped = session.suggested.kind;
      if (['ride', 'hiit'].includes(session.kind) || number(watts)) details.watts = number(watts);
      if (session.kind === 'lift') {
        details.rounds = session.rounds;
        details.kg = Object.fromEntries(Object.entries(kg).map(([move, v]) => [move, number(v)]).filter(([, v]) => v));
      }
      if (!id) {
        // Another device, or Strava, may have logged it since this card was opened: then complete that one.
        await this.loadSessions();
        const existing = this.logged(session);
        if (existing) {
          const { strava, minutes: measured, km: distance, watts: power } = existing.details;
          details.note ??= existing.details.note;
          details.effort ??= existing.details.effort;
          if (strava) Object.assign(details, { strava, minutes: measured, km: distance, watts: power });
          return this.saveEntry({ kind: 'exercise', at: strava ? new Date(existing.at) : at, details }, { id: existing.id });   // already counted
        }
      }
      await this.cheer(date, () => this.saveEntry({ kind: 'exercise', at, details }, { id, message: `${details.name} done` }));
    },

    // Keeps the week in step when a session is saved, changed or deleted anywhere.
    trackSession(entry, gone = false) {
      if (entry.kind !== 'exercise') return;
      const list = entry.details?.slot ? 'sessionLog' : 'extraLog';
      const others = this[list].filter((e) => e.id !== entry.id);
      this[list] = gone ? others : [...others, entry].sort(byTime);
    },

    describeSession(d) {
      const { name, insteadOf } = Training.did(d);
      return {
        title: `${name}${insteadOf ? ` instead of ${insteadOf}` : ''}${d.minutes ? ` · ${d.minutes} min` : ''}`,
        tags: [
          d.extra ? 'Extra' : null,
          d.size === 'short' ? '10-minute version' : null,
          d.km ? `${d.km} km` : null,
          d.effort ? `Effort ${d.effort}` : null,
          d.watts ? `${d.watts} W` : null,
          d.strava?.heart_rate ? `${d.strava.heart_rate} bpm` : null,
          d.strava ? 'Strava' : null,
        ].filter(Boolean),
      };
    },

    // Strava -------------------------------------------------------------------

    // Leaves for Strava's own page, where you approve the connection. 'force' always shows its boxes,
    // so someone who left one unticked can still tick it.
    async connectStrava() {
      const { client_id, scope } = await Store.stravaCall('start');
      const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('strava-state', state);
      const query = new URLSearchParams({ client_id, scope, state, response_type: 'code', approval_prompt: 'force', redirect_uri: location.origin + location.pathname });
      location.href = `https://www.strava.com/oauth/authorize?${query}`;
    },

    // Strava sends you back to this page with ?code=…&state=…. Taken out of the address right away.
    takeStravaReturn() {
      const query = new URLSearchParams(location.search);
      if (!query.has('state') || !(query.has('code') || query.has('error'))) return;
      this.stravaReturn = { code: query.get('code'), state: query.get('state') };
      history.replaceState(null, '', `${location.pathname}#setup`);
    },

    // Only a visit this browser started connects by itself. Otherwise (an iPhone home-screen app
    // gets its answer in Safari) the page shows the code, to paste into the app you started from.
    async finishStrava() {
      if (!this.stravaReturn) return;
      const { code, state } = this.stravaReturn;
      const mine = state === localStorage.getItem('strava-state');
      if (code && !(mine && this.user)) return;
      localStorage.removeItem('strava-state');
      this.stravaReturn = null;
      if (code) await this.saveStravaCode(code);
      else this.showToast('Strava was not connected');
    },

    async saveStravaCode(code) {
      await Store.stravaCall('connect', { code: code.trim() });
      this.stravaCode = '';
      await this.loadTraining();
      this.showToast('Strava is connected');
      await this.syncStrava({ force: true });
    },

    async copyStravaCode() {
      await navigator.clipboard.writeText(this.stravaReturn.code);
      this.showToast('Copied. Now open Daily Log and paste it in Setup');
    },

    async disconnectStrava() {
      if (!confirm('Disconnect Strava? Sessions already filled in stay in your log.')) return;
      await Store.stravaCall('disconnect');
      this.strava = null;
      this.stravaActivities = [];
      this.stravaAsk = [];
      this.stravaSeen(0);
      this.showToast('Strava is disconnected');
    },

    stravaSeen(at) {
      this.stravaSeenAt = at;
      this.clock = Date.now();
      if (at) localStorage.setItem('strava-checked', at);
      else localStorage.removeItem('strava-checked');
    },

    // "just now", "35m ago", "3h ago", "2d ago"
    get stravaAgo() {
      const minutes = Math.max(0, Math.floor((this.clock - this.stravaSeenAt) / 60000));
      if (minutes < 1) return 'just now';
      if (minutes < 60) return `${minutes}m ago`;
      return minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
    },

    get stravaSeenText() {
      return new Date(this.stravaSeenAt).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    },

    get stravaStatus() {
      if (Training.monday(this.training.start_day) > this.today) return `Your plan starts ${this.shortDate(this.training.start_day)}, so there's nothing to fill in yet.`;
      return this.stravaNote;
    },

    // Fills in sessions from Strava: when the app loads or comes back (at most every 15 minutes), or with the button.
    // After a failure it waits 15 minutes, also when the app is loaded again: Strava may have asked us to.
    async syncStrava({ force = false } = {}) {
      if (!this.trainingOn || !this.strava || this.stravaBusy || this.sheet) return;   // an open card is left alone; closing it checks
      const start = Training.monday(this.training.start_day);
      // Nothing to fill in yet, and Strava refuses to list activities since a day that's still to come.
      if (start > Dates.key()) {
        if (force) this.showToast(`Strava is connected. Sessions fill in once your plan starts, ${this.shortDate(this.training.start_day)}`);
        return;
      }
      const last = Math.max(this.stravaCheckedAt, Number(localStorage.getItem('strava-failed')));
      if (!force && Date.now() - last < 15 * 60000) return;
      this.stravaBusy = true;
      try {
        const month = Training.monday(Dates.addDays(Dates.key(), -28));
        const since = start > month ? start : month;
        const { activities } = await Store.stravaCall('activities', { since });
        localStorage.removeItem('strava-failed');
        if (this.sheet) return;   // a card was opened meanwhile: closing it checks again
        this.stravaCheckedAt = Date.now();
        this.stravaSeen(this.stravaCheckedAt);
        this.stravaActivities = activities.filter((a) => a.day >= since && a.day >= this.training.start_day);
        const wasGood = this.isGoodWeek({ monday: Training.monday(Dates.key()) });
        const count = await this.fillFromStrava();
        const nowGood = !wasGood && this.trainingOn && this.isGoodWeek({ monday: Training.monday(Dates.key()) });
        this.stravaNote = `Last check: ${[count ? `${count} filled in` : null, this.stravaAsk.length ? 'a day with more than one activity, choose what counts' : null].filter(Boolean).join(', ') || 'nothing new'}.`;
        if (count) this.showToast((count === 1 ? '1 activity filled in from Strava' : `${count} activities filled in from Strava`) + (nowGood ? ' · That makes it a good week!' : ''));
        else if (force) this.showToast(this.stravaAsk.length ? 'You did more than one thing. Choose what counts under Training' : 'Nothing new on Strava');
      } catch (e) {
        localStorage.setItem('strava-failed', Date.now());
        if (e.code === 'not_connected') this.strava = null;
        this.stravaNote = `Still connected, but the last check failed: ${e.message}`;
        if (force || !this.strava) this.showError(e);   // in the background, the note in Setup is enough
      } finally {
        this.stravaBusy = false;
      }
    },

    // Fills in what's clear and lists the days to ask about. Returns how many activities were saved.
    async fillFromStrava() {
      await this.loadSessions();
      if (!this.training) return 0;
      const sessions = this.trainingWeeks.filter((w) => w.monday <= Dates.key()).flatMap((w) => this.sessionsOf(w));
      const options = { today: Dates.key(), ignored: this.training.strava_ignored };
      // First the ones you already added by hand as an extra.
      const known = new Set([...this.sessionLog, ...this.extraLog].flatMap((e) => Strava.ids(e)));
      let count = 0;
      for (const activity of this.stravaActivities.filter((a) => !known.has(a.id) && !options.ignored?.includes(a.id))) {
        const entry = Strava.sameExtra(activity, this.extraLog);
        if (!entry) continue;
        this.trackSession(await Store.updateEntry(entry.id, { details: { ...entry.details, ...Strava.numbers(activity) } }));
        count++;
      }
      const { fill, ask, extra } = Strava.sort(this.stravaActivities, sessions, (s) => this.logged(s), { ...options, extras: this.extraLog });
      for (const { activity, session } of fill) await this.fillSession(session, activity);
      for (const activity of extra) await this.addStravaExtra(activity);
      count += fill.length + extra.length;
      this.stravaAsk = ask;
      if (count) {
        await this.loadSessions();
        if (this.view === 'today') await this.loadDay();
      }
      return count;
    },

    async fillSession(session, activity) {
      const entry = this.logged(session);
      const numbers = Strava.numbers(activity);
      if (entry) return Store.updateEntry(entry.id, { details: { ...entry.details, ...numbers } });   // your effort and notes stay
      const details = {
        type: session.kind === 'walk' ? 'walk' : 'workout', slot: session.slot, session: session.kind, name: session.title,
        size: numbers.minutes <= 12 ? 'short' : 'full', effort: null, note: null,
        planned: { minutes: session.minutes, effort: session.effort, effortTo: session.effortTo ?? null }, ...numbers,
      };
      if (session.kind === 'hiit') Object.assign(details, { hiit: session.hiit, blocks: session.blocks ?? null });
      if (session.kind === 'lift') details.rounds = session.rounds;
      if (session.suggested) details.swapped = session.suggested.kind;
      return this.addStravaEntry(activity, details);
    },

    addStravaExtra(activity) {
      return this.addStravaEntry(activity, { type: Strava.fits(activity.sport, 'walk') ? 'walk' : 'workout', extra: true, name: activity.name, effort: null, ...Strava.numbers(activity) });
    },

    async addStravaEntry(activity, details) {
      try {
        await Store.addEntry({ kind: 'exercise', at: activity.at, day: activity.day, details });
      } catch (e) {
        if (e?.code !== '23505') throw e;   // another device was first
      }
    },

    // An extra from Strava can still become your session.
    canCount(entry) {
      return Strava.ids(entry).some((id) => this.stravaDay(entry.day).some((a) => a.id === id));
    },

    // A day's activities, without the ones you deleted here.
    stravaDay(day) {
      return this.stravaActivities.filter((a) => a.day === day && !this.training.strava_ignored?.includes(a.id));
    },

    askTitle({ day }) {
      return `${this.stravaDay(day).length} activities on ${this.weekdayOf(day, 'long')}`;
    },

    // Choosing what each activity of a day counts for.
    openStravaDay(day) {
      const picks = this.stravaAsk.find((q) => q.day === day)?.picks;
      const slotOf = (id) => (picks ? picks[id] : this.sessionLog.find((e) => Strava.ids(e).includes(id))?.details.slot) ?? '';
      this.form = { day, items: this.stravaDay(day).map((activity) => ({ activity, slot: slotOf(activity.id) })) };
      this.sheet = 'strava';
    },

    // The sessions an activity of that day can count for: all of its week, except those another day's activity filled in.
    get stravaChoices() {
      const { day } = this.form;
      const week = this.trainingWeeks.find((w) => w.monday === Training.monday(day));
      return this.sessionsOf(week).filter((s) => {
        const entry = this.logged(s);
        return s.kind !== 'free' && (!entry?.details.strava || entry.day === day);
      }).map((s) => ({ slot: s.slot, label: `${this.weekdayOf(s.day)} · ${s.title}${s.day === day ? ' (that day)' : ''}` }));
    },

    async saveStravaDay() {
      const { day, items } = this.form;
      const monday = Training.monday(day);
      await this.loadSessions();
      const picked = new Map();
      for (const { activity, slot } of items) if (slot) picked.set(slot, [...(picked.get(slot) ?? []), activity]);

      // First free the activities that move, since each can be in one entry only.
      for (const entry of this.sessionLog.filter((e) => e.details.strava && e.day === day && Training.monday(e.day) === monday)) {
        const ids = (picked.get(entry.details.slot) ?? []).map((a) => a.id).sort().join();
        if (ids === Strava.ids(entry).sort().join()) {
          picked.delete(entry.details.slot);
        } else if (entry.details.effort != null || entry.details.note) {   // what you typed stays
          const { strava, km, watts, ...details } = entry.details;
          await Store.updateEntry(entry.id, { details });
        } else {
          await Store.deleteEntry(entry.id);
        }
      }
      const chosen = [...picked.values()].flat().map((a) => a.id);
      for (const entry of this.extraLog.filter((e) => Strava.ids(e).some((id) => chosen.includes(id)))) await Store.deleteEntry(entry.id);
      await this.loadSessions();
      const sessions = this.sessionsOf(this.trainingWeeks.find((w) => w.monday === monday));
      for (const [slot, activities] of picked) await this.fillSession(sessions.find((s) => s.slot === slot), Strava.combine(activities));

      // The rest is logged as extra, so the question doesn't come back.
      const extras = new Set(this.extraLog.flatMap((e) => Strava.ids(e)));
      for (const { activity, slot } of items) {
        if (!slot && !extras.has(activity.id) && Strava.minutes(activity) >= Strava.MIN_MINUTES) await this.addStravaExtra(activity);
      }
      await this.fillFromStrava();
      if (this.view === 'today') await this.loadDay();
      this.sheet = null;
      this.showToast('Saved. Well done for moving');
    },

    async setIgnored(ids) {
      this.training = await Store.saveTraining({ start_day: this.training.start_day, strava_ignored: ids.slice(-200) });
    },

    // An activity you delete here isn't filled in again.
    async ignoreStrava(entry) {
      const ids = Strava.ids(entry);
      if (ids.length && this.training) await this.setIgnored([...(this.training.strava_ignored ?? []), ...ids]);
    },

    // Weight -------------------------------------------------------------------

    async saveWeight() {
      const kg = Number(String(this.weightInput).replace(',', '.'));
      if (!(kg >= 20 && kg <= 400)) throw new Error('Type your weight in kilos, e.g. 82.4');
      const saved = await Store.saveDay(Dates.key(), { weight_kg: Math.round(kg * 10) / 10 });
      this.weighings = [...this.weighings.filter((d) => d.day !== saved.day), saved];
      this.showToast('Weight saved');
    },

    get weightTrend() {
      return Training.weightTrend(this.weighings);
    },

    averageWeight(monday) {
      const week = this.weighings.filter((d) => Training.monday(d.day) === monday).map((d) => Number(d.weight_kg));
      return week.length ? (week.reduce((a, b) => a + b, 0) / week.length).toFixed(1) : null;
    },

    // The weekly check-in --------------------------------------------------------

    openWeekly(week) {
      const row = this.checkinFor(week.monday);
      this.form = { week, energy: row?.energy ?? null, pain: row?.pain ?? null, blocker: row?.blocker ?? '', next: row?.next ?? 'same' };
      this.sheet = 'weekly';
    },

    async saveWeekly() {
      const { week, energy, pain, blocker, next } = this.form;
      const saved = await Store.saveTrainingCheckin({ week: week.monday, energy, pain, blocker: blocker.trim() || null, next });
      this.trainingCheckins = [...this.trainingCheckins.filter((c) => c.week !== saved.week), saved];
      this.sheet = null;
      this.showToast(`Check-in saved. Next week: ${next === 'same' ? 'as planned' : `a bit ${next}`}`);
    },
  };
}
