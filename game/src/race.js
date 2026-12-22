// Race simulation for Turbo Lantern Grand Prix: kart physics with drifting,
// eight racers (you plus seven AI), item boxes, homing comets, slip peels,
// bubble shields, boost pads and a three-lap finish. Rendering lives in
// render.js; this file only moves the world forward.

import { buildTrack, nearestSample, onShortcut, pointAt } from "./track.js";

export const RACERS = [
  { name: "You", color: "#e2483d", accent: "#ffd23f" },
  { name: "Pip", color: "#2e9be6", accent: "#ffffff" },
  { name: "Miso", color: "#f2a03d", accent: "#5b3a1e" },
  { name: "Juno", color: "#9b5de5", accent: "#f1fa8c" },
  { name: "Bolt", color: "#00b894", accent: "#eafff5" },
  { name: "Clover", color: "#57a639", accent: "#fff3b0" },
  { name: "Pepper", color: "#ef476f", accent: "#ffffff" },
  { name: "Rex", color: "#4361ee", accent: "#ffd23f" },
];

export const ITEMS = {
  turbo: { label: "Turbo Tank", icon: "T" },
  peel: { label: "Slip Peel", icon: "P" },
  comet: { label: "Homing Comet", icon: "C" },
  shield: { label: "Bubble Shield", icon: "S" },
  golden: { label: "Golden Comet", icon: "G" },
};

export const DIFFICULTIES = [
  { id: "rookie", label: "Rookie", aiSpeed: 0.9, aiSkill: 0.75 },
  { id: "pro", label: "Pro", aiSpeed: 0.985, aiSkill: 0.92 },
  { id: "legend", label: "Legend", aiSpeed: 1.045, aiSkill: 1.05 },
];

const TOP_SPEED = 445;
const BOOST_SPEED = 640;
export const TOTAL_LAPS = 3;

// Small deterministic RNG so demo/attract races look the same every load.
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function rollItem(place, rng) {
  const r = rng();
  if (place === 1) return r < 0.45 ? "peel" : r < 0.8 ? "shield" : "turbo";
  if (place <= 3) return r < 0.3 ? "comet" : r < 0.55 ? "turbo" : r < 0.8 ? "peel" : "shield";
  if (place <= 6) return r < 0.35 ? "comet" : r < 0.7 ? "turbo" : r < 0.85 ? "shield" : "golden";
  return r < 0.4 ? "golden" : r < 0.75 ? "turbo" : "comet";
}

export function createRace(trackDef, difficulty, seed = 1234567) {
  const track = buildTrack(trackDef);
  const rng = makeRng(seed);
  const karts = RACERS.map((r, i) => {
    // Two-wide starting grid just behind the line, player in slot 4.
    const slot = [3, 0, 1, 2, 4, 5, 6, 7][i];
    const row = Math.floor(slot / 2), col = slot % 2;
    const frac = 1 - (row * 0.017 + 0.014);
    const lane = (col === 0 ? -1 : 1) * trackDef.halfWidth * 0.42;
    const p = pointAt(track, frac, lane);
    return {
      ...r, isPlayer: i === 0,
      x: p.x, y: p.y, angle: p.angle, vx: 0, vy: 0,
      idx: p.idx, lateral: lane, arc: track.samples[p.idx].arc,
      progress: track.samples[p.idx].arc - track.length,
      lap: 1, place: i + 1, finished: false, finishTime: 0,
      item: null, roulette: 0, spin: 0, grace: 0, shield: 0, boost: 0,
      golden: 0, drifting: 0, driftCharge: 0, offroad: false,
      lapStart: 0, lastLap: 0, bestLap: 0, padCooldown: 0, itemCooldown: 2 + rng() * 4,
      ai: {
        skill: difficulty.aiSkill * (0.94 + rng() * 0.1),
        speed: difficulty.aiSpeed * (0.965 + rng() * 0.055),
        lane: (rng() * 2 - 1) * 0.55, lanePhase: rng() * 6.28,
        aggression: 0.4 + rng() * 0.6,
      },
    };
  });
  const boxes = [];
  for (const arc of trackDef.itemArcs)
    for (const laneFrac of [-0.5, 0, 0.5]) {
      const p = pointAt(track, arc, laneFrac * trackDef.halfWidth);
      boxes.push({ x: p.x, y: p.y, active: true, timer: 0, spin: rng() * 6.28 });
    }
  const pads = trackDef.boostArcs.map((arc, i) => {
    const p = pointAt(track, arc, (i % 2 === 0 ? -0.35 : 0.35) * trackDef.halfWidth);
    return { x: p.x, y: p.y, angle: p.angle };
  });
  return {
    track, def: trackDef, difficulty, rng, karts, boxes, pads,
    hazards: [], rockets: [], particles: [],
    phase: "countdown", countdown: 3.6, time: 0, raceClock: 0,
    message: "", messageTimer: 0, playerFinishAt: 0,
  };
}

