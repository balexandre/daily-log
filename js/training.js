// The optional Training part: the 12-week plan, which week you're in, and the effort scale.
// Only plain functions and data here; training-ui.js puts it on screen.

// What kind of day it is. `color` is a Tailwind colour from index.html; the icon says it without colour.
const TRAINING_KINDS = {
  walk: { label: 'Walk', color: 'walk', icon: '<circle cx="13" cy="4" r="1.8"/><path d="M13 8l-2 6 3 3 1 5M11 14l-3 7M13 8l-4 2-1 3M13 8l2 3 3 1"/>' },
  ride: { label: 'Ride', color: 'ride', icon: '<circle cx="6" cy="16.5" r="3.8"/><circle cx="18" cy="16.5" r="3.8"/><path d="M6 16.5L9.5 9h6l2.5 7.5M9.5 9l3 7.5 3-7.5M8 7h3M15.5 9l-.5-3h2.5"/>' },
  lift: { label: 'Strength', color: 'lift', icon: '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>' },
  row: { label: 'Row', color: 'row', icon: '<circle cx="9" cy="5" r="1.8"/><path d="M8.5 9L7 15.5l5-3 3.5 4M8.5 9.5l5 1.5 6.5-3M3 19.5h18"/>' },
  run: { label: 'Run', color: 'run', icon: '<circle cx="15" cy="4" r="1.8"/><path d="M13 8l-3 5 4 2.5-1.5 5.5M10 13l-2 4H4M13 8l-4 .5L7 11M13 8l2.5 3.5H19"/>' },
  swim: { label: 'Swim', color: 'other', icon: '<path d="M3 15c2 0 2 1.5 4.5 1.5S10 15 12 15s2.5 1.5 4.5 1.5S19 15 21 15M3 19.5c2 0 2 1.5 4.5 1.5S10 19.5 12 19.5s2.5 1.5 4.5 1.5S19 19.5 21 19.5M6 12l6-4-3-3M12 8l3 4"/><circle cx="18" cy="9" r="1.8"/>' },
  other: { label: 'Something else', color: 'other', icon: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>' },
  hiit: { label: 'HIIT', color: 'hiit', icon: '<path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z"/>' },
  free: { label: 'Free', color: 'free', icon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>' },
};

// Effort 1–10, by how it feels. The colours are light enough for dark text in both themes.
const EFFORTS = [
  { n: 1, color: '#C9D3E0', name: 'Resting', talk: 'You could sing', hold: 'All day' },
  { n: 2, color: '#B5D3E8', name: 'Very easy', talk: 'Talking is no work at all', hold: 'All day' },
  { n: 3, color: '#9FDDC0', name: 'Easy', talk: 'A normal conversation', hold: 'Hours' },
  { n: 4, color: '#84D08F', name: 'Comfortable', talk: 'Conversation, with deeper breaths', hold: 'A couple of hours' },
  { n: 5, color: '#CFE07A', name: 'Steady', talk: 'Full sentences, but you feel warm', hold: 'An hour or more' },
  { n: 6, color: '#F3DD63', name: 'Working', talk: 'Short sentences', hold: 'About an hour' },
  { n: 7, color: '#FBBF4B', name: 'Hard', talk: 'A few words at a time', hold: '10–20 minutes' },
  { n: 8, color: '#F89A45', name: 'Very hard', talk: 'One or two words', hold: 'A few minutes' },
  { n: 9, color: '#F0744A', name: 'Almost all', talk: 'No talking', hold: 'About a minute' },
  { n: 10, color: '#E85555', name: 'Everything', talk: 'Nothing left', hold: 'Seconds. Not used in this plan' },
];

// The HIIT menu: on the bike, or with exercises and no bike. `main(e)` gives the hard part as
// [minutes, effort] pieces, e being the target effort. `parts(e)` says the same in words: what to
// repeat, as [how long, effort, what to do], and `title` how often.
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i)).flat();
const blocks = (n, rest, make) => times(n, (i) => [...(i ? [[rest, 2]] : []), ...make()]);
const PUSH = 'Heavier gear or faster legs';
const SPIN = 'Light gear, keep the legs turning';
const MOVE = 'Do the move, quick but tidy';
const REST = 'Rest, and get ready for the next move';
const HIIT_MENU = [
  { id: 1, place: 'bike', name: 'One-minutes', short: '8 × 1 min hard', title: '8 times:', parts: (e) => [['1 min', e, PUSH], ['1 min', 3, SPIN]], main: (e) => times(8, () => [[1, e], [1, 3]]) },
  { id: 2, place: 'bike', name: '30/30', short: '30 s hard, 30 s easy', title: '6 times is one block. Do {blocks} blocks, with 3 min easy between them:', parts: (e) => [['30 s', e, PUSH], ['30 s', 3, SPIN]], main: (e, n = 2) => blocks(n, 3, () => times(6, () => [[0.5, e], [0.5, 3]])) },
  { id: 3, place: 'bike', name: 'Pyramid', short: '1, 2, 3, 2, 1 min hard', title: 'Five hard parts: 1, 2, 3, 2 and 1 min. After each one, go easy for just as long:', parts: (e) => [['1–3 min', e, PUSH], ['Same', 3, SPIN]], main: (e) => [1, 2, 3, 2, 1].flatMap((m) => [[m, e], [m, 3]]) },
  { id: 4, place: 'bike', name: 'Hills', short: '5 × 2 min climbing', title: '5 times:', parts: (e) => [['2 min', e, 'Heavy gear, slow legs, seated, like climbing a hill'], ['2 min', 3, SPIN]], main: (e) => times(5, () => [[2, e], [2, 3]]) },
  { id: 5, place: 'bike', name: 'Music', short: 'Hard in every chorus', title: 'About 18 min of your favourite songs. The chart is an example:', parts: (e) => [['Chorus', e, PUSH], ['The rest', 3, SPIN]], main: (e) => times(5, () => [[2.5, 3], [1, e]]) },
  { id: 7, place: 'bike', name: '40/20', short: '40 s hard, 20 s easy', title: '8 times is one block. Do 2 blocks, with 4 min easy between them:', parts: (e) => [['40 s', e, PUSH], ['20 s', 3, SPIN]], main: (e) => blocks(2, 4, () => times(8, () => [[40 / 60, e], [20 / 60, 3]])) },
  { id: 8, place: 'bike', name: 'Over-unders', short: 'Switch effort every minute', title: '3 times is one block. Do 3 blocks, with 3 min easy between them:', parts: (e) => [['1 min', e - 2, 'A pace you could keep up'], ['1 min', e, PUSH]], main: (e) => blocks(3, 3, () => times(3, () => [[1, e - 2], [1, e]])) },
  { id: 6, place: 'floor', name: 'Strong legs', short: '5 moves, 3 rounds', moves: ['squat', 'stepup', 'march', 'sidestep', 'bridge'], title: 'All 5 moves is one round. Do 3 rounds:', parts: (e) => [['40 s', e, MOVE], ['20 s', 2, REST]], main: (e) => times(15, () => [[40 / 60, e], [20 / 60, 2]]) },
  { id: 9, place: 'floor', name: 'Boxer', short: '4 moves, 4 rounds', moves: ['punch', 'squat', 'march', 'sidestep'], title: 'All 4 moves is one round. Do 4 rounds:', parts: (e) => [['40 s', e, MOVE], ['20 s', 2, REST]], main: (e) => times(16, () => [[40 / 60, e], [20 / 60, 2]]) },
  { id: 10, place: 'floor', name: 'Quick feet', short: '4 moves, 5 fast rounds', moves: ['kneecross', 'lunge', 'sidestep', 'punch'], title: 'All 4 moves is one round. Do 5 rounds:', parts: (e) => [['30 s', e, MOVE], ['20 s', 2, REST]], main: (e) => times(20, () => [[0.5, e], [20 / 60, 2]]) },
];
const HIIT_PLACES = { bike: 'On the bike', floor: 'Exercises' };

