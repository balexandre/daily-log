// The exercises: how to do each one, and two drawings (start and finish) made from joint positions.
//
// A pose gives the shoulder, hip, hands and feet (and the head, when it isn't in line with the back); elbows and knees are worked out so arms and legs
// keep their length. Units are the drawing's own: 120 wide, floor at y = 92, y grows downwards.

const Figure = {
  FLOOR: 92,

  // The elbow or knee between a and b: both halves are `half` long, bending to `side` (1 or -1).
  bend([ax, ay], [bx, by], half, side) {
    const dx = bx - ax, dy = by - ay;
    const d = Math.hypot(dx, dy) || 1;
    const out = d < 2 * half ? Math.sqrt(half * half - (d * d) / 4) : 0;
    return [(ax + bx) / 2 + (side * out * dy) / d, (ay + by) / 2 - (side * out * dx) / d];
  },

  line(points, width, faded) {
    return `<polyline points="${points.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" stroke-width="${width}"${faded ? ' opacity=".35"' : ''}/>`;
  },

  dumbbell([x, y]) {
    return `<g stroke="rgb(var(--lift))"><path d="M${x - 6} ${y}h12" stroke-width="2.5"/><path d="M${x - 6} ${y - 4}v8M${x + 6} ${y - 4}v8" stroke-width="4"/></g>`;
  },

  arrow([ax, ay], [bx, by]) {
    const a = Math.atan2(by - ay, bx - ax);
    const wing = (t) => `${(bx - 6 * Math.cos(a + t)).toFixed(1)},${(by - 6 * Math.sin(a + t)).toFixed(1)}`;
    return `<g stroke="rgb(var(--hiit))" stroke-width="2.5"><path d="M${ax} ${ay}L${bx} ${by}"/><polyline points="${wing(0.5)} ${bx},${by} ${wing(-0.5)}"/></g>`;
  },

  props: {
    chair: '<path d="M22 66h23M24 66v26M43 66v26M22 66V40" stroke-width="3" opacity=".4"/>',
    step: '<rect x="62" y="78" width="38" height="14" rx="1.5" fill="currentColor" stroke="none" opacity=".25"/>',
  },

  // near/far: { hand, elbow?, foot, knee? }; `kneeSide`/`elbowSide` say which way they bend.
  draw({ shoulder, hip, head, near, far = {}, prop, weights = [], arrows = [] }) {
    const limb = (l, faded) => [
      l.foot && this.line([hip, l.knee ?? this.bend(hip, l.foot, 22, l.kneeSide ?? 1), l.foot], 5, faded),
      l.hand && this.line([shoulder, l.elbow ?? this.bend(shoulder, l.hand, 14.5, l.elbowSide ?? -1), l.hand], 4, faded),
    ].filter(Boolean).join('');
    const reach = Math.hypot(shoulder[0] - hip[0], shoulder[1] - hip[1]);
    head ??= [0, 1].map((i) => shoulder[i] + ((shoulder[i] - hip[i]) / reach) * 12.5);
    return `<svg viewBox="0 -16 120 114" class="w-full" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 95.5h112" stroke-width="1.5" opacity=".3"/>${prop ? this.props[prop] : ''}
      ${limb(far, !far.solid)}${this.line([hip, shoulder], 6)}
      <circle cx="${head[0].toFixed(1)}" cy="${head[1].toFixed(1)}" r="7" fill="currentColor" stroke="none"/>
      ${limb(near)}${weights.map((w) => this.dumbbell(w)).join('')}${arrows.map(([a, b]) => this.arrow(a, b)).join('')}</svg>`;
  },
};

// Lying on the back, head to the left, feet flat.
const LYING = { shoulder: [34, 88], hip: [62, 88] };