function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function spawnParticles(state, x, y, n, opts) {
  for (let i = 0; i < n; i++) {
    const a = state.rng() * Math.PI * 2;
    const sp = (opts.speed || 60) * (0.4 + state.rng());
    state.particles.push({
      x, y, vx: Math.cos(a) * sp + (opts.vx || 0), vy: Math.sin(a) * sp + (opts.vy || 0),
      life: (opts.life || 0.6) * (0.6 + state.rng() * 0.7), maxLife: opts.life || 0.6,
      size: (opts.size || 5) * (0.6 + state.rng() * 0.8),
      color: opts.colors[Math.floor(state.rng() * opts.colors.length)],
      gravity: opts.gravity || 0, drag: opts.drag ?? 2,
    });
  }
  if (state.particles.length > 700) state.particles.splice(0, state.particles.length - 700);
}

// Steering/throttle for an AI kart (also drives the attract-mode demo).
function aiInput(state, kart) {
  const { track } = state;
  const speed = Math.hypot(kart.vx, kart.vy);
  const lookAhead = 14 + Math.floor(speed / 14);
  const targetIdx = (kart.idx + lookAhead) % track.count;
  const s = track.samples[targetIdx];
  // Racing line: swing wide before a bend, clip the inside through it.
  const laneWander = Math.sin(state.raceClock * 0.35 + kart.ai.lanePhase) * 0.22;
  const lane = (kart.ai.lane * 0.5 + laneWander - s.curve * 1.15) * state.def.halfWidth * 0.78;
  const tx = s.x + s.nx * lane, ty = s.y + s.ny * lane;
  const want = Math.atan2(ty - kart.y, tx - kart.x);
  const diff = angleWrap(want - kart.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const bend = Math.abs(track.samples[(kart.idx + 34) % track.count].curve);
  const cornerSpeed = 1 - Math.min(0.42, bend * 0.85) * (1.12 - kart.ai.skill * 0.35);
  const throttle = Math.abs(diff) > 1.15 ? -0.4 : cornerSpeed;
  const drift = Math.abs(diff) > 0.52 && speed > 300 && kart.ai.skill > 0.85;
  return { steer, throttle, drift, item: false };
}

function useItem(state, kart, events) {
  if (!kart.item || kart.spin > 0 || kart.finished) return;
  const item = kart.item;
  kart.item = null;
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  if (item === "turbo") {
    kart.boost = Math.max(kart.boost, 1.7);
    events.push({ type: "boost", kart });
  } else if (item === "golden") {
    kart.golden = 5.5;
    kart.boost = Math.max(kart.boost, 5.5);
    events.push({ type: "golden", kart });
  } else if (item === "shield") {
    kart.shield = 9;
    events.push({ type: "shield", kart });
  } else if (item === "peel") {
    state.hazards.push({
      x: kart.x - fx * 46, y: kart.y - fy * 46, owner: kart, age: 0, life: 45,
    });
    events.push({ type: "drop", kart });
  } else if (item === "comet") {
    // Target the racer one place ahead; from first place it flies straight.
    const ahead = state.karts
      .filter((k) => k !== kart && !k.finished && k.progress > kart.progress)
      .sort((a, b) => a.progress - b.progress)[0] || null;
    state.rockets.push({
      x: kart.x + fx * 44, y: kart.y + fy * 44,
      angle: kart.angle, speed: 520, owner: kart, target: ahead, life: 7,
    });
    events.push({ type: "launch", kart });
  }
}

function spinOut(state, kart, events, why) {
  // Brief post-hit grace stops chain spin-outs (comet into peel into
  // golden contact) from locking a kart out of the race entirely.
  if (kart.golden > 0 || kart.spin > 0 || kart.grace > 0 || kart.finished) return false;
  if (kart.shield > 0) {
    kart.shield = 0;
    events.push({ type: "shieldPop", kart });
    spawnParticles(state, kart.x, kart.y, 16,
      { colors: ["#7ef0d4", "#ffffff"], speed: 150, life: 0.5, size: 5 });
    return true;
  }
  kart.spin = 1.15;
  kart.grace = 2.4; // spin duration plus ~1.25s to get rolling again
  kart.boost = 0;
  kart.driftCharge = 0;
  events.push({ type: "hit", kart, why });
  spawnParticles(state, kart.x, kart.y, 18,
    { colors: ["#ffd23f", "#ffffff", "#e2483d"], speed: 170, life: 0.7, size: 6 });
  return true;
}

function stepKart(state, kart, input, dt, events) {
  const def = state.def;
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  let fwd = kart.vx * fx + kart.vy * fy;
  let lat = -kart.vx * fy + kart.vy * fx;

  const near = nearestSample(state.track, kart.x, kart.y, kart.idx);
  kart.idx = near.idx;
  kart.lateral = near.lateral;
  let delta = near.arc - kart.arc;
  const L = state.track.length;
  if (delta > L / 2) delta -= L;
  if (delta < -L / 2) delta += L;
  kart.arc = near.arc;
  if (state.phase === "racing" && !kart.finished) kart.progress += delta;

  kart.offroad = Math.abs(near.lateral) > def.halfWidth + 6 && !onShortcut(def, kart.x, kart.y);
  const onDirt = Math.abs(near.lateral) > def.halfWidth + 6 && onShortcut(def, kart.x, kart.y);

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.angle += dt * 9;
    fwd *= Math.max(0, 1 - dt * 3.2);
    lat *= Math.max(0, 1 - dt * 3.2);
  } else if (state.phase === "racing") {
    const speedFrac = Math.min(1, Math.abs(fwd) / TOP_SPEED);
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && fwd > 240;
    if (wantDrift && kart.drifting === 0) kart.drifting = Math.sign(input.steer);
    if (!input.drift || fwd < 170) {
      if (kart.drifting !== 0 && kart.driftCharge > 0.55) {
        const level = kart.driftCharge > 1.5 ? 2 : 1;
        kart.boost = Math.max(kart.boost, 0.55 + level * 0.45);
        events.push({ type: "driftBoost", kart, level });
      }
      kart.drifting = 0;
      kart.driftCharge = 0;
    }
    if (kart.drifting !== 0) {
      kart.driftCharge += dt;
      const sparkColor = kart.driftCharge > 1.5 ? ["#ff9f1c", "#ffd23f"]
        : kart.driftCharge > 0.55 ? ["#4cc9f0", "#ffffff"] : ["#e8e8e8"];
      spawnParticles(state, kart.x - fx * 26, kart.y - fy * 26, 2,
        { colors: sparkColor, speed: 40, vx: -kart.vx * 0.25, vy: -kart.vy * 0.25, life: 0.4, size: 4 });
    }
    const turnRate = (kart.drifting !== 0 ? 3.1 : 2.35) * (0.35 + 0.65 * Math.min(1, Math.abs(fwd) / 260));
    kart.angle += input.steer * turnRate * dt * (fwd < -5 ? -1 : 1);

    let cap = TOP_SPEED * (kart.isPlayer ? 1 : kart.ai.speed);
    // Gentle rubber-banding keeps the pack honest without feeling rigged.
    if (!kart.isPlayer) {
      const gap = state.karts[0].progress - kart.progress;
      cap *= 1 + Math.max(-0.035, Math.min(0.05, gap / 26000));
    }
    if (kart.boost > 0) cap = BOOST_SPEED;
    if (kart.offroad && kart.boost <= 0) cap *= 0.46;
    else if (onDirt && kart.boost <= 0) cap *= 0.82;

    if (input.throttle > 0) {
      const accel = (kart.boost > 0 ? 520 : 350) * input.throttle;
      if (fwd < cap) fwd = Math.min(cap, fwd + accel * dt);
    } else if (input.throttle < 0) {
      fwd += (fwd > 30 ? -560 : -240) * dt;
      fwd = Math.max(fwd, -150);
    }
    // Rolling drag toward the cap, stronger offroad.
    const drag = kart.offroad ? 1.5 : onDirt ? 0.55 : 0.32;
    if (fwd > cap) fwd = Math.max(cap, fwd - fwd * drag * dt * 1.6);
    fwd -= fwd * 0.12 * dt;
    if (kart.offroad && Math.abs(fwd) > 90 && state.rng() < 0.5)
      spawnParticles(state, kart.x, kart.y, 1,
        { colors: ["#8a6d3b", "#c9b458"], speed: 50, life: 0.55, size: 6 });
  }

  // Grip: kill sideways velocity fast on tarmac, slowly while drifting.
  const grip = kart.drifting !== 0 ? 2.1 : kart.offroad ? 4.5 : 8.5;
  lat *= Math.max(0, 1 - grip * dt);
  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  kart.vx = nfx * fwd - nfy * lat;
  kart.vy = nfy * fwd + nfx * lat;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = fwd;

  if (kart.boost > 0) {
    kart.boost -= dt;
    spawnParticles(state, kart.x - nfx * 34, kart.y - nfy * 34, 2,
      { colors: kart.golden > 0 ? ["#ffd23f", "#fff3b0"] : ["#ff9f1c", "#4cc9f0", "#ffffff"],
        speed: 30, vx: -kart.vx * 0.55, vy: -kart.vy * 0.55, life: 0.32, size: 7 });
  }
  if (kart.grace > 0) kart.grace -= dt;
  if (kart.shield > 0) kart.shield -= dt;
  if (kart.golden > 0) kart.golden -= dt;
  if (kart.padCooldown > 0) kart.padCooldown -= dt;

  // Boost pads.
  if (state.phase === "racing" && kart.padCooldown <= 0)
    for (const pad of state.pads)
      if (Math.hypot(pad.x - kart.x, pad.y - kart.y) < 52) {
        kart.boost = Math.max(kart.boost, 1.05);
        kart.padCooldown = 1.6;
        events.push({ type: "pad", kart });
        break;
      }

  // Item boxes.
  if (kart.roulette > 0) {
    kart.roulette -= dt;
    if (kart.roulette <= 0) {
      kart.item = rollItem(kart.place, state.rng);
      events.push({ type: "itemReady", kart });
    }
  } else if (state.phase === "racing" && !kart.item && !kart.finished) {
    for (const box of state.boxes) {
      if (box.active && Math.hypot(box.x - kart.x, box.y - kart.y) < 46) {
        box.active = false;
        box.timer = 6;
        kart.roulette = 0.9;
        events.push({ type: "pickup", kart });
        spawnParticles(state, box.x, box.y, 14,
          { colors: ["#ffd23f", "#ff5d8f", "#4cc9f0", "#ffffff"], speed: 130, life: 0.6, size: 5 });
        break;
      }
    }
  }

  // Lap / finish bookkeeping.
  const newLap = Math.floor(kart.progress / state.track.length) + 1;
  if (!kart.finished && newLap > kart.lap && state.phase === "racing") {
    const lapTime = state.raceClock - kart.lapStart;
    kart.lastLap = lapTime;
    if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
    kart.lapStart = state.raceClock;
    kart.lap = newLap;
    if (kart.progress >= TOTAL_LAPS * state.track.length) {
      kart.finished = true;
      kart.finishTime = state.raceClock;
      events.push({ type: "finish", kart });
      spawnParticles(state, kart.x, kart.y, 60,
        { colors: ["#ffd23f", "#ff5d8f", "#4cc9f0", "#57a639", "#ffffff"],
          speed: 260, life: 1.4, size: 6, gravity: 160 });
    } else {
      events.push({ type: kart.lap === TOTAL_LAPS ? "finalLap" : "lap", kart });
    }
  }
}