const WARMUP_MOVES = ['march', 'armcircle', 'hinge', 'legswing'];
const STRETCHES = {   // about 1 minute each
  ride: ['quad', 'hamstring', 'calf', 'hipflexor', 'figure4'],
  hiit: ['quad', 'hamstring', 'calf', 'hipflexor', 'figure4'],
  lift: ['chest', 'hamstring', 'hipflexor', 'kneehug'],
  walk: ['calf', 'hamstring'],
  row: ['hamstring', 'hipflexor', 'kneehug', 'chest'],
  run: ['calf', 'quad', 'hamstring', 'hipflexor'],
  swim: ['chest', 'hamstring'],
  other: ['calf', 'hamstring'],
};

// What you can train with. Each one changes what the plan suggests; on the day you can still pick anything.
const GEAR = {
  bike: { label: 'Indoor bike', does: 'Rides, and HIIT on the bike', icon: TRAINING_KINDS.ride.icon },
  road: { label: 'Outdoor bike', does: 'Rides, outside when it’s dry', icon: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>' },
  rower: { label: 'Rowing machine', does: 'Some sessions become rowing', icon: TRAINING_KINDS.row.icon },
  shoes: { label: 'Running shoes', does: 'Some sessions become easy runs', icon: TRAINING_KINDS.run.icon },
  dumbbells: { label: 'Dumbbells', does: 'Rows, presses and heavier squats', icon: TRAINING_KINDS.lift.icon },
  band: { label: 'Elastic band', does: 'Rows and presses with the band', icon: '<ellipse cx="12" cy="12" rx="9" ry="5"/><ellipse cx="12" cy="12" rx="6" ry="2.5"/>' },
  box: { label: 'Sturdy box or step', does: 'Step-ups, no jumping', icon: '<path d="M4 20v-6h6V8h10v12zM4 14h6v6M10 14v6"/>' },
};
const DEFAULT_GEAR = ['bike', 'dumbbells', 'box'];   // before you answered

// The six strength moves: legs, pull, bottom, push, one leg, belly. With dumbbells and a band, they take turns.
const liftMoves = (gear, n = 1) => {
  const has = (id) => gear.includes(id);
  const band = has('band') && (!has('dumbbells') || n % 2 === 0);
  return ['squat', band ? 'bandrow' : has('dumbbells') ? 'row' : 'backlift', 'bridge', band ? 'bandpress' : has('dumbbells') ? 'press' : 'wallpush', has('box') ? 'stepup' : 'lunge', 'deadbug'];
};

// ride: minutes · rounds: weights · hiit: menu id · effort (to): HIIT target · extra: optional Sunday ride
const TRAINING_PLAN = [
  { ride: 20, rounds: 1, hiit: 1, effort: 7, extra: 0 },
  { ride: 25, rounds: 2, hiit: 6, effort: 7, extra: 0 },
  { ride: 30, rounds: 2, hiit: 3, effort: 8, extra: 0 },
  { ride: 25, rounds: 1, hiit: 9, effort: 7, extra: 0, label: 'Easy week' },
  { ride: 30, rounds: 2, hiit: 4, effort: 8, extra: 45 },
  { ride: 35, rounds: 3, hiit: 10, effort: 8, extra: 45 },
  { ride: 40, rounds: 3, hiit: 7, effort: 8, effortTo: 9, extra: 50 },
  { ride: 30, rounds: 2, hiit: 5, effort: 7, extra: 0, label: 'Easy week', pick: true },
  { ride: 40, rounds: 3, hiit: 8, effort: 8, extra: 60 },
  { ride: 45, rounds: 3, hiit: 6, effort: 8, effortTo: 9, extra: 60 },
  { ride: 45, rounds: 3, hiit: 2, blocks: 3, effort: 8, effortTo: 9, extra: 60 },
  { ride: 30, rounds: 2, hiit: 1, effort: 7, extra: 0, label: 'Easy finish', note: 'Same HIIT as week 1 at the same effort: compare your watts.', noteNeeds: 'bike' },
];
const COMEBACK = { ride: 20, rounds: 1, hiit: 1, effort: 6, extra: 0, label: 'Easy week back' };

const SLOTS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
// Which days have a session that counts, by how many days a week you want.
const SESSION_DAYS = { 2: ['tue', 'sat'], 3: ['tue', 'wed', 'sat'], 4: ['tue', 'wed', 'fri', 'sat'], 5: ['tue', 'wed', 'fri', 'sat', 'sun'] };
const DEFAULT_DAYS = 3;

const TRAINING_RULES = [
  ['Bad day? Do 10 minutes.', 'It counts fully.'],
  ['The plan is a suggestion.', 'Not in the mood? Open the day and pick something else. It counts just as much.'],
  ['Two missed in a row?', 'The next one is the 10-minute version.'],
  ['Sick, injured or away?', 'Pause the week. You come back with an easy week, then carry on where you stopped.'],
  ['Two make a good week.', 'Any two activities of about 10 minutes or more. Pausing a week doesn’t break your row.'],
  ['No catching up.', 'Something extra and easy is fine, a second hard session is not.'],
  ['Success is sessions done,', 'not kilos.'],
];

// What you can do instead of a session, or on top of the plan: every kind but a free day.
const ACTIVITY_KINDS = ['walk', 'run', 'ride', 'row', 'lift', 'hiit', 'swim', 'other'];
const ACTIVITIES = ACTIVITY_KINDS.map((kind) => TRAINING_KINDS[kind].label);

// The lengths to choose from: each one ends with an easy week.
const PLAN_LENGTHS = [4, 8, 12];

const Training = {

  monday(key) {
    return Dates.addDays(key, -((Dates.parse(key).getDay() + 6) % 7));
  },

  // Every calendar week of the plan, in order, from the week `start` is in. A paused week moves the rest along, and the
  // week after a pause is an easy one before the plan carries on.
  weeks(start, paused = [], length = TRAINING_PLAN.length) {
    const off = new Set(paused);
    const list = [];
    let n = 1;
    let back = false;
    for (let monday = this.monday(start); n <= length && list.length < 200; monday = Dates.addDays(monday, 7)) {
      if (off.has(monday)) {
        list.push({ monday, type: 'pause', n });
        back = true;
      } else if (back) {
        list.push({ monday, type: 'comeback', n });
        back = false;
      } else {
        list.push({ monday, type: 'plan', n: n++ });
      }
    }
    return list;
  },

  // The week's numbers, after what last Sunday's check-in asked for.
  numbers(week, next = 'same') {
    const base = week.type === 'comeback' ? COMEBACK : TRAINING_PLAN[week.n - 1];
    const five = (m) => Math.round(m / 5) * 5;
    if (next === 'easier') {
      const effort = Math.max(5, base.effort - 1);
      return { ...base, ride: Math.max(10, five(base.ride * 0.8)), rounds: Math.max(1, base.rounds - 1), effort, effortTo: null, extra: five(base.extra * 0.8), changed: next };
    }
    if (next === 'harder' && week.type === 'plan') {
      return { ...base, ride: base.ride + 5, rounds: Math.min(3, base.rounds + 1), extra: base.extra && base.extra + 10, changed: next };
    }
    return { ...base };
  },

  // How many days a week you chose, for the week starting on `monday`. A change counts from its own week on.
  daysFor(history, monday) {
    const list = [...(history ?? [])].sort((a, b) => a.from.localeCompare(b.from));
    const days = (list.findLast((h) => h.from <= monday) ?? list[0])?.days;
    return SESSION_DAYS[days] ? days : DEFAULT_DAYS;
  },

  // A session of any kind, as long and as hard as the week's numbers say, with the gear you have.
  activity(kind, p, minutes = p.ride) {
    const { gear = DEFAULT_GEAR, n = 1 } = p;
    const hiit = gear.includes('bike') ? p.hiit : this.hiit(p.hiit).place === 'floor' ? p.hiit : this.hiitFor('floor', n);
    const session = {
      walk: { title: '5 km walk', km: 5, minutes: 60, effort: 3 },
      run: { title: 'Easy run', minutes: Math.min(30, minutes), effort: 5 },
      ride: { title: 'Steady ride', minutes, effort: 5, outside: gear.includes('road') && (gear.includes('bike') ? 'maybe' : 'always') },
      row: { title: 'Steady row', minutes: Math.min(30, minutes), effort: 5 },   // the whole body works, so never longer than 30
      lift: { title: 'Strength', rounds: p.rounds, minutes: 5 + p.rounds * 10, effort: 5, moves: liftMoves(gear, n), loaded: gear.includes('dumbbells') },
      hiit: { title: 'HIIT', box: gear.includes('box'), hiit, blocks: p.blocks, pick: p.pick, effort: p.effort, effortTo: p.effortTo },
      swim: { title: 'Easy swim', minutes: Math.min(30, minutes), effort: 5 },
      other: { title: 'Something else', minutes: 20, effort: 5 },
    }[kind];
    if (kind === 'hiit') {
      session.title = `HIIT · ${this.hiit(hiit).name}`;
      session.minutes = this.total(this.segments({ kind, ...session }));
    }
    return { kind, ...session };
  },

  // The seven days of a week: what to do, for how long, how hard. `swaps` has what you picked instead, by day;
  // such a session keeps what the plan said as `suggested`. `gear` decides the kinds: the steady sessions are rides, rowing or
  // runs, the first one you can do being the main one and the others taking turns. With none of those they're brisk walks.
  sessions(week, { next = 'same', midweek = 'lift', days = DEFAULT_DAYS, gear = DEFAULT_GEAR, swaps = {} } = {}) {
    const p = { ...this.numbers(week, next), gear, n: week.n };
    const [main = null, ...others] = [(gear.includes('bike') || gear.includes('road')) && 'ride', gear.includes('rower') && 'row', gear.includes('shoes') && 'run'].filter(Boolean);
    const other = others[week.n % others.length] ?? main;
    const walk = this.activity('walk', p);
    const steady = (kind, minutes) => (kind ? this.activity(kind, p, minutes) : { kind: 'walk', title: 'Brisk walk', minutes, effort: 4 });
    const strength = midweek === 'ride' ? steady(main, p.ride) : this.activity('lift', p);
    const free = { kind: 'free', title: 'Free, or a session you moved' };
    const plans = {
      mon: walk,
      // With two days a week, rides and weights take turns.
      // So do the kinds of steady session when there's only one of them a week.
      tue: days === 2 && week.n % 2 === 0 ? strength : steady(days <= 3 && week.n % 4 > 1 ? other : main, p.ride),
      wed: strength,
      thu: walk,
      fri: days === 5 ? strength : steady(other, p.ride),
      sat: this.activity('hiit', p),
      sun: days === 5 ? steady(other, p.extra || p.ride) : p.extra ? ((s) => ({ ...s, title: `${s.title} (optional)` }))(steady(main, p.extra)) : { kind: 'free', title: 'Rest and check-in' },
    };
    return SLOTS.map((slot, i) => {
      const core = SESSION_DAYS[days].includes(slot);
      const plan = !core && ['tue', 'wed', 'fri', 'sat'].includes(slot) ? free : plans[slot];
      const day = Dates.addDays(week.monday, i);
      const pick = plan.kind !== 'free' && ACTIVITY_KINDS.includes(swaps?.[day]) && swaps[day] !== plan.kind ? swaps[day] : null;
      const s = pick ? { ...this.activity(pick, p), suggested: { kind: plan.kind, title: plan.title } } : plan;
      return { slot, day, core, ...s, n: week.n };
    });
  },

  // What a logged entry really was: its kind, its name, and the kind it came in place of (or null).
  did(details) {
    const d = details;
    const other = d.session ? Strava.instead(d) : null;
    const named = (name) => ACTIVITY_KINDS.find((k) => k === name || TRAINING_KINDS[k].label === name) ?? (name === 'Weights' ? 'lift' : 'other');
    const kind = d.session && !other ? d.session : d.strava ? Strava.kind(d.strava.sport) : named(other ?? d.name ?? d.type);
    const from = d.session ? d.swapped ?? d.session : kind;
    return { kind, name: other ?? d.name ?? capitalize(d.type ?? 'Exercise'), insteadOf: from === kind ? null : TRAINING_KINDS[from].label };
  },

  hiit(id) {
    return HIIT_MENU.find((h) => h.id === id);
  },

  // Another HIIT for the other place, a different one each week.
  hiitFor(place, week = 1) {
    const list = HIIT_MENU.filter((h) => h.place === place);
    return list[(week - 1) % list.length].id;
  },

  // A session from start to finish: every phase says when, how hard, and exactly what to do.
  // `outside` phases (before getting on the bike, stretching) come on top of the session's minutes.
  phases(session, short = false) {
    const list = [];
    const add = (name, minutes, effort, text, more = {}) => list.push({ name, minutes, effort, text, moves: [], ...more });
    const stretch = (outside = true) => {
      const moves = STRETCHES[session.kind].slice(0, short ? 2 : undefined);
      add('Stretch', moves.length, 1, 'Slowly, without bouncing. It may pull a little, never hurt.', { moves, outside });
    };
    if (session.kind === 'walk') {
      add('Walk', short ? 10 : session.minutes, session.effort, short ? '5 minutes out, 5 minutes back.' : session.effort > 3 ? 'Fast enough to feel warm and breathe a bit deeper. You can still chat.' : 'With your audiobook, at a pace where you can chat. Short on time? Turn around earlier, it still counts.');
      stretch();
    } else if (session.kind === 'ride') {
      if (!short) add('Before you get on', 2, 2, 'Wake up your hips.', { moves: ['legswing', 'hinge'], outside: true });
      add('Warm up on the bike', short ? 2 : 3, 3, 'Light gear, easy legs.');
      add('Ride steady', short ? 7 : session.minutes - 6, session.effort, `A gear where you still speak in full sentences, but feel warm.${{ maybe: ' Dry and mild today? Go outside, it counts the same.', always: ' Rain or ice? Pick something else for today.' }[session.outside] ?? ''}`);
      add('Cool down on the bike', short ? 1 : 3, short ? 3 : 2, 'Light gear, let your breathing calm down.');
      stretch();
    } else if (session.kind === 'row') {
      if (!short) add('Before you sit down', 2, 2, 'Wake up your hips.', { moves: ['legswing', 'hinge'], outside: true });
      add('Warm up on the rower', short ? 2 : 3, 3, 'Light strokes, about 18 a minute. This is one stroke:', { moves: ['erg'] });
      add('Row steady', short ? 7 : session.minutes - 6, session.effort, '20 to 24 strokes a minute, damper between 3 and 5. Push hard with your legs and come back slowly. You can still speak in full sentences.');
      add('Cool down on the rower', short ? 1 : 3, short ? 3 : 2, 'Light strokes, let your breathing calm down.');
      stretch();
    } else if (session.kind === 'run') {
      add('Warm up, walking', short ? 2 : 3, 3, 'Walk, a bit faster every minute.');
      add('Run easily', short ? 7 : session.minutes - 6, session.effort, 'Slow enough to speak in full sentences. Walk a minute whenever you need it, it still counts.');
      add('Cool down, walking', short ? 1 : 3, short ? 3 : 2, 'Walk, let your breathing calm down.');
      stretch();
    } else if (session.kind === 'swim') {
      add('Swim', short ? 10 : session.minutes, session.effort, 'Any stroke. Start slowly and rest at the wall whenever you like.');
      stretch();
    } else if (session.kind === 'other') {
      add('Your choice', short ? 10 : session.minutes, session.effort, 'Anything that gets you moving: football, yoga, dancing, a hike, work in the garden.');
      stretch();
    } else if (session.kind === 'lift') {
      add('Warm up', short ? 3 : 4, 3, 'One minute of each, slowly and easily.', { moves: WARMUP_MOVES.slice(0, short ? 3 : 4) });
      const moves = session.moves ?? liftMoves(DEFAULT_GEAR);
      add('Strength', short ? 7 : session.minutes - 4, session.effort, `${short || session.rounds === 1 ? 'Go through the moves once' : `Go through all the moves, ${session.rounds} times in total`}. Rest 1 minute between moves. Stop each one when you could still do 4 more.`, { moves: short ? moves.slice(0, 3) : moves, full: true });
      stretch();
    } else if (session.kind === 'hiit') {
      const menu = { ...this.hiit(session.hiit) };
      if (session.box === false) menu.moves = menu.moves?.map((m) => (m === 'stepup' ? 'lunge' : m));
      const bike = menu.place === 'bike';
      const effort = short ? Math.min(7, session.effort) : session.effort;
      const main = short
        ? { title: bike ? '4 times:' : 'One time each:', parts: bike ? [['30 s', effort, PUSH], ['30 s', 3, SPIN]] : [['30 s', effort, MOVE], ['30 s', 2, REST]], moves: times(4, (i) => (menu.moves ? [menu.moves[i]] : [])) }
        : { title: menu.title.replace('{blocks}', session.blocks ?? 2), parts: menu.parts(effort), moves: menu.moves ?? [] };
      if (bike) {
        if (!short) add('Before you get on', 2, 2, 'Wake up your hips.', { moves: ['legswing', 'hinge'], outside: true });
        add('Warm up on the bike', short ? 3 : 6, 3, short ? 'Light gear, easy legs.' : 'Start in a light gear. In the last 2 minutes, let your legs turn a bit faster.');
      } else {
        add('Warm up', short ? 3 : 6, 3, 'One minute of each, slowly and easily.', { moves: short ? WARMUP_MOVES.slice(0, 3) : [...WARMUP_MOVES, 'sidestep', 'squat'] });
      }
      add(bike ? 'Hard and easy, on the bike' : 'Hard and rest', Math.round(this.total(this.segments(session, short)) - (short ? 6 : 11)), effort, '', { ...main, effortTo: short ? null : session.effortTo });
      if (bike) {
        add('Cool down on the bike', short ? 3 : 5, 2, 'Very light gear, let your breathing calm down.');
        stretch();
      } else if (short) {
        add('Cool down', 3, 2, 'Walk around for 1 minute, then stretch.', { moves: STRETCHES.hiit.slice(0, 2) });
      } else {
        add('Cool down and stretch', 5, 1, 'Walk around until you can talk normally, then stretch slowly.', { moves: STRETCHES.hiit.filter((m) => m !== 'hipflexor') });
      }
    }
    // When each phase is, counted from the start of the session.
    let at = 0;
    for (const phase of list) {
      phase.time = phase.outside ? `${phase.minutes} min extra` : `${at}–${at + phase.minutes} min`;
      if (!phase.outside) at += phase.minutes;
    }
    return list;
  },

  // A session as [minutes, effort] pieces, for the chart. Null when a chart says nothing (weights).
  segments(session, short = false) {
    if (session.kind === 'hiit') {
      const menu = this.hiit(session.hiit);
      if (short) return [[3, 3], ...times(4, () => [[0.5, Math.min(7, session.effort)], [0.5, menu.place === 'bike' ? 3 : 2]]), [3, 2]];
      return [[6, 3], ...menu.main(session.effort, session.hiit === 2 ? session.blocks : undefined), [5, 2]];
    }
    if (['ride', 'row', 'run'].includes(session.kind)) return short ? [[2, 3], [7, session.effort], [1, 3]] : [[3, 3], [session.minutes - 6, session.effort], [3, 2]];
    return null;
  },

  total(segments) {
    return Math.round(segments.reduce((sum, [minutes]) => sum + minutes, 0));
  },

  effortLabel(session) {
    return session.effortTo ? `${session.effort}–${session.effortTo}` : `${session.effort}`;
  },

  // The numbers in one line: "20 min · effort 3".
  facts(session) {
    if (session.kind === 'free') return '';
    return [
      session.kind === 'hiit' ? HIIT_PLACES[this.hiit(session.hiit).place].toLowerCase() : null,
      session.kind === 'walk' ? `about ${session.minutes} min` : `${session.minutes} min`,
      session.rounds ? `${session.rounds} ${session.rounds === 1 ? 'round' : 'rounds'} of 6 × 10` : null,
      `effort ${this.effortLabel(session)}`,
    ].filter(Boolean).join(' · ');
  },

  // Bars over time: width is minutes, height and colour are effort.
  chart(segments) {
    const total = segments.reduce((sum, [m]) => sum + m, 0);
    const W = 320, left = 20, floor = 100, top = 8;
    const x = (m) => left + (m / total) * (W - left);
    const y = (e) => floor - (e / 10) * (floor - top);
    let at = 0;
    const bars = segments.map(([minutes, effort]) => {
      const bar = `<rect x="${x(at).toFixed(1)}" y="${y(effort).toFixed(1)}" width="${Math.max(0.8, x(at + minutes) - x(at) - 0.6).toFixed(1)}" height="${(floor - y(effort)).toFixed(1)}" rx="1" fill="${EFFORTS[effort - 1].color}"/>`;
      at += minutes;
      return bar;
    }).join('');
    const lines = [3, 5, 7, 9].map((e) => `<path d="M${left} ${y(e)}H${W}" stroke="currentColor" stroke-opacity=".15"/><text x="0" y="${y(e) + 3.5}">${e}</text>`).join('');
    const step = total <= 12 ? 2 : total <= 35 ? 5 : 10;
    const ticks = [];
    for (let m = 0; m < total - step / 2; m += step) ticks.push(`<text x="${x(m)}" y="114">${m}</text>`);
    return `<svg viewBox="0 0 ${W} 118" class="w-full text-muted" fill="currentColor" font-size="10" font-weight="600" role="img" aria-label="Effort chart">${lines}${bars}${ticks.join('')}<text x="${W}" y="114" text-anchor="end">${Math.round(total)} min</text></svg>`;
  },

  // Missed the last two sessions that count? Only looks at days since Training was turned on.
  missedTwo(sessions, done, today, since) {
    const past = sessions.filter((s) => s.core && s.day < today && s.day >= since);
    return past.length >= 2 && past.slice(-2).every((s) => !done(s));
  },

  // Two activities make a good week. Only weeks so far; `countOf(week)` gives how many you did.
  // `row` is how many good ones in a row: a paused week doesn't break it, nor does this week while it can still become one.
  GOOD_WEEK: 2,
  goodWeeks(weeks, countOf, today) {
    const list = weeks.filter((w) => w.monday <= today).map((w) => {
      const count = countOf(w);
      return { monday: w.monday, count, good: count >= this.GOOD_WEEK, open: w.type === 'pause' || Dates.addDays(w.monday, 6) >= today };
    });
    let row = 0;
    let best = 0;
    for (const w of list) {
      if (w.good) row += 1;
      else if (!w.open) row = 0;
      best = Math.max(best, row);
    }
    return { list, row, best };
  },

  // Each weighing with the average of that day and the six before it.
  weightTrend(days) {
    const list = days.filter((d) => d.weight_kg != null).map((d) => ({ day: d.day, kg: Number(d.weight_kg) }));
    return list.map((d) => {
      const from = Dates.addDays(d.day, -6);
      const near = list.filter((o) => o.day >= from && o.day <= d.day);
      return { ...d, average: near.reduce((sum, o) => sum + o.kg, 0) / near.length };
    });
  },

  weightChart(trend) {
    if (trend.length < 2) return '';
    const days = (key) => Math.round((Dates.parse(key) - Dates.parse(trend[0].day)) / 86400000);
    const span = days(trend[trend.length - 1].day);
    const all = trend.flatMap((d) => [d.kg, d.average]);
    const low = Math.floor(Math.min(...all) - 0.5), high = Math.ceil(Math.max(...all) + 0.5);
    const x = (d) => 30 + (days(d.day) / span) * 284;
    const y = (kg) => 8 + ((high - kg) / (high - low)) * 88;
    const grid = [low, (low + high) / 2, high].map((kg) => `<path d="M30 ${y(kg)}H320" stroke="currentColor" stroke-opacity=".15"/><text x="0" y="${y(kg) + 3.5}">${kg}</text>`).join('');
    const dots = trend.map((d) => `<circle cx="${x(d).toFixed(1)}" cy="${y(d.kg).toFixed(1)}" r="2" fill="currentColor" opacity=".45"/>`).join('');
    const line = trend.map((d) => `${x(d).toFixed(1)},${y(d.average).toFixed(1)}`).join(' ');
    const date = (key) => Dates.parse(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    return `<svg viewBox="0 0 320 114" class="w-full text-muted" fill="currentColor" font-size="10" font-weight="600" role="img" aria-label="Weight, 7-day average">${grid}${dots}<polyline points="${line}" fill="none" stroke="rgb(var(--accent))" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><text x="30" y="111">${date(trend[0].day)}</text><text x="320" y="111" text-anchor="end">${date(trend[trend.length - 1].day)}</text></svg>`;
  },
};
