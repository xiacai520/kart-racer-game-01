// Track definitions and centreline maths for Turbo Lantern Grand Prix.
// A track is a closed Catmull-Rom loop through control points; we sample it
// once into points with tangents, normals and arc lengths, and every kart
// measures its race progress against those samples.

export const TRACKS = [
  {
    id: "bay",
    name: "Lantern Bay",
    blurb: "Seaside sweepers + dirt cut",
    halfWidth: 92,
    theme: {
      ground: "#79b657", groundAlt: "#6cab4e", surround: "#3d7ea6",
      road: "#4a4f5c", roadEdge: "#f4f1e6", kerbA: "#e2483d", kerbB: "#f7f3e8",
      deco: "#2f7d3c", decoAlt: "#f2c14e", night: false,
    },
    points: [
      [0, -760], [520, -700], [880, -420], [900, -40], [620, 180],
      [700, 520], [380, 760], [-60, 700], [-420, 820], [-780, 560],
      [-700, 160], [-940, -160], [-760, -560], [-360, -700],
    ],
    // Dirt shortcut across the south-west hairpin: an ellipse of packed dirt
    // where the grass does not slow you down. Finding it is the lap-time trick.
    shortcut: { x: -560, y: 470, rx: 300, ry: 150, rot: -0.7 },
    itemArcs: [0.16, 0.38, 0.58, 0.82],
    boostArcs: [0.27, 0.68, 0.88],
  },
  {
    id: "canyon",
    name: "Ember Canyon",
    blurb: "Red-rock switchbacks",
    halfWidth: 82,
    theme: {
      ground: "#d9a05f", groundAlt: "#cf9450", surround: "#a85f36",
      road: "#5b4a44", roadEdge: "#ffe9c9", kerbA: "#b83a2e", kerbB: "#ffe9c9",
      deco: "#8c4a2d", decoAlt: "#3f7d4e", night: false,
    },
    points: [
      [0, -820], [420, -760], [640, -380], [300, -180], [560, 120],
      [880, 300], [760, 680], [300, 620], [60, 880], [-380, 700],
      [-300, 300], [-720, 420], [-900, 40], [-560, -260], [-700, -640],
      [-320, -760],
    ],
    shortcut: { x: 430, y: -60, rx: 260, ry: 130, rot: 0.9 },
    itemArcs: [0.12, 0.34, 0.55, 0.78],
    boostArcs: [0.22, 0.47, 0.88],
  },
  {
    id: "neon",
    name: "Neon Harbour",
    blurb: "Floodlit docks, fast and slippery",
    halfWidth: 88,
    theme: {
      ground: "#2b3350", groundAlt: "#262d47", surround: "#141a30",
      road: "#3a4060", roadEdge: "#7ef0d4", kerbA: "#ff5d8f", kerbB: "#e8fbff",
      deco: "#ffb84d", decoAlt: "#7ef0d4", night: true,
    },
    points: [
      [0, -780], [560, -640], [920, -260], [720, 140], [940, 480],
      [520, 800], [80, 620], [-300, 860], [-760, 640], [-620, 220],
      [-940, -80], [-680, -520], [-300, -640],
    ],
    shortcut: { x: -480, y: 430, rx: 280, ry: 140, rot: 0.6 },
    itemArcs: [0.14, 0.4, 0.62, 0.85],
    boostArcs: [0.3, 0.52, 0.9],
  },
];

const SAMPLES = 900;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Build the sampled centreline for a track definition.
export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < SAMPLES; i++) {
    const u = (i / SAMPLES) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const [x, y] = catmull(
      pts[(seg + n - 1) % n], pts[seg], pts[(seg + 1) % n], pts[(seg + 2) % n], t);
    samples.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, arc: 0, curve: 0 });
  }
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[i], b = samples[(i + 1) % SAMPLES];
    a.arc = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < SAMPLES; i++) {
    const prev = samples[(i + SAMPLES - 1) % SAMPLES];
    const next = samples[(i + 1) % SAMPLES];
    const a = samples[i];
    let dx = next.x - prev.x, dy = next.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    a.tx = dx / m; a.ty = dy / m;
    a.nx = -a.ty; a.ny = a.tx;
    // Signed curvature from the tangent swing, used by AI braking and drift hints.
    const ahead = samples[(i + 26) % SAMPLES];
    a.curve = Math.atan2(
      a.tx * ahead.ty - a.ty * ahead.tx,
      a.tx * ahead.tx + a.ty * ahead.ty);
  }
  return { def, samples, length, count: SAMPLES };
}

// Point at a fraction of the lap, offset sideways by `lane` world units.
export function pointAt(track, frac, lane = 0) {
  const idx = ((Math.floor(frac * track.count) % track.count) + track.count) % track.count;
  const s = track.samples[idx];
  return { x: s.x + s.nx * lane, y: s.y + s.ny * lane, idx, angle: Math.atan2(s.ty, s.tx) };
}

// Nearest centreline sample to (x, y), searching a window around `hint` so a
// kart can never teleport its progress to a far arm of the track. The window
// is wide enough that the dirt shortcut still registers as forward progress.
export function nearestSample(track, x, y, hint) {
  const N = track.count;
  let best = hint, bestD = Infinity;
  for (let k = -70; k <= 110; k++) {
    const i = ((hint + k) % N + N) % N;
    const s = track.samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  const s = track.samples[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { idx: best, lateral, arc: s.arc, dist: Math.sqrt(bestD) };
}

export function globalNearest(track, x, y) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < track.count; i += 4) {
    const s = track.samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return nearestSample(track, x, y, best);
}

// Is (x, y) on the dirt shortcut ellipse?
export function onShortcut(def, x, y) {
  const sc = def.shortcut;
  if (!sc) return false;
  const dx = x - sc.x, dy = y - sc.y;
  const c = Math.cos(-sc.rot), s = Math.sin(-sc.rot);
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return (lx * lx) / (sc.rx * sc.rx) + (ly * ly) / (sc.ry * sc.ry) <= 1;
}