// `load`: you can hold a dumbbell, so the log asks for its weight.
const EXERCISES = {
  squat: {
    name: 'Squat to a chair', reps: '10 times', works: 'Thighs and bottom', load: true,
    steps: ['Stand in front of a chair, feet as wide as your shoulders.', 'Push your hips back and sit down slowly, counting to 3.', 'Touch the seat lightly and stand up through your heels.'],
    watch: 'Knees point the same way as your toes.',
    sore: 'Do it without a dumbbell.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { hand: [84, 28], foot: [58, 92] }, prop: 'chair' },
    finish: { shoulder: [56, 38], hip: [43, 62.5], near: { hand: [83, 42], foot: [60, 92] }, prop: 'chair', arrows: [[[104, 26], [104, 52]]] },
  },
  row: {
    name: 'Dumbbell row', reps: '10 each arm', works: 'Upper back', load: true, arms: true,
    steps: ['Lean forward from the hips with a flat back and soft knees.', 'Let the dumbbell hang under your shoulder.', 'Pull it up to your hip, elbow close to your side. Lower it slowly.'],
    watch: 'Only the arm moves; your back stays still.',
    sore: 'Skip that arm and do only the other one. Don’t lean on a sore hand.',
    start: { shoulder: [68, 40], hip: [42, 51], near: { hand: [68, 68], foot: [50, 92] }, weights: [[68, 71]] },
    finish: { shoulder: [68, 40], hip: [42, 51], near: { hand: [57, 53], elbow: [54, 38.5], foot: [50, 92] }, weights: [[57, 56]], arrows: [[[86, 72], [86, 50]]] },
  },
  bridge: {
    name: 'Glute bridge', reps: '10 times', works: 'Bottom and back of the thighs',
    steps: ['Lie on your back, knees bent, feet flat on the floor.', 'Squeeze your bottom and lift your hips.', 'Stop when shoulders, hips and knees make a straight line. Hold 1 second, lower slowly.'],
    watch: 'Push through your heels, not your neck.',
    sore: 'Rest your arms on your belly.',
    start: { ...LYING, near: { elbow: [48, 92], hand: [62, 92], foot: [84, 92] } },
    finish: { shoulder: [34, 88], hip: [59, 75], head: [21, 87], near: { elbow: [48, 92], hand: [62, 92], foot: [84, 92] }, arrows: [[[59, 50], [59, 30]]] },
  },
  press: {
    name: 'Dumbbell floor press', reps: '10 times', works: 'Chest and back of the arms', load: true, arms: true,
    steps: ['Lie on your back, knees bent, a dumbbell in each hand, palms facing each other.', 'Start with your elbows on the floor, close to your body.', 'Press straight up, then lower until the elbows touch the floor again.'],
    watch: 'Wrists straight, in line with your forearms.',
    sore: 'Leave this one out until it stops hurting.',
    start: { ...LYING, near: { elbow: [47, 90], hand: [46, 75], foot: [84, 92] }, weights: [[46, 72]] },
    finish: { ...LYING, near: { hand: [35, 59], foot: [84, 92] }, weights: [[35, 56]], arrows: [[[58, 72], [58, 50]]] },
  },
  stepup: {
    name: 'Step-up', reps: '10 each leg', works: 'Thighs and balance', load: true,
    steps: ['Put one whole foot on a stable step or stair.', 'Lean slightly forward and push up through that foot.', 'Stand tall on top, then step down slowly.'],
    watch: 'Don’t jump off the back foot.',
    sore: 'Do it without dumbbells.',
    start: { shoulder: [56, 22], hip: [53, 50], near: { hand: [58, 50], foot: [72, 78] }, far: { foot: [46, 92], hand: [52, 50] }, prop: 'step' },
    finish: { shoulder: [79, 7], hip: [79, 35], near: { hand: [83, 35], foot: [79, 78] }, far: { foot: [73, 78], hand: [75, 35] }, prop: 'step', arrows: [[[42, 60], [42, 34]]] },
  },
  deadbug: {
    name: 'Dead bug', reps: '10 each side', works: 'Belly and lower back',
    steps: ['Lie on your back, arms straight up, knees above your hips.', 'Lower one arm behind you and the opposite leg, slowly.', 'Come back and change sides.'],
    watch: 'Keep your lower back pressed to the floor. If it lifts, go less far.',
    sore: 'Keep both arms up and move only the legs.',
    start: { ...LYING, near: { hand: [34, 59], knee: [64, 66], foot: [86, 66] }, far: { hand: [38, 59], knee: [60, 66], foot: [82, 69] } },
    finish: { ...LYING, near: { hand: [36, 59], foot: [104, 79] }, far: { hand: [7, 78], knee: [62, 66], foot: [84, 66] }, arrows: [[[98, 52], [108, 68]], [[20, 52], [9, 66]]] },
  },
  march: {
    name: 'Fast marching', reps: '40 seconds', works: 'Heart and hips',
    steps: ['Stand tall.', 'Lift one knee to hip height, then the other, as fast as you can keep it tidy.', 'Swing your arms like when you run.'],
    watch: 'Land softly on the front of your foot.',
    sore: 'Keep your arms still.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { knee: [79, 45], foot: [76, 67], hand: [46, 41], elbowSide: 1 }, far: { foot: [57, 92], hand: [76, 32] } },
    finish: { shoulder: [58, 21], hip: [58, 49], near: { foot: [57, 92], hand: [76, 32] }, far: { knee: [79, 45], foot: [76, 67], hand: [46, 41], elbowSide: 1 }, arrows: [[[96, 66], [96, 44]]] },
  },
  sidestep: {
    name: 'Side steps', reps: '40 seconds', works: 'Heart and outer hips',
    steps: ['Stand with feet together and knees slightly bent.', 'Take a big, quick step to the side, and bring the other foot after it.', 'Go two steps one way, two steps back.'],
    watch: 'Stay low; don’t bounce up between steps.',
    sore: 'Hands on your hips.',
    start: { shoulder: [38, 23], hip: [38, 51], near: { hand: [50, 45], foot: [42, 92], kneeSide: 1 }, far: { solid: true, hand: [26, 45], elbowSide: 1, foot: [34, 92], kneeSide: -1 } },
    finish: { shoulder: [68, 29], hip: [68, 57], near: { hand: [80, 51], foot: [90, 92] }, far: { solid: true, hand: [56, 51], elbowSide: 1, foot: [46, 92], kneeSide: -1 }, arrows: [[[86, 14], [108, 14]]] },
  },
};

for (const exercise of Object.values(EXERCISES)) {
  exercise.startSvg = Figure.draw(exercise.start);
  exercise.finishSvg = Figure.draw(exercise.finish);
}
