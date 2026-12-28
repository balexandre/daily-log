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

    TRAINING_KINDS, PLAN_LENGTHS, EFFORTS, HIIT_MENU, LIFT_MOVES, EXERCISES, TRAINING_RULES,

    get trainingOn() {
      return !!this.training?.enabled;
    },

    async loadTraining() {
      this.training = await Store.training();
      if (!this.trainingOn) return;
      this.today = Dates.key();
      const from = Training.monday(this.training.start_day);
      const [entries, days, checkins] = await Promise.all([
        Store.entries(from, this.today, 'exercise'),
        Store.days(from, this.today),
        Store.trainingCheckins(),
      ]);
      this.sessionLog = entries.filter((e) => e.details?.slot);
      this.weighings = days.filter((d) => d.weight_kg != null);
      this.trainingCheckins = checkins;
      this.weightInput = this.weighings.find((d) => d.day === this.today)?.weight_kg ?? '';
      if (!this.trainingWeeks.some((w) => w.monday === this.shownWeek)) this.shownWeek = this.closestWeek(this.today).monday;
    },

    clearTraining() {
      this.training = null;
      this.trainingCheckins = [];
      this.sessionLog = [];
      this.weighings = [];
      this.shownWeek = null;
      this.weightInput = '';
    },

    // Setup ------------------------------------------------------------------

    async toggleTraining() {
      const enabled = !this.trainingOn;
      await Store.saveTraining({ enabled, start_day: this.training?.start_day ?? Dates.key() });
      await this.loadTraining();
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
      return Training.sessions(week, { next, midweek: this.training.midweek }).map((s) => (s.day < this.training.start_day
        ? { slot: s.slot, day: s.day, kind: 'free', title: 'Before you start', core: false } : s));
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
        id: entry.id, session, size: d.size, hiit: d.hiit ?? null, minutes: d.minutes ?? '', effort: d.effort ?? null, watts: d.watts ?? '',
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

    get formMoves() {
      const s = this.formSession;
      const moves = s?.kind === 'lift' ? LIFT_MOVES : s?.kind === 'hiit' ? HIIT_MENU.find((h) => h.id === s.hiit).moves ?? [] : [];
      return s?.kind === 'lift' && this.form.size === 'short' ? moves.slice(0, 3) : moves;
    },

    get formPlan() {
      const s = this.formSession;
      if (!s) return {};
      if (this.form.size === 'short') {
        return { minutes: 10, effort: s.kind === 'hiit' ? Math.min(7, s.effort) : s.effort, effortTo: null };
      }
      return { minutes: s.minutes, effort: s.effort, effortTo: s.effortTo ?? null };
    },

    // What to do, step by step.
    get formSteps() {
      const s = this.formSession;
      const short = this.form.size === 'short';
      if (!s) return [];
      switch (s.kind) {
        case 'walk': return short ? ['Walk 5 minutes out, 5 minutes back.'] : ['Put your audiobook on.', 'Walk at a pace where you can chat.', 'Short on time? Turn around earlier, it still counts.'];
        case 'ride': return short ? ['2 min easy, 7 min steady, 1 min easy.'] : ['3 min easy to warm up.', `${s.minutes - 6} min steady: full sentences, but you feel warm.`, '3 min very easy to finish.'];
        case 'lift': return short
          ? ['1 round of the first three moves.', 'Stop each set when you could still do 4 more.']
          : ['4 min of marching and arm circles to warm up.', `${s.rounds} ${s.rounds === 1 ? 'round' : 'rounds'} of all ${LIFT_MOVES.length} moves, 1 min rest between moves.`, 'Stop each set when you could still do 4 more.'];
        case 'hiit': return short
          ? ['3 min easy.', '4 × 30 s hard, 30 s easy.', '3 min easy.']
          : ['6 min easy to warm up.', `${Training.hiitHow(s)}.`, '5 min very easy to finish.'];
        default: return [];
      }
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
      if (session.kind === 'walk') details.km = number(km);
      if (session.kind === 'hiit') Object.assign(details, { hiit, blocks: session.blocks ?? null });
      if (['ride', 'hiit'].includes(session.kind)) details.watts = number(watts);
      if (session.kind === 'lift') {
        details.rounds = session.rounds;
        details.kg = Object.fromEntries(Object.entries(kg).map(([move, v]) => [move, number(v)]).filter(([, v]) => v));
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
        ].filter(Boolean),
      };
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
