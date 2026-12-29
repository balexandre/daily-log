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

  // Pairs activities with sessions. `entryOf(session)` gives what's already logged for it.
  // Returns [{ activity, session }]. In this order:
  //   1. a session you logged by hand on the activity's day, whatever day it was planned for
  //   2. a session planned that day
  //   3. an earlier session of that week that's still open; a later one only once its day is over,
  //      so an extra ride doesn't take the place of one you still have to do
  match(activities, sessions, entryOf, today) {
    const free = new Set(sessions.filter((s) => s.kind !== 'free'));
    const pairs = [];
    const fits = (a, kind) => STRAVA_SPORTS[a.sport]?.includes(kind);
    // Gives every activity the session `find` picks for it, and returns the ones without.
    const pair = (list, find) => list.filter((activity) => {
      const session = find(activity);
      if (!session) return true;
      free.delete(session);
      pairs.push({ activity, session });
      return false;
    });

    let left = activities.filter((a) => this.minutes(a) >= this.MIN_MINUTES).sort((a, b) => b.seconds - a.seconds);
    left = pair(left, (a) => [...free].find((s) => {
      const entry = entryOf(s);
      return entry && !entry.details.strava && entry.day === a.day && fits(a, entry.details.session);
    }));
    left = pair(left, (a) => [...free].find((s) => s.day === a.day && fits(a, s.kind) && (!entryOf(s) || this.replaces(a, entryOf(s)))));
    pair(left.sort((x, y) => x.at.localeCompare(y.at)), (a) => {
      const away = (s) => Math.abs(Dates.parse(s.day) - Dates.parse(a.day));
      return [...free]
        .filter((s) => !entryOf(s) && s.kind === STRAVA_SPORTS[a.sport]?.[0] && Training.monday(s.day) === Training.monday(a.day) && (s.day <= a.day || s.day < today))
        .sort((x, y) => away(x) - away(y))[0];
    });
    return pairs;
  },

  // A commute in the morning gives way to the real ride that evening: when the first one was
  // shorter than planned and you haven't said how hard it was yet.
  replaces(activity, entry) {
    const { strava, effort, planned } = entry.details;
    return !!strava && effort == null && entry.day === activity.day
      && strava.minutes < (planned?.minutes ?? 0) && this.minutes(activity) > strava.minutes;
  },

  // The numbers of an activity as they're kept with a session.
  numbers(activity, kind) {
    const details = {
      minutes: this.minutes(activity),
      strava: { id: activity.id, name: activity.name, sport: activity.sport, minutes: this.minutes(activity), climb: activity.climb ? Math.round(activity.climb) : null, heart_rate: activity.heart_rate ? Math.round(activity.heart_rate) : null },
    };
    if (activity.meters && ['walk', 'ride', 'hiit'].includes(kind)) details.km = Math.round(activity.meters / 100) / 10;
    if (activity.watts && ['ride', 'hiit'].includes(kind)) details.watts = Math.round(activity.watts);
    return details;
  },

  url(id) {
    return `https://www.strava.com/activities/${encodeURIComponent(id)}`;
  },
};
