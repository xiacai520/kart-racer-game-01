// Turbo Lantern Grand Prix entry point: input (keyboard, mouse, touch),
// the menu / race / results state machine, sound cues from race events, and
// the fixed-step game loop. Simulation is in race.js, drawing in render.js.

import { DIFFICULTIES, createRace, stepRace } from "./race.js";
import { TRACKS } from "./track.js";
import { draw, menuRects, ordinal } from "./render.js";
import { SoundBank } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height;
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

const ui = {
  mode: "menu", trackIndex: 0, difficultyIndex: 1,
  paused: false, shot: Boolean(shot),
};
let state = null;
const keys = new Set();
const touch = { left: false, right: false, up: false, down: false, drift: false, item: false };
let itemQueued = false;

function newDemo() {
  state = createRace(TRACKS[ui.trackIndex], DIFFICULTIES[ui.difficultyIndex], 424242);
  state.phase = "racing";
  state.countdown = 0;
  // Warm the demo up so the menu opens mid-race, karts already spread out.
  for (let i = 0; i < 60 * 14; i++) stepRace(state, 1 / 60, null);
}

function startRace() {
  sound.unlock();
  sound.click();
  state = createRace(TRACKS[ui.trackIndex], DIFFICULTIES[ui.difficultyIndex],
    (Date.now() % 100000000) + 7);
  ui.mode = "race";
  ui.paused = false;
}

function playerInput() {
  const left = keys.has("ArrowLeft") || keys.has("KeyA") || touch.left;
  const right = keys.has("ArrowRight") || keys.has("KeyD") || touch.right;
  const up = keys.has("ArrowUp") || keys.has("KeyW") || touch.up;
  const down = keys.has("ArrowDown") || keys.has("KeyS") || touch.down;
  const input = {
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    throttle: up ? 1 : down ? -1 : 0,
    drift: keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("KeyK") || touch.drift,
    item: itemQueued || touch.item,
  };
  itemQueued = false;
  touch.item = false;
  return input;
}

function resetPlayerToTrack() {
  const player = state.karts[0];
  const s = state.track.samples[player.idx];
  player.x = s.x;
  player.y = s.y;
  player.angle = Math.atan2(s.ty, s.tx);
  player.vx = 0;
  player.vy = 0;
  player.spin = 0;
}

function handleEvents(events) {
  const player = state.karts[0];
  for (const ev of events) {
    const mine = ev.kart === player;
    switch (ev.type) {
      case "beep": sound.beep(false); break;
      case "go": sound.beep(true); break;
      case "pickup": if (mine) sound.pickup(); break;
      case "itemReady": if (mine) sound.itemReady(); break;
      case "boost": case "pad": case "golden": if (mine) sound.boost(); break;
      case "driftBoost": if (mine) sound.driftBoost(ev.level); break;
      case "hit": if (mine) sound.hit(); break;
      case "shield": if (mine) sound.shieldUp(); break;
      case "shieldPop": if (mine) sound.shieldPop(); break;
      case "launch": if (mine) sound.launch(); break;
      case "lap":
        if (mine) {
          sound.lap();
          state.message = `LAP ${ev.kart.lap}`;
          state.messageTimer = 1.4;
        }
        break;
      case "finalLap":
        if (mine) {
          sound.lap();
          state.message = "FINAL LAP!";
          state.messageTimer = 1.8;
        }
        break;
      case "finish":
        if (mine) {
          sound.fanfare();
          state.message = `${ordinal(ev.kart.place).toUpperCase()}!`;
          state.messageTimer = 3;
        }
        break;
      case "results": sound.setEngine(0, false); break;
    }
  }
}

// Screenshot staging (?shot=grid|race|drift|finish|menu): run the real
// simulation headlessly to a representative moment, then freeze on it.
function stageShot(kind) {
  ui.mode = kind === "menu" ? "menu" : "race";
  state = createRace(TRACKS[kind === "drift" ? 1 : 0], DIFFICULTIES[1], 20261223);
  if (kind === "grid") {
    state.countdown = 2.4;
    stepRace(state, 1 / 60, null);
    return;
  }
  state.phase = "racing";
  state.countdown = 0;
  const seconds = Number(params.get("t")) || (kind === "race" ? 21 : kind === "drift" ? 17 : kind === "finish" ? 400 : 16);
  for (let i = 0; i < 60 * seconds; i++) {
    stepRace(state, 1 / 60, null);
    if (kind === "finish" && state.phase === "results") break;
  }
  const player = state.karts[0];
  if (kind === "race") {
    player.item = "comet";
    player.roulette = 0;
    state.message = "";
  }
  if (kind === "drift") {
    player.boost = 1.2;
    player.shield = 6;
    player.item = "turbo";
  }
  if (kind === "finish" && state.phase !== "results") {
    // Autopilot should have finished; force the results screen if not.
    state.phase = "results";
  }
}

if (shot) stageShot(shot);
else newDemo();

let last = performance.now();
let accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!shot && !ui.paused) {
    accumulator += dt;
    const step = 1 / 60;
    while (accumulator >= step) {
      accumulator -= step;
      if (ui.mode === "menu") {
        stepRace(state, step, null);
        if (state.phase === "results") newDemo();
      } else {
        handleEvents(stepRace(state, step, playerInput()));
      }
    }
    const player = state.karts[0];
    sound.setEngine((player.speed || 0) / 640,
      ui.mode === "race" && state.phase === "racing" && !player.finished);
  }
  draw(ctx, W, H, state, ui);
}
requestAnimationFrame(frame);

window.addEventListener("keydown", (e) => {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code))
    e.preventDefault();
  sound.unlock();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (ui.mode === "menu") {
    if (e.code === "Digit1") { ui.trackIndex = 0; newDemo(); }
    if (e.code === "Digit2") { ui.trackIndex = 1; newDemo(); }
    if (e.code === "Digit3") { ui.trackIndex = 2; newDemo(); }
    if (e.code === "Enter" || e.code === "Space") startRace();
    return;
  }
  if (state.phase === "results") {
    if (e.code === "Enter") startRace();
    if (e.code === "Escape") { ui.mode = "menu"; newDemo(); }
    return;
  }
  if (e.code === "Space" || e.code === "KeyJ") itemQueued = true;
  if (e.code === "KeyR") resetPlayerToTrack();
  if (e.code === "KeyM") sound.muted = !sound.muted;
  if (e.code === "Escape" || e.code === "KeyP") ui.paused = !ui.paused;
  if (e.code === "KeyQ" && ui.paused) { ui.paused = false; ui.mode = "menu"; newDemo(); }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));

canvas.addEventListener("pointerdown", (e) => {
  sound.unlock();
  if (ui.mode !== "menu") return;
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * W;
  const y = ((e.clientY - rect.top) / rect.height) * H;
  const rects = menuRects(W, H);
  const hit = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  for (const card of rects.cards)
    if (hit(card)) { ui.trackIndex = card.index; sound.click(); newDemo(); return; }
  for (const diff of rects.diffs)
    if (hit(diff)) { ui.difficultyIndex = diff.index; sound.click(); return; }
  if (hit(rects.start)) startRace();
});

for (const button of document.querySelectorAll("#touch button")) {
  const key = button.dataset.k;
  const on = (e) => { e.preventDefault(); sound.unlock(); touch[key] = true; button.classList.add("on"); };
  const off = (e) => { e.preventDefault(); touch[key] = false; button.classList.remove("on"); };
  button.addEventListener("pointerdown", on);
  button.addEventListener("pointerup", off);
  button.addEventListener("pointercancel", off);
  button.addEventListener("pointerleave", off);
}

