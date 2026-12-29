// The optional Training part on screen: adds its state and buttons to the component in app.js.

// Joins two components without running their getters (a plain {...spread} would).
const withTraining = (component) => Object.defineProperties(component, Object.getOwnPropertyDescriptors(trainingPart()));

function trainingPart() {
  return {
    training: null,          // your settings row; null until you first turn Training on
    trainingCheckins: [],
    sessionLog: [],          // logged sessions, from week 1 until today
    weighings: [],           // days with a weight
    shownWeek: null,         // the Monday of the week on the Training screen
    weightInput: '',
    strava: undefined,       // { athlete_name… } when connected, null when not, undefined when the database can't do it yet
    stravaLeft: [],          // recent activities that fit no session
    stravaCode: '',          // pasted by hand, when Strava came back in another browser
    stravaReturn: null,      // the code Strava sent back to this page
    stravaBusy: false,
    stravaNote: '',          // how the last check went, shown on the card

    TRAINING_KINDS, PLAN_LENGTHS, SESSION_DAYS, EFFORTS, HIIT_MENU, HIIT_PLACES, LIFT_MOVES, EXERCISES, TRAINING_RULES,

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
    },

    clearTraining() {
      this.training = null;
      this.trainingCheckins = [];
      this.sessionLog = [];
      this.weighings = [];
      this.shownWeek = null;
      this.weightInput = '';
      this.strava = undefined;
      this.stravaLeft = [];
      this.stravaCode = '';
      this.stravaNote = '';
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
      return Training.sessions(week, { days: this.sessionDays, midweek: this.training.midweek })
        .filter((s) => s.core).map((s) => `${this.weekdayOf(s.day)} ${s.kind === 'hiit' ? 'HIIT' : TRAINING_KINDS[s.kind].label.toLowerCase()}`).join(' · ');
    },

    async setMidweek(midweek) {
      await Store.saveTraining({ start_day: this.training.start_day, midweek });
      await this.loadTraining();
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

    sessionsOf(week) {
      if (!week || week.type === 'pause') return [];
      const next = this.checkinFor(Dates.addDays(week.monday, -7))?.next;
      // Days of week 1 before the plan starts have nothing planned and don't count.
      return Training.sessions(week, { next, midweek: this.training.midweek, days: Training.daysFor(this.training.days_history, week.monday) }).map((s) => {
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
      return [plan.label, plan.changed && `A bit ${plan.changed}, as you chose in the check-in`, plan.note].filter(Boolean).join('. ');
    },

    // Planned against done, for the numbers above the week.
    weekStats(week) {
      const sessions = this.sessionsOf(week);
      const minutes = (list) => list.reduce((sum, m) => sum + (m ?? 0), 0);
      const core = sessions.filter((s) => s.core);
      return {
        core: core.filter((s) => this.logged(s)).length,
        coreTotal: core.length,
        planned: minutes(core.map((s) => s.minutes)),
        done: minutes(core.map((s) => this.logged(s)?.details.minutes)),
        walksTotal: sessions.filter((s) => s.kind === 'walk').length,
        walks: sessions.filter((s) => s.kind === 'walk' && this.logged(s)).length,
      };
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
      const planned = this.sessionsOf(week).find((s) => s.slot === d.slot && s.kind === d.session);
      // What it was when you logged it, also if the plan has changed since.
      const session = { slot: d.slot, day: entry.day, kind: d.session, title: d.name, rounds: d.rounds, blocks: d.blocks, ...planned, ...d.planned };
      this.form = {
        id: entry.id, session, size: d.size, hiit: d.hiit ?? null, strava: d.strava ?? null, minutes: d.minutes ?? '', effort: d.effort ?? null, watts: d.watts ?? '',
        km: d.km ?? '', kg: { ...d.kg }, date: entry.day, time: Dates.hhmm(entry.at), locked: false, note: d.note ?? '',
      };
      this.sheet = 'session';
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
      if (['ride', 'hiit'].includes(session.kind)) details.watts = number(watts);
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
          return this.saveEntry({ kind: 'exercise', at: strava ? new Date(existing.at) : at, details }, { id: existing.id });
        }
      }
      await this.saveEntry({ kind: 'exercise', at, details }, { id, message: `${details.name} done` });
    },

    // Keeps the week in step when a session is saved, changed or deleted anywhere.
    trackSession(entry, gone = false) {
      if (!entry.details?.slot) return;
      const others = this.sessionLog.filter((e) => e.id !== entry.id);
      this.sessionLog = gone ? others : [...others, entry].sort(byTime);
    },

    describeSession(d) {
      return {
        title: `${d.name}${d.minutes ? ` · ${d.minutes} min` : ''}`,
        tags: [
          d.size === 'short' ? '10-minute version' : null,
          d.km ? `${d.km} km` : null,
          d.effort ? `Effort ${d.effort}` : null,
          d.watts ? `${d.watts} W` : null,
          d.strava?.heart_rate ? `${d.strava.heart_rate} bpm` : null,
          d.strava ? 'Strava' : null,
        ].filter(Boolean),
      };
    },

    // What's in the week's row under the title: the plan, or what you did when Strava filled it in.
    rowText(session) {
      const d = this.logged(session)?.details;
      if (!d?.strava) return Training.facts(session);
      return [`${d.minutes} min`, d.km && `${d.km} km`, d.watts && `${d.watts} W`, d.effort ? `effort ${d.effort}` : 'tap to add your effort'].filter(Boolean).join(' · ');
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
      this.stravaLeft = [];
      this.showToast('Strava is disconnected');
    },

    get stravaStatus() {
      if (Training.monday(this.training.start_day) > this.today) return `Your plan starts ${this.shortDate(this.training.start_day)}, so there's nothing to fill in yet.`;
      return this.stravaNote;
    },

    // Fills in sessions from Strava: when the app opens (at most every 15 minutes), or with the button.
    async syncStrava({ force = false } = {}) {
      if (!this.trainingOn || !this.strava || this.stravaBusy || this.sheet) return;   // an open card is left alone; closing it checks
      const start = Training.monday(this.training.start_day);
      // Nothing to fill in yet, and Strava refuses to list activities since a day that's still to come.
      if (start > Dates.key()) {
        if (force) this.showToast(`Strava is connected. Sessions fill in once your plan starts, ${this.shortDate(this.training.start_day)}`);
        return;
      }
      if (!force && Date.now() - Number(localStorage.getItem('strava-checked')) < 15 * 60000) return;
      this.stravaBusy = true;
      try {
        const month = Training.monday(Dates.addDays(Dates.key(), -28));
        const since = start > month ? start : month;
        localStorage.setItem('strava-checked', Date.now());   // also when it fails: Strava may ask us to wait
        const { activities } = await Store.stravaCall('activities', { since });
        if (this.sheet) return localStorage.removeItem('strava-checked');   // a card was opened meanwhile
        const count = await this.fillFromStrava(activities.filter((a) => a.day >= since && a.day >= this.training.start_day));
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        this.stravaNote = `Checked at ${time}: ${count ? `${count} filled in` : 'nothing new'}.`;
        if (count) this.showToast(count === 1 ? '1 session filled in from Strava' : `${count} sessions filled in from Strava`);
        else if (force) this.showToast('Nothing new on Strava');
      } catch (e) {
        if (e.code === 'not_connected') this.strava = null;
        this.stravaNote = `Still connected, but the last check failed: ${e.message}`;
        if (force || !this.strava) this.showError(e);   // in the background, the note in Setup is enough
      } finally {
        this.stravaBusy = false;
      }
    },

    async fillFromStrava(activities) {
      await this.loadSessions();
      const known = new Set([...this.sessionLog.map((e) => e.details.strava?.id), ...(this.training.strava_ignored ?? [])]);
      const news = activities.filter((a) => !known.has(a.id));
      const sessions = this.trainingWeeks.filter((w) => w.monday <= Dates.key()).flatMap((w) => this.sessionsOf(w));
      const pairs = Strava.match(news, sessions, (s) => this.logged(s), Dates.key());
      for (const { activity, session } of pairs) {
        const entry = this.logged(session);
        const numbers = Strava.numbers(activity, entry?.details.session ?? session.kind);
        const size = numbers.minutes <= 12 ? 'short' : 'full';
        if (entry?.details.strava) {   // a longer activity takes over: nothing of the first one stays
          const { km, watts, ...rest } = entry.details;
          await Store.updateEntry(entry.id, { at: activity.at, day: activity.day, details: { ...rest, size, ...numbers } });
          continue;
        }
        if (entry) {
          await Store.updateEntry(entry.id, { details: { ...entry.details, ...numbers } });   // your effort and notes stay
          continue;
        }
        const details = {
          type: session.kind === 'walk' ? 'walk' : 'workout', slot: session.slot, session: session.kind, name: session.title,
          size, effort: null, note: null,
          planned: { minutes: session.minutes, effort: session.effort, effortTo: session.effortTo ?? null }, ...numbers,
        };
        if (session.kind === 'hiit') Object.assign(details, { hiit: session.hiit, blocks: session.blocks ?? null });
        if (session.kind === 'lift') details.rounds = session.rounds;
        try {
          await Store.addEntry({ kind: 'exercise', at: activity.at, day: activity.day, details });
        } catch (e) {
          if (e?.code !== '23505') throw e;   // another device was first
        }
      }
      const used = new Set(pairs.map((p) => p.activity.id));
      this.stravaLeft = news.filter((a) => !used.has(a.id));
      if (pairs.length) {
        await this.loadSessions();
        if (this.view === 'today') await this.loadDay();
      }
      return pairs.length;
    },

    // An activity you delete here isn't filled in again.
    async ignoreStrava(entry) {
      const id = entry.details?.strava?.id;
      if (!id || !this.training) return;
      const strava_ignored = [...(this.training.strava_ignored ?? []), id].slice(-200);
      this.training = await Store.saveTraining({ start_day: this.training.start_day, strava_ignored });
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
