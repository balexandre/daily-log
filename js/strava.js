// Which Strava activity belongs to which planned session. Only plain functions; training-ui.js uses them.

// What each Strava sport can count as: the first one is what it is, the rest only on the day it was planned
// (a ride on HIIT day is the HIIT).
const STRAVA_SPORTS = {
  Ride: ['ride', 'hiit'], VirtualRide: ['ride', 'hiit'], GravelRide: ['ride', 'hiit'], MountainBikeRide: ['ride', 'hiit'], EBikeRide: ['ride'],
  Walk: ['walk'], Hike: ['walk'], Run: ['walk'], TrailRun: ['walk'], VirtualRun: ['walk'],
  WeightTraining: ['lift'],
  HighIntensityIntervalTraining: ['hiit'], Workout: ['hiit', 'lift'], Crossfit: ['hiit', 'lift'], StairStepper: ['hiit'], Elliptical: ['hiit'], Rowing: ['hiit'],
};

const Strava = {
  SCOPE: 'activity:read_all',
  MIN_MINUTES: 9,   // a stroll to the shop isn't a session; the 10-minute version is

  minutes(activity) {
    return Math.round(activity.seconds / 60);
  },

  // Pairs activities with sessions: first on the planned day, then anywhere in the same week.
  // `entryOf(session)` gives what's already logged for it. Returns [{ activity, session }].
  match(activities, sessions, entryOf) {
    const free = new Set(sessions.filter((s) => s.kind !== 'free' && !entryOf(s)?.details.strava));
    const long = activities.filter((a) => this.minutes(a) >= this.MIN_MINUTES).sort((a, b) => b.seconds - a.seconds);
    const pairs = [];
    const take = (activity, session) => {
      if (!session) return false;
      free.delete(session);
      pairs.push({ activity, session });
      return true;
    };
    const left = long.filter((a) => !take(a, [...free].find((s) => s.day === a.day && STRAVA_SPORTS[a.sport]?.includes(s.kind))));
    // On another day only a session that's still open, and only for what the activity really is.
    for (const a of left.sort((x, y) => x.at.localeCompare(y.at))) {
      const monday = Training.monday(a.day);
      const open = [...free].filter((s) => Training.monday(s.day) === monday && s.kind === STRAVA_SPORTS[a.sport]?.[0] && !entryOf(s));
      const away = (s) => Math.abs(Dates.parse(s.day) - Dates.parse(a.day));
      take(a, open.sort((x, y) => away(x) - away(y))[0]);
    }
    return pairs;
  },

  // The numbers of an activity as they're kept with a session.
  numbers(activity, kind) {
    const details = {
      minutes: this.minutes(activity),
      strava: { id: activity.id, name: activity.name, sport: activity.sport, climb: activity.climb ? Math.round(activity.climb) : null, heart_rate: activity.heart_rate ? Math.round(activity.heart_rate) : null },
    };
    if (activity.meters && ['walk', 'ride', 'hiit'].includes(kind)) details.km = Math.round(activity.meters / 100) / 10;
    if (activity.watts && ['ride', 'hiit'].includes(kind)) details.watts = Math.round(activity.watts);
    return details;
  },

  url(id) {
    return `https://www.strava.com/activities/${encodeURIComponent(id)}`;
  },
};
