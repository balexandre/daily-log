// What each Strava activity counts for. Only plain functions; training-ui.js uses them.

// The kinds of session each Strava sport is: the first one is what it is, the rest only on the day it was
// planned (a ride on HIIT day is the HIIT). Anything else still counts, as something done instead.
const STRAVA_SPORTS = {
  Ride: ['ride', 'hiit'], VirtualRide: ['ride', 'hiit'], GravelRide: ['ride', 'hiit'], MountainBikeRide: ['ride', 'hiit'], EBikeRide: ['ride'],
  Walk: ['walk'], Hike: ['walk'],
  Run: ['run'], TrailRun: ['run'], VirtualRun: ['run'],
  Rowing: ['row'], VirtualRow: ['row'],
  Swim: ['swim'],
  WeightTraining: ['lift'],
  HighIntensityIntervalTraining: ['hiit'], Workout: ['hiit', 'lift'], Crossfit: ['hiit', 'lift'], StairStepper: ['hiit'], Elliptical: ['hiit'],
};

const Strava = {
  SCOPE: 'activity:read_all',
  MIN_MINUTES: 9,   // a stroll to the shop isn't a session; the 10-minute version is

  minutes(activity) {
    return Math.round(activity.seconds / 60);
  },

  fits(sport, kind) {
    return !!STRAVA_SPORTS[sport]?.includes(kind);
  },

  // What kind of activity a sport is, whatever was planned.
  kind(sport) {
    return STRAVA_SPORTS[sport]?.[0] ?? 'other';
  },

  // 'VirtualRide' → 'Virtual ride'
  sportName(sport) {
    return capitalize((sport ?? 'Activity').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
  },

  // What you did when it wasn't the planned kind of session, or null when it was.
  instead(details) {
    if (!details.strava) return details.instead ?? null;
    return this.fits(details.strava.sport, details.session) ? null : this.sportName(details.strava.sport);
  },

  // Every activity in an entry: the main one, and those added to it.
  ids(entry) {
    const { id, also = [] } = entry?.details.strava ?? {};
    return id ? [id, ...also] : [];
  },

  // Decides what each activity counts for. Doing something matters more than doing the planned thing, so any kind counts.
  // A day with one activity is filled in by itself (`fill`). With more, you choose (`ask`): each comes with a suggestion.
  // What fits nowhere is an `extra`. `extras` are the ones already logged.
  // Returns { fill: [{ activity, session }], ask: [{ day, picks: { activity id: slot } }], extra: [activity] }.
  sort(activities, sessions, entryOf, { today, ignored = [], extras = [] }) {
    const free = new Set(sessions.filter((s) => s.kind !== 'free' && !entryOf(s)?.details.strava));
    const used = new Set([...sessions.map(entryOf), ...extras].flatMap((e) => this.ids(e)));
    const long = activities.filter((a) => this.minutes(a) >= this.MIN_MINUTES && !ignored.includes(a.id));
    const fill = [];
    const ask = [];
    const extra = [];
    for (const day of [...new Set(long.map((a) => a.day))].sort()) {
      const all = long.filter((a) => a.day === day);
      if (all.every((a) => used.has(a.id))) continue;
      const filled = sessions.filter((s) => entryOf(s)?.details.strava && entryOf(s).day === day);
      if (filled.some((s) => entryOf(s).details.effort != null)) {
        extra.push(...all.filter((a) => !used.has(a.id)));   // you already said how that day went
      } else if (all.length === 1) {
        const pairs = this.place(all, free, entryOf, today);
        pairs.forEach((p) => free.delete(p.session));
        fill.push(...pairs);
        if (!pairs.length) extra.push(...all);
      } else {
        const pairs = this.place(all, new Set([...filled, ...free]), (s) => (filled.includes(s) ? null : entryOf(s)), today);
        pairs.forEach((p) => free.delete(p.session));
        ask.push({ day, picks: Object.fromEntries(pairs.map((p) => [p.activity.id, p.session.slot])) });
      }
    }
    return { fill, ask, extra };
  },

  // The extra you already added by hand that this activity is: same day, same kind, about as long.
  sameExtra(activity, extras) {
    const kind = TRAINING_KINDS[this.kind(activity.sport)].label;
    const minutes = this.minutes(activity);
    return extras.find(({ day, details: d }) => day === activity.day && !d.strava && (d.name === kind || d.name === 'Something else')
      && Math.abs(d.minutes - minutes) <= Math.max(5, minutes * 0.2));
  },

  // Finds a session among `free` for each activity of one day, the longest first.
  place(activities, free, entryOf, today) {
    const pairs = [];
    let left = [...activities].sort((a, b) => b.seconds - a.seconds);
    const step = (ok) => {
      left = left.filter((activity) => {
        const away = (s) => Math.abs(Dates.parse(s.day) - Dates.parse(activity.day));
        const session = [...free]
          .filter((s) => Training.monday(s.day) === Training.monday(activity.day) && !pairs.some((p) => p.session === s) && ok(activity, s, entryOf(s)))
          .sort((x, y) => away(x) - away(y))[0];
        if (session) pairs.push({ activity, session });
        return !session;
      });
    };
    const same = (a, s) => STRAVA_SPORTS[a.sport]?.[0] === s.kind;
    // A later session only once its day is over: an extra ride doesn't take the place of one you still have to do.
    const due = (a, s) => s.day <= a.day || s.day < today;

    step((a, s, entry) => entry?.day === a.day && (entry.details.instead || entry.details.session === 'other' || this.fits(a.sport, entry.details.session)));   // logged by hand that day
    step((a, s, entry) => !entry && s.day === a.day && this.fits(a.sport, s.kind));   // as planned
    step((a, s, entry) => !entry && s.core && same(a, s) && due(a, s));               // planned for another day
    step((a, s, entry) => !entry && s.day === a.day);                                 // something else instead
    step((a, s, entry) => !entry && same(a, s) && due(a, s));
    step((a, s, entry) => !entry && s.core && s.day < a.day);                         // makes up for a missed one
    return pairs;
  },

  // Several activities as one session: the longest, with everything added up.
  combine(activities) {
    const [main, ...rest] = [...activities].sort((a, b) => b.seconds - a.seconds);
    if (!rest.length) return main;
    const sum = (field) => activities.reduce((total, a) => total + (a[field] ?? 0), 0);
    const average = (field) => {
      const known = activities.filter((a) => a[field] != null);
      const seconds = known.reduce((total, a) => total + a.seconds, 0);
      return seconds ? known.reduce((total, a) => total + a[field] * a.seconds, 0) / seconds : null;
    };
    return {
      ...main, name: `${main.name} + ${rest.length} more`, also: rest.map((a) => a.id),
      seconds: sum('seconds'), meters: sum('meters'), climb: sum('climb'), watts: average('watts'), heart_rate: average('heart_rate'),
    };
  },

  // The numbers of an activity as they're kept with a session.
  numbers(activity) {
    const details = {
      minutes: this.minutes(activity),
      strava: { id: activity.id, name: activity.name, sport: activity.sport, climb: activity.climb ? Math.round(activity.climb) : null, heart_rate: activity.heart_rate ? Math.round(activity.heart_rate) : null },
    };
    if (activity.also) details.strava.also = activity.also;
    if (activity.meters) details.km = Math.round(activity.meters / 100) / 10;
    if (activity.watts) details.watts = Math.round(activity.watts);
    return details;
  },

  url(id) {
    return `https://www.strava.com/activities/${encodeURIComponent(id)}`;
  },
};