function updatePlaces(state) {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((k, i) => { k.place = i + 1; });
  return sorted;
}

// Advance the whole race. `playerInput` is null in attract/demo mode, where
// the AI drives the player's kart too. Returns the events that happened.
export function stepRace(state, dt, playerInput) {
  const events = [];
  state.time += dt;
  if (state.messageTimer > 0) state.messageTimer -= dt;

  if (state.phase === "countdown") {
    const before = Math.ceil(state.countdown);
    state.countdown -= dt;
    const after = Math.ceil(state.countdown);
    if (after !== before && after >= 1) events.push({ type: "beep", n: after });
    if (state.countdown <= 0) {
      state.phase = "racing";
      state.message = "GO!";
      state.messageTimer = 1.1;
      events.push({ type: "go" });
    }
  } else {
    state.raceClock += dt;
  }

  for (const kart of state.karts) {
    let input;
    if (kart.isPlayer && playerInput) input = playerInput;
    else input = aiInput(state, kart);
    if (state.phase === "countdown") input = { steer: 0, throttle: 0, drift: false };
    if (kart.finished) input = { ...aiInput(state, kart), throttle: 0.55 };
    stepKart(state, kart, input, dt, events);

    // AI decides when to fire its item.
    if (!kart.isPlayer || !playerInput) {
      kart.itemCooldown -= dt;
      if (kart.item && kart.itemCooldown <= 0 && state.phase === "racing") {
        const someoneAhead = state.karts.some(
          (k) => k !== kart && k.progress > kart.progress && k.progress - kart.progress < 900);
        if (kart.item !== "comet" || someoneAhead || kart.place === 1) {
          useItem(state, kart, events);
          kart.itemCooldown = 3 + state.rng() * 5 / kart.ai.aggression;
        }
      }
    } else if (playerInput.item) {
      useItem(state, kart, events);
      playerInput.item = false;
    }
  }

  // Kart-on-kart bumps: soft circle separation, golden karts spin victims.
  for (let i = 0; i < state.karts.length; i++)
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i], b = state.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 52) {
        const push = (52 - d) / 2, ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rel < 0) {
          a.vx += ux * rel * 0.55; a.vy += uy * rel * 0.55;
          b.vx -= ux * rel * 0.55; b.vy -= uy * rel * 0.55;
        }
        if (a.golden > 0) spinOut(state, b, events, "golden");
        if (b.golden > 0) spinOut(state, a, events, "golden");
      }
    }

  // Slip peels.
  for (const hz of state.hazards) {
    hz.age += dt;
    if (hz.age > 0.6)
      for (const kart of state.karts)
        if (Math.hypot(kart.x - hz.x, kart.y - hz.y) < 40 && spinOut(state, kart, events, "peel"))
          hz.life = 0;
  }
  state.hazards = state.hazards.filter((h) => (h.life -= dt) > 0);

  // Homing comets.
  for (const rocket of state.rockets) {
    rocket.life -= dt;
    if (rocket.target && !rocket.target.finished) {
      const want = Math.atan2(rocket.target.y - rocket.y, rocket.target.x - rocket.x);
      rocket.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, angleWrap(want - rocket.angle)));
    }
    rocket.speed = Math.min(760, rocket.speed + 420 * dt);
    rocket.x += Math.cos(rocket.angle) * rocket.speed * dt;
    rocket.y += Math.sin(rocket.angle) * rocket.speed * dt;
    spawnParticles(state, rocket.x, rocket.y, 1,
      { colors: ["#ff9f1c", "#ffd23f"], speed: 20, life: 0.35, size: 5 });
    for (const kart of state.karts) {
      if (kart === rocket.owner) continue;
      if (Math.hypot(kart.x - rocket.x, kart.y - rocket.y) < 44) {
        if (spinOut(state, kart, events, "comet")) rocket.life = 0;
        break;
      }
    }
  }
  state.rockets = state.rockets.filter((r) => r.life > 0);

  for (const box of state.boxes) {
    box.spin += dt * 2.4;
    if (!box.active && (box.timer -= dt) <= 0) box.active = true;
  }

  for (const p of state.particles) {
    p.life -= dt;
    p.vy += p.gravity * dt;
    p.vx *= Math.max(0, 1 - p.drag * dt);
    p.vy *= Math.max(0, 1 - p.drag * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  updatePlaces(state);
  const player = state.karts[0];
  if (player.finished && !state.playerFinishAt) state.playerFinishAt = state.raceClock;
  if (state.phase === "racing" &&
      (state.karts.every((k) => k.finished) ||
       (state.playerFinishAt && state.raceClock - state.playerFinishAt > 14))) {
    state.phase = "results";
    events.push({ type: "results" });
  }
  return events;
}

export function standings(state) {
  return updatePlaces(state);
}

export function formatTime(sec) {
  if (!sec || sec <= 0) return "--:--.---";
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, "0")}`;
}
