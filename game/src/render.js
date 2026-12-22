// Canvas rendering for Turbo Lantern Grand Prix: the island circuit with
// kerbs and lanterns, eight hand-drawn karts, items, particles, the HUD
// (position, lap counter, standings, minimap, item slot), the menu with its
// three track cards, countdown and results. Simulation lives in race.js.

import { ITEMS, TOTAL_LAPS, formatTime, standings } from "./race.js";
import { TRACKS, buildTrack } from "./track.js";

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

export function ordinal(n) {
  return n + (["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4)] || "th");
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Deterministic decoration scattered beside the road, cached per track.
const decoCache = new Map();
function decorations(state) {
  const id = state.def.id;
  if (decoCache.has(id)) return decoCache.get(id);
  let s = 987654321;
  const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const items = [];
  for (let i = 0; i < 150; i++) {
    const sample = state.track.samples[Math.floor(rng() * state.track.count)];
    const side = rng() < 0.5 ? -1 : 1;
    const off = state.def.halfWidth + 70 + rng() * 430;
    items.push({
      x: sample.x + sample.nx * side * off,
      y: sample.y + sample.ny * side * off,
      kind: rng(), size: 0.7 + rng() * 0.9, seed: rng(),
    });
  }
  decoCache.set(id, items);
  return items;
}

function centrelinePath(ctx, state, width, style, dash = null, dashOffset = 0) {
  const samples = state.track.samples;
  ctx.beginPath();
  for (let i = 0; i <= state.track.count; i += 3) {
    const p = samples[i % state.track.count];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash(dash || []);
  ctx.lineDashOffset = dashOffset;
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawWorld(ctx, state, cam) {
  const theme = state.def.theme;
  const hw = state.def.halfWidth;
  ctx.fillStyle = theme.surround;
  ctx.fillRect(cam.x - cam.vw / 2 - 40, cam.y - cam.vh / 2 - 40, cam.vw + 80, cam.vh + 80);

  // Island of ground around the circuit, with mown checker stripes.
  centrelinePath(ctx, state, hw * 2 + 640, theme.ground);
  ctx.save();
  ctx.beginPath();
  const samples = state.track.samples;
  for (let i = 0; i <= state.track.count; i += 3) {
    const p = samples[i % state.track.count];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.lineWidth = hw * 2 + 640;
  ctx.strokeStyle = theme.ground;
  ctx.clip();
  ctx.fillStyle = theme.groundAlt;
  const cell = 170;
  const x0 = Math.floor((cam.x - cam.vw / 2) / cell) * cell;
  const y0 = Math.floor((cam.y - cam.vh / 2) / cell) * cell;
  for (let x = x0; x < cam.x + cam.vw / 2 + cell; x += cell)
    for (let y = y0; y < cam.y + cam.vh / 2 + cell; y += cell)
      if (((x / cell + y / cell) % 2 + 2) % 2 === 0) ctx.fillRect(x, y, cell, cell);
  ctx.restore();

  // Dirt shortcut patch.
  const sc = state.def.shortcut;
  if (sc) {
    ctx.save();
    ctx.translate(sc.x, sc.y);
    ctx.rotate(sc.rot);
    ctx.fillStyle = theme.night ? "#4a3b2c" : "#b98d55";
    ctx.beginPath();
    ctx.ellipse(0, 0, sc.rx, sc.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = 5;
    ctx.setLineDash([16, 14]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Decorations under the road edge but over the ground.
  for (const d of decorations(state)) {
    if (Math.abs(d.x - cam.x) > cam.vw / 2 + 90 || Math.abs(d.y - cam.y) > cam.vh / 2 + 90) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(d.size, d.size);
    if (theme.night || d.kind > 0.78) {
      // Paper lantern on a post: the Grand Prix's signature.
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath(); ctx.ellipse(4, 26, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#4a3626";
      ctx.fillRect(-3, -6, 6, 34);
      const glow = ctx.createRadialGradient(0, -22, 2, 0, -22, 46);
      glow.addColorStop(0, "rgba(255,190,80,0.85)");
      glow.addColorStop(1, "rgba(255,190,80,0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, -22, 46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = d.seed > 0.5 ? "#ffb84d" : "#ff8f5d";
      ctx.beginPath(); ctx.ellipse(0, -22, 15, 19, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(120,50,10,0.55)";
      ctx.lineWidth = 2;
      for (const yy of [-32, -22, -12]) {
        ctx.beginPath(); ctx.ellipse(0, yy, 13, 5, 0, 0, Math.PI); ctx.stroke();
      }
    } else if (d.kind > 0.3) {
      // Round tree with a soft shadow.
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath(); ctx.ellipse(10, 14, 34, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#6b4a2b";
      ctx.fillRect(-4, 2, 8, 22);
      ctx.fillStyle = theme.deco;
      for (const [ox, oy, r] of [[0, -16, 30], [-20, -2, 21], [20, -2, 21], [0, 2, 24]]) {
        ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.beginPath(); ctx.arc(-10, -26, 13, 0, Math.PI * 2); ctx.fill();
    } else {
      // Tyre stack.
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath(); ctx.ellipse(4, 12, 24, 9, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i % 2 ? "#f2f2f2" : "#2b2b33";
        ctx.beginPath(); ctx.ellipse(0, 6 - i * 11, 21, 10, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#17171d";
        ctx.beginPath(); ctx.ellipse(0, 6 - i * 11, 9, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // Kerbs: alternating dashes peeking out from under the road edge.
  centrelinePath(ctx, state, hw * 2 + 30, theme.kerbB);
  centrelinePath(ctx, state, hw * 2 + 30, theme.kerbA, [46, 46]);
  // Asphalt, edge lines and centre dashes.
  centrelinePath(ctx, state, hw * 2, theme.road);
  centrelinePath(ctx, state, hw * 2 - 10, "rgba(255,255,255,0.10)");
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= state.track.count; i += 3) {
      const p = samples[i % state.track.count];
      const x = p.x + p.nx * side * (hw - 7), y = p.y + p.ny * side * (hw - 7);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.lineWidth = 5;
    ctx.strokeStyle = theme.roadEdge;
    ctx.globalAlpha = 0.85;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  centrelinePath(ctx, state, 6, "rgba(255,255,255,0.4)", [34, 42]);

  drawStartLine(ctx, state);
  drawPads(ctx, state);
  drawBoxes(ctx, state);
  drawHazards(ctx, state);
}

function drawStartLine(ctx, state) {
  const s = state.track.samples[0];
  const hw = state.def.halfWidth;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const cols = 8, cellW = (hw * 2) / cols, cellH = 17;
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 ? "#17171d" : "#f7f7f7";
      ctx.fillRect(-cellH + r * cellH, -hw + c * cellW, cellH, cellW);
    }
  // Starting grid slots behind the line.
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 4;
  for (let row = 0; row < 4; row++)
    for (const side of [-1, 1])
      ctx.strokeRect(-70 - row * 62, side * hw * 0.42 - 26, 56, 52);
  // Gantry posts and banner.
  ctx.fillStyle = "#2b2f3a";
  ctx.fillRect(-8, -hw - 46, 16, 46);
  ctx.fillRect(-8, hw, 16, 46);
  ctx.fillStyle = "rgba(226,72,61,0.94)";
  roundRect(ctx, -19, -hw - 40, 38, hw * 2 + 80, 10);
  ctx.fill();
  ctx.save();
  ctx.translate(0, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 25px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("TURBO LANTERN GP", 0, 2);
  ctx.restore();
  ctx.restore();
}

function drawPads(ctx, state) {
  for (const pad of state.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.75 + Math.sin(state.time * 6) * 0.25;
    ctx.fillStyle = `rgba(76,201,240,${0.35 * pulse})`;
    roundRect(ctx, -46, -40, 92, 80, 14);
    ctx.fill();
    ctx.fillStyle = "#bdf3ff";
    for (let i = 0; i < 3; i++) {
      const x = -30 + i * 26;
      ctx.beginPath();
      ctx.moveTo(x, -26); ctx.lineTo(x + 20, 0); ctx.lineTo(x, 26);
      ctx.lineTo(x + 9, 0); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function drawBoxes(ctx, state) {
  for (const box of state.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(state.time * 3 + box.spin) * 5;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.ellipse(0, 30 - bob, 26, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(Math.sin(box.spin) * 0.35);
    const grad = ctx.createLinearGradient(-28, -28, 28, 28);
    grad.addColorStop(0, "#ffd23f");
    grad.addColorStop(0.55, "#ff8f5d");
    grad.addColorStop(1, "#ff5d8f");
    ctx.fillStyle = grad;
    roundRect(ctx, -29, -29, 58, 58, 13);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 40px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, 3);
    ctx.restore();
  }
}

function drawHazards(ctx, state) {
  for (const hz of state.hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath(); ctx.ellipse(2, 10, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#f2c14e";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    for (const a of [-0.9, -0.3, 0.35, 0.95]) {
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.quadraticCurveTo(Math.sin(a) * 22, -14, Math.sin(a) * 30, 2 + Math.abs(a) * 8);
      ctx.stroke();
    }
    ctx.fillStyle = "#ffe9a3";
    ctx.beginPath(); ctx.arc(0, 2, 8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const rocket of state.rockets) {
    ctx.save();
    ctx.translate(rocket.x, rocket.y);
    ctx.rotate(rocket.angle);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 44);
    glow.addColorStop(0, "rgba(255,170,60,0.9)");
    glow.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd23f";
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 11 : 24, a = (i / 10) * Math.PI * 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fff3b0";
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawKart(ctx, state, kart) {
  const slip = Math.atan2(kart.vy, kart.vx);
  let visual = kart.angle;
  if (Math.hypot(kart.vx, kart.vy) > 120 && kart.spin <= 0) {
    let d = slip - kart.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    visual = kart.angle + Math.max(-0.5, Math.min(0.5, d)) * 0.45;
  }
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Shadow and golden aura.
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath(); ctx.ellipse(5, 12, 38, 20, visual, 0, Math.PI * 2); ctx.fill();
  if (kart.golden > 0) {
    const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, 74);
    glow.addColorStop(0, "rgba(255,210,63,0.75)");
    glow.addColorStop(1, "rgba(255,210,63,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 74, 0, Math.PI * 2); ctx.fill();
  }
  ctx.rotate(visual);
  // Wheels.
  ctx.fillStyle = "#17171d";
  for (const [wx, wy] of [[20, -27], [20, 27], [-22, -29], [-22, 29]]) {
    roundRect(ctx, wx - 11, wy - 8, 22, 16, 6);
    ctx.fill();
    ctx.fillStyle = "#8d93a5";
    ctx.beginPath(); ctx.arc(wx, wy, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#17171d";
  }
  // Body: nose, side pods, cockpit, spoiler.
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(42, 0);
  ctx.quadraticCurveTo(40, -17, 18, -19);
  ctx.lineTo(-14, -24);
  ctx.quadraticCurveTo(-34, -24, -34, -12);
  ctx.lineTo(-34, 12);
  ctx.quadraticCurveTo(-34, 24, -14, 24);
  ctx.lineTo(18, 19);
  ctx.quadraticCurveTo(40, 17, 42, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.moveTo(42, 0); ctx.lineTo(14, -8); ctx.lineTo(14, 8); ctx.closePath(); ctx.fill();
  roundRect(ctx, -38, -27, 12, 54, 5);
  ctx.fillStyle = kart.color;
  ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-38, -27, 12, 9);
  ctx.fillRect(-38, 18, 12, 9);
  // Seat and driver.
  ctx.fillStyle = "#23232c";
  roundRect(ctx, -20, -15, 30, 30, 9);
  ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.beginPath(); ctx.arc(-4, 0, 14.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath(); ctx.arc(-4, 0, 14.5, -0.7, 0.7); ctx.fill();
  ctx.fillStyle = "#1c2436";
  roundRect(ctx, 3, -10, 9, 20, 4);
  ctx.fill();
  // Steering wheel.
  ctx.strokeStyle = "#17171d";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(13, 0, 8, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  if (kart.shield > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.strokeStyle = "rgba(126,240,212,0.95)";
    ctx.fillStyle = "rgba(126,240,212,0.16)";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 52 + Math.sin(state.time * 7) * 3, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (kart.spin > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y - 52);
    ctx.fillStyle = "#ffd23f";
    ctx.font = `900 30px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("* * *", Math.sin(state.time * 10) * 5, 0);
    ctx.restore();
  }
  // Name plate; the player gets a bouncing marker instead.
  ctx.save();
  ctx.translate(kart.x, kart.y - 58);
  if (kart.isPlayer) {
    const bob = Math.sin(state.time * 6) * 4;
    ctx.fillStyle = "#ffd23f";
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-13, -16 + bob); ctx.lineTo(13, -16 + bob); ctx.lineTo(0, 2 + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.font = `700 17px ${FONT}`;
    ctx.textAlign = "center";
    const w = ctx.measureText(kart.name).width + 16;
    ctx.fillStyle = "rgba(16,19,31,0.55)";
    roundRect(ctx, -w / 2, -15, w, 24, 8);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(kart.name, 0, 3);
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(13,16,28,${alpha})`;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x, y, w, h, 0.55);
  const pts = state.def.points;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs) - 160, maxX = Math.max(...xs) + 160;
  const minY = Math.min(...ys) - 160, maxY = Math.max(...ys) + 160;
  const scale = Math.min((w - 28) / (maxX - minX), (h - 28) / (maxY - minY));
  const ox = x + w / 2 - ((minX + maxX) / 2) * scale;
  const oy = y + h / 2 - ((minY + maxY) / 2) * scale;
  ctx.beginPath();
  state.track.samples.forEach((p, i) => {
    if (i % 6) return;
    const px = ox + p.x * scale, py = oy + p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.lineWidth = 9;
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#39415e";
  ctx.stroke();
  for (const kart of state.karts) {
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? "#ffd23f" : "#ffffff";
    ctx.lineWidth = kart.isPlayer ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(ox + kart.x * scale, oy + kart.y * scale, kart.isPlayer ? 7 : 5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

function drawHud(ctx, W, H, state, ui) {
  const player = state.karts[0];
  // Position and lap, top left: the two numbers a racer reads at a glance.
  panel(ctx, 22, 20, 252, 118);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd23f";
  ctx.font = `900 62px ${FONT}`;
  const placeText = ordinal(player.place);
  ctx.fillText(placeText, 40, 84);
  const placeWidth = ctx.measureText(placeText).width;
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText("/ 8", 52 + placeWidth, 84);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 30px ${FONT}`;
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 40, 124);

  // Race clock and lap times, top centre.
  panel(ctx, W / 2 - 168, 20, 336, 84);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 38px ${FONT}`;
  ctx.fillText(formatTime(state.raceClock), W / 2, 62);
  ctx.font = `700 19px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText(
    player.bestLap ? `best ${formatTime(player.bestLap)}   last ${formatTime(player.lastLap)}`
      : state.def.name,
    W / 2, 90);

  // Live standings, top right.
  const rows = standings(state);
  panel(ctx, W - 238, 20, 216, 34 + rows.length * 30);
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = `900 17px ${FONT}`;
  ctx.fillText("STANDINGS", W - 218, 46);
  rows.forEach((kart, i) => {
    const y = 76 + i * 30;
    if (kart.isPlayer) {
      ctx.fillStyle = "rgba(255,210,63,0.25)";
      roundRect(ctx, W - 226, y - 20, 192, 27, 8);
      ctx.fill();
    }
    ctx.fillStyle = kart.color;
    roundRect(ctx, W - 218, y - 15, 20, 20, 5);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `${kart.isPlayer ? 900 : 700} 20px ${FONT}`;
    ctx.fillText(`${i + 1}. ${kart.name}`, W - 190, y + 1);
    if (kart.finished) {
      ctx.fillStyle = "#7ef0d4";
      ctx.font = `900 16px ${FONT}`;
      ctx.fillText("FIN", W - 78, y + 1);
    }
  });

  drawMinimap(ctx, state, 22, H - 218, 238, 196);

  // Item slot and speed, bottom right.
  panel(ctx, W - 252, H - 168, 230, 146);
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = `900 16px ${FONT}`;
  ctx.fillText("ITEM  [SPACE]", W - 137, H - 140);
  const slotX = W - 177, slotY = H - 128;
  const grad = ctx.createLinearGradient(slotX, slotY, slotX + 80, slotY + 80);
  grad.addColorStop(0, "#2b3350");
  grad.addColorStop(1, "#171c2e");
  ctx.fillStyle = grad;
  roundRect(ctx, slotX, slotY, 80, 80, 16);
  ctx.fill();
  ctx.strokeStyle = player.item ? "#ffd23f" : "rgba(255,255,255,0.3)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.font = `900 46px ${FONT}`;
  if (player.roulette > 0) {
    const icons = Object.values(ITEMS).map((i) => i.icon);
    ctx.fillStyle = "#ffd23f";
    ctx.fillText(icons[Math.floor(state.time * 14) % icons.length], W - 137, slotY + 57);
  } else if (player.item) {
    ctx.fillStyle = "#ffd23f";
    ctx.fillText(ITEMS[player.item].icon, W - 137, slotY + 57);
    ctx.font = `700 17px ${FONT}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(ITEMS[player.item].label, W - 137, H - 32);
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillText("?", W - 137, slotY + 57);
  }
  ctx.textAlign = "right";
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 44px ${FONT}`;
  const kmh = Math.round(Math.abs(player.speed || 0) * 0.55);
  ctx.fillText(`${kmh}`, W - 286, H - 58);
  ctx.font = `700 18px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillText("km/h", W - 286, H - 32);

  if (state.phase === "racing" && state.raceClock < 9 && !ui.shot) {
    ctx.textAlign = "center";
    ctx.font = `700 20px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 6;
    ctx.fillText("Arrows / WASD drive · SHIFT drift for a boost · SPACE item · R reset", W / 2, H - 26);
    ctx.shadowBlur = 0;
  }

  // Centre announcements: countdown, GO, final lap.
  if (state.phase === "countdown") {
    const n = Math.max(1, Math.ceil(state.countdown));
    ctx.textAlign = "center";
    ctx.font = `900 190px ${FONT}`;
    ctx.fillStyle = "#ffd23f";
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 14;
    const scale = 1 + (state.countdown % 1) * 0.12;
    ctx.save();
    ctx.translate(W / 2, H / 2 - 40);
    ctx.scale(scale, scale);
    ctx.strokeText(String(n), 0, 66);
    ctx.fillText(String(n), 0, 66);
    ctx.restore();
    ctx.font = `900 25px ${FONT}`;
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = 8;
    ctx.fillText(`${state.def.name} — ${TOTAL_LAPS} laps, first across the line wins`, W / 2, H / 2 + 120);
    ctx.shadowBlur = 0;
  } else if (state.messageTimer > 0 && state.message) {
    ctx.textAlign = "center";
    ctx.font = `900 92px ${FONT}`;
    ctx.fillStyle = "#7ef0d4";
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 12;
    ctx.strokeText(state.message, W / 2, H / 2 - 120);
    ctx.fillText(state.message, W / 2, H / 2 - 120);
  }
  if (ui.paused) {
    ctx.fillStyle = "rgba(10,12,22,0.62)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 72px ${FONT}`;
    ctx.fillText("PAUSED", W / 2, H / 2 - 10);
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText("Esc / P resume · M mute · Q quit to menu", W / 2, H / 2 + 44);
  }
}

// Clickable menu geometry, shared with main.js hit-testing.
export function menuRects(W, H) {
  const cards = TRACKS.map((_, i) => ({
    x: W / 2 - 510 + i * 350, y: 318, w: 320, h: 238, kind: "track", index: i,
  }));
  const diffs = [0, 1, 2].map((i) => ({
    x: W / 2 - 330 + i * 226, y: 584, w: 206, h: 52, kind: "diff", index: i,
  }));
  return { cards, diffs, start: { x: W / 2 - 190, y: 662, w: 380, h: 76, kind: "start" } };
}

const miniCache = new Map();
function drawTrackOutline(ctx, def, x, y, w, h) {
  if (!miniCache.has(def.id)) miniCache.set(def.id, buildTrack(def));
  const track = miniCache.get(def.id);
  const pts = def.points;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs) - 140, maxX = Math.max(...xs) + 140;
  const minY = Math.min(...ys) - 140, maxY = Math.max(...ys) + 140;
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY));
  const ox = x + w / 2 - ((minX + maxX) / 2) * scale;
  const oy = y + h / 2 - ((minY + maxY) / 2) * scale;
  ctx.beginPath();
  track.samples.forEach((p, i) => {
    if (i % 5) return;
    const px = ox + p.x * scale, py = oy + p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 17;
  ctx.strokeStyle = def.theme.kerbA;
  ctx.stroke();
  ctx.lineWidth = 11;
  ctx.strokeStyle = def.theme.road;
  ctx.stroke();
  const s0 = track.samples[0];
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(ox + s0.x * scale, oy + s0.y * scale, 6, 0, Math.PI * 2);
  ctx.fill();
}

function drawMenu(ctx, W, H, ui) {
  ctx.fillStyle = "rgba(10,13,26,0.58)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd23f";
  ctx.font = `900 84px ${FONT}`;
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 14;
  ctx.fillText("TURBO LANTERN", W / 2, 118);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 58px ${FONT}`;
  ctx.fillText("GRAND PRIX", W / 2, 182);
  ctx.shadowBlur = 0;
  ctx.font = `700 25px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fillText("Eight karts, three laps, one dirt shortcut. Drift for boost, grab a ? box, finish first.", W / 2, 230);
  ctx.font = `700 21px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillText("Pick a circuit (click or 1/2/3), then START. Arrows/WASD drive · SHIFT drift · SPACE item", W / 2, 266);

  const rects = menuRects(W, H);
  rects.cards.forEach((rect, i) => {
    const def = TRACKS[i];
    const selected = ui.trackIndex === i;
    ctx.fillStyle = selected ? "rgba(255,210,63,0.92)" : "rgba(18,22,38,0.88)";
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 20);
    ctx.fill();
    ctx.strokeStyle = selected ? "#ffffff" : "rgba(255,255,255,0.35)";
    ctx.lineWidth = selected ? 5 : 2;
    ctx.stroke();
    ctx.fillStyle = def.theme.ground;
    roundRect(ctx, rect.x + 14, rect.y + 14, rect.w - 28, 132, 14);
    ctx.fill();
    drawTrackOutline(ctx, def, rect.x + 20, rect.y + 18, rect.w - 40, 124);
    ctx.fillStyle = selected ? "#231a05" : "#ffffff";
    ctx.font = `900 30px ${FONT}`;
    ctx.fillText(def.name, rect.x + rect.w / 2, rect.y + 186);
    ctx.font = `700 19px ${FONT}`;
    ctx.fillStyle = selected ? "rgba(35,26,5,0.8)" : "rgba(255,255,255,0.75)";
    ctx.fillText(def.blurb, rect.x + rect.w / 2, rect.y + 216);
  });

  const labels = ["Rookie", "Pro", "Legend"];
  rects.diffs.forEach((rect, i) => {
    const selected = ui.difficultyIndex === i;
    ctx.fillStyle = selected ? "#e2483d" : "rgba(18,22,38,0.88)";
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 14);
    ctx.fill();
    ctx.strokeStyle = selected ? "#ffffff" : "rgba(255,255,255,0.35)";
    ctx.lineWidth = selected ? 4 : 2;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 26px ${FONT}`;
    ctx.fillText(labels[i], rect.x + rect.w / 2, rect.y + 36);
  });

  const st = rects.start;
  const grad = ctx.createLinearGradient(st.x, st.y, st.x, st.y + st.h);
  grad.addColorStop(0, "#57a639");
  grad.addColorStop(1, "#2f7d3c");
  ctx.fillStyle = grad;
  roundRect(ctx, st.x, st.y, st.w, st.h, 20);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 42px ${FONT}`;
  ctx.fillText("START RACE", W / 2, st.y + 52);
}

function drawResults(ctx, W, H, state) {
  ctx.fillStyle = "rgba(10,13,26,0.66)";
  ctx.fillRect(0, 0, W, H);
  const player = state.karts[0];
  const pw = 640, ph = 560, px = W / 2 - pw / 2, py = H / 2 - ph / 2;
  panel(ctx, px, py, pw, ph, 0.94);
  ctx.textAlign = "center";
  ctx.fillStyle = player.place === 1 ? "#ffd23f" : "#ffffff";
  ctx.font = `900 58px ${FONT}`;
  ctx.fillText(
    player.place === 1 ? "YOU WIN THE CUP!" : `YOU FINISHED ${ordinal(player.place).toUpperCase()}`,
    W / 2, py + 76);
  ctx.font = `700 23px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText(`${state.def.name} · ${state.difficulty.label} · best lap ${formatTime(player.bestLap)}`, W / 2, py + 114);
  standings(state).forEach((kart, i) => {
    const y = py + 162 + i * 42;
    if (kart.isPlayer) {
      ctx.fillStyle = "rgba(255,210,63,0.28)";
      roundRect(ctx, px + 34, y - 30, pw - 68, 40, 10);
      ctx.fill();
    }
    ctx.textAlign = "left";
    ctx.fillStyle = i === 0 ? "#ffd23f" : "#ffffff";
    ctx.font = `900 27px ${FONT}`;
    ctx.fillText(`${i + 1}.`, px + 56, y);
    ctx.fillStyle = kart.color;
    roundRect(ctx, px + 108, y - 24, 30, 30, 8);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `${kart.isPlayer ? 900 : 700} 27px ${FONT}`;
    ctx.fillText(kart.name, px + 154, y);
    ctx.textAlign = "right";
    ctx.font = `700 24px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : `lap ${Math.min(kart.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`,
      px + pw - 56, y);
  });
  ctx.textAlign = "center";
  ctx.fillStyle = "#7ef0d4";
  ctx.font = `900 26px ${FONT}`;
  ctx.fillText("ENTER race again · ESC back to menu", W / 2, py + ph - 34);
}

// One frame: world through the camera, then the right overlay for the mode.
export function draw(ctx, W, H, state, ui) {
  const player = state.karts[0];
  const focus = ui.mode === "menu"
    ? state.karts.reduce((a, b) => (b.progress > a.progress ? b : a))
    : player;
  const zoom = ui.mode === "menu" ? 0.52 : 0.92;
  const lookX = ui.mode === "menu" ? 0 : (player.vx || 0) * 0.32;
  const lookY = ui.mode === "menu" ? 0 : (player.vy || 0) * 0.32;
  const cam = {
    x: focus.x + lookX, y: focus.y + lookY,
    vw: W / zoom, vh: H / zoom,
  };
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cam.x, -cam.y);
  drawWorld(ctx, state, cam);
  // Particles under karts, then karts sorted so lower ones overlap naturally.
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  [...state.karts].sort((a, b) => a.y - b.y).forEach((kart) => drawKart(ctx, state, kart));
  ctx.restore();

  // Soft vignette for polish.
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  if (ui.mode === "menu") drawMenu(ctx, W, H, ui);
  else {
    drawHud(ctx, W, H, state, ui);
    if (state.phase === "results") drawResults(ctx, W, H, state);
  }
}
