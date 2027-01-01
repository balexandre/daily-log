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

  band(points) {
    return `<polyline points="${points.map((p) => p.join(',')).join(' ')}" stroke="rgb(var(--ride))" stroke-width="2.5"/>`;
  },

  arrow([ax, ay], [bx, by]) {
    const a = Math.atan2(by - ay, bx - ax);
    const wing = (t) => `${(bx - 6 * Math.cos(a + t)).toFixed(1)},${(by - 6 * Math.sin(a + t)).toFixed(1)}`;
    return `<g stroke="rgb(var(--hiit))" stroke-width="2.5"><path d="M${ax} ${ay}L${bx} ${by}"/><polyline points="${wing(0.5)} ${bx},${by} ${wing(-0.5)}"/></g>`;
  },

  props: {
    chair: '<path d="M22 66h23M24 66v26M43 66v26M22 66V40" stroke-width="3" opacity=".4"/>',
    wall: '<path d="M106 -10V94" stroke-width="5" opacity=".3"/>',
    rower: '<path d="M14 86h84" stroke-width="3" opacity=".4"/><path d="M18 86v8M96 86v8" stroke-width="3" opacity=".4"/><circle cx="108" cy="78" r="10" stroke-width="3" opacity=".4"/>',
    step: '<rect x="62" y="78" width="38" height="14" rx="1.5" fill="currentColor" stroke="none" opacity=".25"/>',
  },

  // near/far: { hand, elbow?, foot, knee? }; `kneeSide`/`elbowSide` say which way they bend.
  draw({ shoulder, hip, head, near, far = {}, prop, band, weights = [], arrows = [] }) {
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
      ${limb(near)}${band ? this.band(band) : ''}${weights.map((w) => this.dumbbell(w)).join('')}${arrows.map(([a, b]) => this.arrow(a, b)).join('')}</svg>`;
  },
};

// Lying on the back, head to the left, feet flat.
const LYING = { shoulder: [34, 88], hip: [62, 88] };

// `group` sorts them on the Training screen. `load`: you can hold a dumbbell, so the log asks for its weight.
const EXERCISES = {
  squat: {
    group: 'strength', name: 'Squat to a chair', reps: '10 times', works: 'Thighs and bottom', load: true,
    steps: ['Stand in front of a chair, feet as wide as your shoulders.', 'Push your hips back and sit down slowly, counting to 3.', 'Touch the seat lightly and stand up through your heels.'],
    watch: 'Knees point the same way as your toes.',
    sore: 'Do it without a dumbbell.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { hand: [84, 28], foot: [58, 92] }, prop: 'chair' },
    finish: { shoulder: [56, 38], hip: [43, 62.5], near: { hand: [83, 42], foot: [60, 92] }, prop: 'chair', arrows: [[[104, 26], [104, 52]]] },
  },
  row: {
    group: 'strength', name: 'Dumbbell row', reps: '10 each arm', works: 'Upper back', load: true, arms: true,
    steps: ['Lean forward from the hips with a flat back and soft knees.', 'Let the dumbbell hang under your shoulder.', 'Pull it up to your hip, elbow close to your side. Lower it slowly.'],
    watch: 'Only the arm moves; your back stays still.',
    sore: 'Skip that arm and do only the other one. Don’t lean on a sore hand.',
    start: { shoulder: [68, 40], hip: [42, 51], near: { hand: [68, 68], foot: [50, 92] }, weights: [[68, 71]] },
    finish: { shoulder: [68, 40], hip: [42, 51], near: { hand: [57, 53], elbow: [54, 38.5], foot: [50, 92] }, weights: [[57, 56]], arrows: [[[86, 72], [86, 50]]] },
  },
  bridge: {
    group: 'strength', name: 'Glute bridge', reps: '10 times', works: 'Bottom and back of the thighs',
    steps: ['Lie on your back, knees bent, feet flat on the floor.', 'Squeeze your bottom and lift your hips.', 'Stop when shoulders, hips and knees make a straight line. Hold 1 second, lower slowly.'],
    watch: 'Push through your heels, not your neck.',
    sore: 'Rest your arms on your belly.',
    start: { ...LYING, near: { elbow: [48, 92], hand: [62, 92], foot: [84, 92] } },
    finish: { shoulder: [34, 88], hip: [59, 75], head: [21, 87], near: { elbow: [48, 92], hand: [62, 92], foot: [84, 92] }, arrows: [[[59, 50], [59, 30]]] },
  },
  press: {
    group: 'strength', name: 'Dumbbell floor press', reps: '10 times', works: 'Chest and back of the arms', load: true, arms: true,
    steps: ['Lie on your back, knees bent, a dumbbell in each hand, palms facing each other.', 'Start with your elbows on the floor, close to your body.', 'Press straight up, then lower until the elbows touch the floor again.'],
    watch: 'Wrists straight, in line with your forearms.',
    sore: 'Leave this one out until it stops hurting.',
    start: { ...LYING, near: { elbow: [47, 90], hand: [46, 75], foot: [84, 92] }, weights: [[46, 72]] },
    finish: { ...LYING, near: { hand: [35, 59], foot: [84, 92] }, weights: [[35, 56]], arrows: [[[58, 72], [58, 50]]] },
  },
  stepup: {
    group: 'strength', name: 'Step-up', reps: '10 each leg', works: 'Thighs and balance', load: true,
    steps: ['Put one whole foot on a stable step or stair.', 'Lean slightly forward and push up through that foot.', 'Stand tall on top, then step down slowly.'],
    watch: 'Don’t jump off the back foot.',
    sore: 'Do it without dumbbells.',
    start: { shoulder: [56, 22], hip: [53, 50], near: { hand: [58, 50], foot: [72, 78] }, far: { foot: [46, 92], hand: [52, 50] }, prop: 'step' },
    finish: { shoulder: [79, 7], hip: [79, 35], near: { hand: [83, 35], foot: [79, 78] }, far: { foot: [73, 78], hand: [75, 35] }, prop: 'step', arrows: [[[42, 60], [42, 34]]] },
  },
  // The same pull and push with a band, or with nothing at all.
  bandrow: {
    group: 'strength', name: 'Band row, sitting', reps: '10 times', works: 'Upper back',
    steps: ['Sit on the floor with your legs out, the band around your feet, one end in each hand.', 'Sit tall with straight arms.', 'Pull your hands to your ribs, elbows close. Go back slowly.'],
    watch: 'Check that the band sits well on your feet, so it can’t jump off.',
    sore: 'Pull with the good arm only.',
    start: { shoulder: [43, 60], hip: [40, 88], near: { hand: [71, 66], foot: [84, 89] }, band: [[71, 66], [87, 85]] },
    finish: { shoulder: [41, 60], hip: [40, 88], near: { hand: [50, 76], elbow: [30, 72], foot: [84, 89] }, band: [[50, 76], [87, 85]], arrows: [[[84, 62], [62, 62]]] },
  },
  bandpress: {
    group: 'strength', name: 'Band press, standing', reps: '10 times', works: 'Chest and back of the arms',
    steps: ['Put the band around your back, under your arms, one end in each hand.', 'Stand with one foot in front, hands next to your chest.', 'Push straight ahead until your arms are long. Come back slowly.'],
    watch: 'Wrists straight, in line with your forearms.',
    sore: 'Leave this one out until it stops hurting.',
    start: { shoulder: [52, 22], hip: [50, 50], near: { hand: [66, 29], elbow: [53, 36], foot: [64, 92] }, far: { foot: [38, 92] }, band: [[47, 30], [66, 29]] },
    finish: { shoulder: [52, 22], hip: [50, 50], near: { hand: [80, 27], foot: [64, 92] }, far: { foot: [38, 92] }, band: [[47, 30], [80, 27]], arrows: [[[84, 10], [104, 10]]] },
  },
  backlift: {
    group: 'strength', name: 'Back lift', reps: '10 times', works: 'Upper and lower back',
    steps: ['Lie on your belly, arms along your body, palms down.', 'Lift your head and chest a little and squeeze your shoulder blades together.', 'Hold 2 seconds, lower slowly.'],
    watch: 'Look at the floor, so your neck stays long.',
    sore: 'Lift only as far as it feels good.',
    start: { shoulder: [36, 88], hip: [64, 89], near: { hand: [63, 86], foot: [108, 91] } },
    finish: { shoulder: [39, 77], hip: [64, 89], near: { hand: [66, 79], foot: [108, 91] }, arrows: [[[24, 58], [24, 42]]] },
  },
  wallpush: {
    group: 'strength', name: 'Push-up against a wall', reps: '10 times', works: 'Chest and back of the arms',
    steps: ['Stand a big step from a wall, hands on it at chest height.', 'Bend your arms and bring your chest towards the wall, body in one line.', 'Push back until your arms are long.'],
    watch: 'Hips stay in line with your shoulders and heels.',
    sore: 'Leave this one out until it stops hurting.',
    start: { shoulder: [76, 25], hip: [65.9, 51], near: { hand: [103.5, 31], foot: [50, 92] }, prop: 'wall' },
    finish: { shoulder: [88, 31], hip: [73.2, 54.7], near: { hand: [103.5, 35], foot: [50, 92] }, prop: 'wall', arrows: [[[60, 12], [78, 12]]] },
  },
  deadbug: {
    group: 'strength', name: 'Dead bug', reps: '10 each side', works: 'Belly and lower back',
    steps: ['Lie on your back, arms straight up, knees above your hips.', 'Lower one arm behind you and the opposite leg, slowly.', 'Come back and change sides.'],
    watch: 'Keep your lower back pressed to the floor. If it lifts, go less far.',
    sore: 'Keep both arms up and move only the legs.',
    start: { ...LYING, near: { hand: [34, 59], knee: [64, 66], foot: [86, 66] }, far: { hand: [38, 59], knee: [60, 66], foot: [82, 69] } },
    finish: { ...LYING, near: { hand: [36, 59], foot: [104, 79] }, far: { hand: [7, 78], knee: [62, 66], foot: [84, 66] }, arrows: [[[98, 52], [108, 68]], [[20, 52], [9, 66]]] },
  },
  march: {
    group: 'cardio', name: 'Marching on the spot', reps: '40 seconds', works: 'Heart and hips',
    steps: ['Stand tall.', 'Lift one knee to hip height, then the other: calmly to warm up, fast in HIIT.', 'Swing your arms like when you run.'],
    watch: 'Land softly on the front of your foot.',
    sore: 'Keep your arms still.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { knee: [79, 45], foot: [76, 67], hand: [46, 41], elbowSide: 1 }, far: { foot: [57, 92], hand: [76, 32] } },
    finish: { shoulder: [58, 21], hip: [58, 49], near: { foot: [57, 92], hand: [76, 32] }, far: { knee: [79, 45], foot: [76, 67], hand: [46, 41], elbowSide: 1 }, arrows: [[[96, 66], [96, 44]]] },
  },
  sidestep: {
    group: 'cardio', name: 'Side steps', reps: '40 seconds', works: 'Heart and outer hips',
    steps: ['Stand with feet together and knees slightly bent.', 'Take a big, quick step to the side, and bring the other foot after it.', 'Go two steps one way, two steps back.'],
    watch: 'Stay low; don’t bounce up between steps.',
    sore: 'Hands on your hips.',
    start: { shoulder: [38, 23], hip: [38, 51], near: { hand: [50, 45], foot: [42, 92], kneeSide: 1 }, far: { solid: true, hand: [26, 45], elbowSide: 1, foot: [34, 92], kneeSide: -1 } },
    finish: { shoulder: [68, 29], hip: [68, 57], near: { hand: [80, 51], foot: [90, 92] }, far: { solid: true, hand: [56, 51], elbowSide: 1, foot: [46, 92], kneeSide: -1 }, arrows: [[[86, 14], [108, 14]]] },
  },

  // More moves for HIIT without the bike -----------------------------------------
  punch: {
    name: 'Shadow boxing', reps: '40 seconds', works: 'Heart, shoulders and belly', group: 'cardio',
    steps: ['One foot in front, knees soft, fists by your chin.', 'Punch straight ahead with one arm, then the other, turning your hips along.', 'Keep a quick, steady rhythm.'],
    watch: 'Don’t lock your elbow at the end of a punch.',
    sore: 'Punch with the good arm only, or keep both fists up and just bounce.',
    start: { shoulder: [58, 23], hip: [56, 51], near: { hand: [71, 17], elbow: [66, 35], foot: [70, 92] }, far: { hand: [74, 21], elbow: [68, 35], foot: [42, 92] } },
    finish: { shoulder: [59, 23], hip: [56, 51], near: { hand: [87, 21], foot: [70, 92] }, far: { hand: [71, 17], elbow: [66, 35], foot: [42, 92] }, arrows: [[[90, 6], [110, 6]]] },
  },
  lunge: {
    name: 'Step-back lunge', reps: '40 seconds', works: 'Thighs, bottom and balance', group: 'cardio',
    steps: ['Stand tall, hands on your hips.', 'Take a big step back and lower that knee towards the floor.', 'Push through the front heel to stand up. Change legs every time.'],
    watch: 'Keep your weight on the front foot.',
    sore: 'Go only half as deep, or hold on to a chair.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { hand: [59, 47], elbow: [48, 35], foot: [58, 92] } },
    finish: { shoulder: [58, 34], hip: [58, 62], near: { hand: [59, 60], elbow: [48, 48], foot: [77, 92] }, far: { knee: [48, 84], foot: [26, 91] }, arrows: [[[94, 40], [94, 62]]] },
  },
  kneecross: {
    name: 'Knee to elbow, standing', reps: '40 seconds', works: 'Heart and belly', group: 'cardio',
    steps: ['Stand tall, fingertips by your ears.', 'Lift one knee and bring the opposite elbow towards it.', 'Stand tall again and change sides, in a quick rhythm.'],
    watch: 'Don’t pull on your neck.',
    sore: 'Keep your arms crossed on your chest.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { hand: [63, 11], elbow: [71, 24], foot: [58, 92] } },
    finish: { shoulder: [62, 24], hip: [56, 50], near: { knee: [76, 41], foot: [73, 63], hand: [62, 10], elbow: [52, 20] }, far: { foot: [54, 92], hand: [66, 13], elbow: [74, 32] }, arrows: [[[94, 60], [94, 40]]] },
  },

  // Warm-up ------------------------------------------------------------------------
  armcircle: {
    name: 'Arm circles', reps: '30 s forward, 30 s back', works: 'Shoulders', group: 'warmup',
    steps: ['Stand tall, arms loose.', 'Draw big, slow circles with both arms.', 'After 30 seconds, change direction.'],
    watch: 'Shoulders low, away from your ears.',
    sore: 'Make small circles with bent elbows.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { hand: [60, 50], foot: [58, 92] } },
    finish: { shoulder: [58, 21], hip: [58, 49], near: { hand: [80, 2], foot: [58, 92] }, far: { hand: [36, 40] }, arrows: [[[90, 4], [94, 24]]] },
  },
  legswing: {
    name: 'Leg swings', reps: '30 s each leg', works: 'Hips', group: 'warmup',
    steps: ['Stand on one leg and hold on to a wall or chair.', 'Swing the other leg gently forward and back.', 'Let it swing a little higher each time. Change legs.'],
    watch: 'Your back stays upright; only the leg moves.',
    sore: 'Make the swings smaller.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { foot: [32, 84], hand: [59, 47], elbow: [48, 35] }, far: { foot: [58, 92] } },
    finish: { shoulder: [58, 21], hip: [58, 49], near: { foot: [89, 80], hand: [59, 47], elbow: [48, 35] }, far: { foot: [58, 92] }, arrows: [[[88, 58], [102, 68]]] },
  },
  hinge: {
    name: 'Hip hinge', reps: '1 minute, slowly', works: 'Back of the thighs and back', group: 'warmup',
    steps: ['Stand with hands on your hips and soft knees.', 'Push your bottom back and lean forward with a flat back.', 'Stop when the back of your thighs pulls lightly, then stand up again.'],
    watch: 'Bend at the hips, not in your back.',
    sore: 'Lean forward only a little.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { hand: [59, 47], elbow: [48, 35], foot: [58, 92] } },
    finish: { shoulder: [69, 41], hip: [43, 51], near: { hand: [47, 51], elbow: [53, 38], foot: [51, 92] }, arrows: [[[30, 40], [14, 40]]] },
  },

  // Stretches ------------------------------------------------------------------------
  quad: {
    name: 'Front of the thigh', reps: '30 s each side', works: 'Thighs', group: 'stretch',
    steps: ['Stand on one leg and hold on to a wall.', 'Bend the other knee and take hold of that foot behind you.', 'Pull the heel gently towards your bottom, knees together.'],
    watch: 'Stand tall; don’t arch your back.',
    sore: 'If your hand hurts, rest the foot on a chair behind you instead.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { knee: [57, 71], foot: [37, 80], hand: [56, 50] }, far: { foot: [59, 92] } },
    finish: { shoulder: [58, 22], hip: [58, 49], near: { knee: [57, 71], foot: [43, 54], hand: [43, 51] }, far: { foot: [59, 92] }, arrows: [[[28, 72], [28, 54]]] },
  },
  hamstring: {
    name: 'Back of the thigh', reps: '30 s each side', works: 'Back of the thighs', group: 'stretch',
    steps: ['Put one heel on a low step, leg straight, toes up.', 'Lean forward from the hips with a flat back.', 'Stop when it pulls lightly behind the thigh, and breathe.'],
    watch: 'Don’t bounce, and don’t round your back.',
    sore: 'Bend the knee a little.',
    start: { shoulder: [52, 22], hip: [52, 50], near: { foot: [86, 77], hand: [58, 49] }, far: { foot: [50, 92] }, prop: 'step' },
    finish: { shoulder: [71, 31], hip: [51, 50], near: { foot: [86, 77], hand: [73, 59] }, far: { foot: [50, 92] }, prop: 'step', arrows: [[[80, 6], [98, 18]]] },
  },
  calf: {
    name: 'Calf at the wall', reps: '30 s each side', works: 'Calves', group: 'stretch',
    steps: ['Stand facing a wall and rest your hands on it.', 'Step one foot far back, that leg straight and its heel on the floor.', 'Bend the front knee until the back calf pulls lightly.'],
    watch: 'Keep the back heel down.',
    sore: 'If your wrist hurts, skip the wall: stand on a step and let one heel sink down.',
    start: { shoulder: [73, 21], hip: [71, 49], near: { hand: [101, 28], foot: [70, 92] }, prop: 'wall' },
    finish: { shoulder: [73, 31], hip: [58, 55], near: { hand: [101, 30], foot: [34, 92] }, far: { foot: [73, 92] }, prop: 'wall', arrows: [[[28, 62], [28, 82]]] },
  },
  hipflexor: {
    name: 'Front of the hip', reps: '30 s each side', works: 'Hips, tight after sitting or cycling', group: 'stretch',
    steps: ['Kneel on one knee, the other foot in front. Put something soft under the knee.', 'Tighten your bottom and stay upright.', 'Move your hips slowly forward until the front of the hip pulls lightly.'],
    watch: 'Don’t lean forward with your chest.',
    sore: 'Do it standing, with one foot far behind you.',
    start: { shoulder: [46, 40], hip: [46, 68], near: { foot: [72, 92], hand: [58, 60] }, far: { knee: [40, 90], foot: [18, 92] } },
    finish: { shoulder: [56, 42], hip: [57, 70], near: { foot: [72, 92], knee: [78, 71], hand: [71, 66] }, far: { knee: [40, 90], foot: [18, 92] }, arrows: [[[76, 40], [94, 40]]] },
  },
  figure4: {
    name: 'Bottom, lying down', reps: '30 s each side', works: 'Bottom and hips', group: 'stretch',
    steps: ['Lie on your back, knees bent.', 'Put one ankle on the other knee.', 'Hold the thigh of the lower leg and pull it gently towards you.'],
    watch: 'Head and shoulders stay on the floor.',
    sore: 'If pulling hurts your arm, just push the crossed knee gently away.',
    start: { ...LYING, near: { knee: [64, 67], foot: [77, 69], elbow: [48, 91], hand: [60, 91] }, far: { foot: [84, 92] } },
    finish: { ...LYING, near: { knee: [48, 70], foot: [62, 63], hand: [59, 72] }, far: { knee: [60, 65], foot: [82, 64] }, arrows: [[[76, 42], [60, 42]]] },
  },
  chest: {
    name: 'Open the chest', reps: '30 seconds', works: 'Chest and shoulders', group: 'stretch',
    steps: ['Stand tall and hold your hands together behind your back.', 'Pull your shoulders back and down.', 'Move your hands a little away from your back and breathe.'],
    watch: 'Look straight ahead and keep your ribs down.',
    sore: 'Don’t hold your hands; just turn your palms forward and pull your shoulders back.',
    start: { shoulder: [58, 21], hip: [58, 49], near: { hand: [54, 49], elbow: [49, 35], foot: [58, 92] } },
    finish: { shoulder: [60, 21], hip: [58, 49], near: { hand: [39, 41], foot: [58, 92] }, arrows: [[[34, 48], [20, 40]]] },
  },
  erg: {
    name: 'One rowing stroke', reps: 'Legs, back, arms. Then arms, back, legs', works: 'Legs, back and arms', group: 'rower',
    steps: ['Start with bent knees, straight arms and a tall back.', 'Push with your legs first. Your arms stay straight.', 'Then lean back a little and pull the handle to your lower ribs.', 'Go back slowly: arms, body, and your knees last.'],
    watch: 'Legs do most of the work. Don’t pull early with your arms.',
    sore: 'Wrist or elbow sore? Stop, and ride or walk instead. It counts just as much.',
    start: { shoulder: [74, 50], hip: [64, 77], near: { hand: [101, 60], foot: [90, 82] }, prop: 'rower' },
    finish: { shoulder: [38, 51], hip: [47, 77], near: { hand: [54, 64], foot: [90, 82] }, prop: 'rower', arrows: [[[86, 62], [64, 62]]] },
  },
  kneehug: {
    name: 'Hug your knees', reps: '30 seconds', works: 'Lower back', group: 'stretch',
    steps: ['Lie on your back.', 'Pull both knees towards your chest.', 'Breathe out slowly and let your back get heavy.'],
    watch: 'Head stays on the floor.',
    sore: 'Hold behind your thighs, or one knee at a time.',
    start: { ...LYING, near: { elbow: [48, 91], hand: [60, 91], foot: [84, 92] } },
    finish: { ...LYING, near: { knee: [52, 68], foot: [72, 74], hand: [57, 70] }, arrows: [[[78, 48], [62, 48]]] },
  },
};

for (const exercise of Object.values(EXERCISES)) {
  exercise.startSvg = Figure.draw(exercise.start);
  exercise.finishSvg = Figure.draw(exercise.finish);
}
