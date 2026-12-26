// The plan of a building's floor, drawn as a draughtsman draws one (data/plans.json): the
// outer wall a band hatched by what the house is built of, thinner walls between the
// rooms with a door in each and the arc its leaf swings through, the floor laid with
// boards, flags, cobbles or bare earth, a window in each outside wall, and the names of
// the rooms in the map's own lettering. Its furniture stands in it, seen from above
// (data/furniture.json), and the game's 5-foot squares are ruled over it when asked for.
import { TABLES } from '../gen/tables.js';
import { handMark } from './ink.js';
import { byWalls, materialOf, wallKind, isRound, sizeOf, doorsOf, furnish } from '../places/furnish.js';

const PLAN = TABLES.plans, FURN = TABLES.furniture;
// How far from its middle the outside of a plan's wall can lie (by the widest wall there
// is): what a plan is fitted to its page by.
const WIDEST = Math.max(PLAN.walls.other.thick, ...PLAN.walls.kinds.map((k) => k.thick));
export const planReach = (b) => b.w / 2 + WIDEST / 2;
const widths = new Map(); // how wide a room's name is, for each unit of its letters' height
// A number between 0 and 1 that is always the same for the same two whole numbers.
const dice = (a, b) => { let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return (h % 10007) / 10007; };

function sectorPath(ctx, r) {
  ctx.beginPath();
  if (r.a1 - r.a0 >= Math.PI * 2 - 1e-6) { ctx.arc(0, 0, r.r1, 0, Math.PI * 2); if (r.r0 > 0) { ctx.moveTo(r.r0, 0); ctx.arc(0, 0, r.r0, 0, Math.PI * 2, true); } return; }
  ctx.arc(0, 0, r.r1, r.a0, r.a1);
  ctx.arc(0, 0, r.r0, r.a1, r.a0, true);
  ctx.closePath();
}
const roomPath = (ctx, r) => { if (r.kind === 'sector') sectorPath(ctx, r); else { ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); } };
// The box a room lies in.
const boxOf = (r) => (r.kind === 'sector' ? { x: -r.r1, y: -r.r1, w: r.r1 * 2, h: r.r1 * 2 } : r);

// What a floor is laid with (data/plans.json, "floors").
function layOf(floor, floorIdx, material, room) {
  const F = PLAN.floors;
  if (room.court) return F.court;
  if (F.named[floor.name]) return F.named[floor.name];
  if (floorIdx > 0 && floor.name !== 'Cellar') return F.upper;
  return (byWalls(F.ground, material, null) || { lay: F.other }).lay;
}
// The lines of a laid floor, inside one room (the room is the clip).
function layFloor(ctx, lay, room, k, px) {
  const F = PLAN.floors, b = boxOf(room);
  ctx.strokeStyle = F.line; ctx.fillStyle = F.line; ctx.lineWidth = Math.max(0.018, 0.75 * px);
  ctx.beginPath();
  if (lay === 'planks') {
    if (F.plank / px < F.fine) return;
    // Boards the long way of the room, their ends butted at uneven lengths.
    const long = b.w >= b.h, across = long ? b.h : b.w, along = long ? b.w : b.h;
    for (let n = 1, u = F.plank; u < across; n++, u += F.plank) {
      if (long) { ctx.moveTo(b.x, b.y + u); ctx.lineTo(b.x + b.w, b.y + u); } else { ctx.moveTo(b.x + u, b.y); ctx.lineTo(b.x + u, b.y + b.h); }
    }
    for (let n = 0, u = 0; u < across; n++, u += F.plank) {
      for (let v = 0.6 + dice(k * 31 + n, 7) * 2.2; v < along - 0.3; v += 1.6 + dice(k * 31 + n, Math.round(v * 10)) * 2.4) {
        if (long) { ctx.moveTo(b.x + v, b.y + u); ctx.lineTo(b.x + v, b.y + Math.min(across, u + F.plank)); } else { ctx.moveTo(b.x + u, b.y + v); ctx.lineTo(b.x + Math.min(across, u + F.plank), b.y + v); }
      }
    }
    ctx.stroke();
  } else if (lay === 'flags') {
    const [fl, fw] = F.flag;
    if (fw / px < F.fine) return;
    // Flags in courses, each course's joints half a flag along from the last.
    for (let n = 0, y = b.y; y < b.y + b.h; n++, y += fw) {
      if (n) { ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, y); }
      for (let x = b.x + (n % 2 ? fl / 2 : fl) + (dice(k * 17 + n, 3) - 0.5) * 0.14; x < b.x + b.w - 0.1; x += fl) { ctx.moveTo(x, y); ctx.lineTo(x, Math.min(b.y + b.h, y + fw)); }
    }
    ctx.stroke();
  } else {
    // Cobbles or bare earth: stippled.
    const each = F.dot[lay] || 0.4, step = Math.sqrt(each);
    if (step / px < F.fine) return;
    const r = lay === 'cobbles' ? step * 0.2 : Math.max(0.016, 0.7 * px);
    let n = 0;
    for (let y = b.y + step / 2; y < b.y + b.h; y += step) for (let x = b.x + step / 2; x < b.x + b.w; x += step, n++) {
      const dx = (dice(k * 13 + n, 1) - 0.5) * step * 0.7, dy = (dice(k * 13 + n, 2) - 0.5) * step * 0.7;
      ctx.moveTo(x + dx + r, y + dy); ctx.arc(x + dx, y + dy, r, 0, 7);
    }
    if (lay === 'cobbles') ctx.stroke(); else ctx.fill();
  }
}

// A door in a wall: the opening, its leaf standing open and the arc the leaf swings
// through. (x, y) is the hinge, (ux, uy) the way along the wall to the other jamb and
// (vx, vy) the way the leaf opens; `thick` is the wall's width there.
function door(ctx, x, y, ux, uy, vx, vy, w, thick, floorCol, px) {
  const D = PLAN.doors, t = thick / 2 + px;
  ctx.fillStyle = floorCol; // (the wall is broken where the door is)
  ctx.beginPath();
  ctx.moveTo(x - vx * t, y - vy * t); ctx.lineTo(x + ux * w - vx * t, y + uy * w - vy * t); ctx.lineTo(x + ux * w + vx * t, y + uy * w + vy * t); ctx.lineTo(x + vx * t, y + vy * t);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = PLAN.ink; ctx.lineWidth = Math.max(0.03, 1.1 * px); ctx.lineCap = 'butt';
  // Its jambs...
  ctx.beginPath();
  ctx.moveTo(x - vx * t, y - vy * t); ctx.lineTo(x + vx * t, y + vy * t);
  ctx.moveTo(x + ux * w - vx * t, y + uy * w - vy * t); ctx.lineTo(x + ux * w + vx * t, y + uy * w + vy * t);
  // ...its leaf, open at a right angle...
  ctx.moveTo(x, y); ctx.lineTo(x + vx * w, y + vy * w);
  ctx.stroke();
  // ...and its swing.
  ctx.strokeStyle = D.swing; ctx.lineWidth = Math.max(0.016, 0.7 * px);
  const a0 = Math.atan2(vy, vx), a1 = Math.atan2(uy, ux);
  let d = a1 - a0; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  ctx.beginPath(); ctx.arc(x, y, w, a0, a0 + d, d < 0); ctx.stroke();
}

// The band of the outer wall: its face, its hatching by what it is built of, and its two
// edges. `band()` traces the band as two rings, the outer one and the inner (even-odd).
function outerWall(ctx, kind, band, edges, box, px) {
  const Wl = PLAN.walls;
  ctx.save();
  band(); ctx.clip('evenodd');
  ctx.fillStyle = kind.hatch === 'solid' ? PLAN.ink : Wl.face;
  ctx.fillRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2);
  if (kind.hatch === 'cross' || kind.hatch === 'diagonal') {
    if (kind.gap / px < Wl.fine) { ctx.fillStyle = Wl.wash; ctx.fillRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2); }
    else {
      ctx.strokeStyle = PLAN.ink; ctx.lineWidth = Math.max(0.014, 0.6 * px);
      ctx.beginPath();
      const span = box.w + box.h + 2;
      for (let u = -span; u < span; u += kind.gap) {
        ctx.moveTo(box.x + u, box.y - 1); ctx.lineTo(box.x + u + box.h + 2, box.y + box.h + 1);
        if (kind.hatch === 'cross') { ctx.moveTo(box.x + u + box.h + 2, box.y - 1); ctx.lineTo(box.x + u, box.y + box.h + 1); }
      }
      ctx.stroke();
    }
  } else if (kind.hatch === 'dots') {
    if (kind.gap / px < Wl.fine) { ctx.fillStyle = Wl.wash; ctx.fillRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2); }
    else {
      ctx.fillStyle = PLAN.ink; ctx.beginPath();
      const r = Math.max(0.02, 0.8 * px);
      for (let y = box.y; y < box.y + box.h; y += kind.gap) for (let x = box.x; x < box.x + box.w; x += kind.gap) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.strokeStyle = PLAN.ink; ctx.lineWidth = Math.max(0.035, 1.2 * px); ctx.lineJoin = 'miter';
  edges();
}

// The game's squares, from the inside corner of the walls outward, so that the rooms
// begin on a line (a round house has one through its middle).
export function squaresOf(b, detail, floorIdx) {
  const { W, H } = sizeOf(b), T = wallKind(detail).thick, u = PLAN.grid.size, round = isRound(detail.floors[floorIdx]);
  const x = round ? 0 : -W / 2 + T / 2, y = round ? 0 : -H / 2 + T / 2, R = Math.min(W, H) / 2;
  const reach = round ? { x0: -R - T / 2, y0: -R - T / 2, x1: R + T / 2, y1: R + T / 2 } : { x0: -W / 2 - T / 2, y0: -H / 2 - T / 2, x1: W / 2 + T / 2, y1: H / 2 + T / 2 };
  // (The whole squares that hold the building, outer walls and all.)
  return { u, x0: x + Math.floor((reach.x0 - x) / u + 1e-6) * u, y0: y + Math.floor((reach.y0 - y) / u + 1e-6) * u, x1: x + Math.ceil((reach.x1 - x) / u - 1e-6) * u, y1: y + Math.ceil((reach.y1 - y) / u - 1e-6) * u };
}
function rule(ctx, b, detail, floorIdx, colour, width) {
  const G = squaresOf(b, detail, floorIdx), u = G.u, m = 4;
  ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.setLineDash([]);
  ctx.beginPath();
  for (let x = G.x0 - m * u; x <= G.x1 + m * u + 0.01; x += u) { ctx.moveTo(x, G.y0 - m * u); ctx.lineTo(x, G.y1 + m * u); }
  for (let y = G.y0 - m * u; y <= G.y1 + m * u + 0.01; y += u) { ctx.moveTo(G.x0 - m * u, y); ctx.lineTo(G.x1 + m * u, y); }
  ctx.stroke();
}
// One piece of furniture, seen from above: its shapes from the table, each filled with
// its stuff and drawn round in ink. Too small for its lines to be told apart, it is only
// its outline.
function thing(ctx, t, px) {
  const P = FURN.pieces[t.a], small = Math.min(t.w, t.d) / px < FURN.least.pixels;
  ctx.save();
  ctx.translate(t.x, t.y); ctx.rotate(t.t); ctx.translate(-t.w / 2, -t.d / 2);
  ctx.strokeStyle = FURN.line; ctx.lineWidth = Math.max(0.018, (small ? 0.6 : 0.85) * px); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const [kind, ...v] of small ? P.draw.filter((q) => q[0] !== 'line') : P.draw) {
    ctx.beginPath();
    if (kind === 'line') { for (let k = 0; k < v.length; k += 2) ctx[k ? 'lineTo' : 'moveTo'](v[k] * t.w, v[k + 1] * t.d); }
    else if (kind === 'box') ctx.rect(v[0] * t.w, v[1] * t.d, v[2] * t.w, v[3] * t.d);
    else ctx.arc(v[0] * t.w, v[1] * t.d, v[2], 0, Math.PI * 2);
    if (kind !== 'line') { ctx.fillStyle = FURN.tones[(kind === 'box' ? v[4] : v[3]) || P.tone]; ctx.fill(); }
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBuilding(ctx, b, detail, floorIdx, cam, opts) {
  const px = 1 / cam.s, Wl = PLAN.walls;
  ctx.fillStyle = PLAN.sheet;
  ctx.fillRect(-500, -500, 1000, 1000);
  const floor = detail.floors[floorIdx];
  const { W, H } = sizeOf(b), material = materialOf(detail), kind = wallKind(detail), T = kind.thick;
  const round = isRound(floor), R = Math.min(W, H) / 2;
  // The game's squares, faint under everything.
  if (!opts.squares) rule(ctx, b, detail, floorIdx, PLAN.grid.line, px);
  // The floors of the rooms, and what each is laid with.
  const tint = (r) => (r.court ? PLAN.court : PLAN.rooms[r.label] || PLAN.floor);
  floor.rooms.forEach((r, k) => {
    ctx.fillStyle = tint(r);
    roomPath(ctx, r); ctx.fill();
    ctx.save(); roomPath(ctx, r); ctx.clip();
    if (/^(Stairs|Steps)/.test(r.label) && r.kind !== 'sector') {
      // A flight of steps: its treads, and a line up the middle to the top.
      const S = PLAN.stairs, horiz = r.w > r.h;
      ctx.strokeStyle = S.line; ctx.lineWidth = Math.max(0.03, 0.9 * px);
      ctx.beginPath();
      for (let u = S.tread; u < (horiz ? r.w : r.h); u += S.tread) {
        if (horiz) { ctx.moveTo(r.x + u, r.y); ctx.lineTo(r.x + u, r.y + r.h); } else { ctx.moveTo(r.x, r.y + u); ctx.lineTo(r.x + r.w, r.y + u); }
      }
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, m = S.tread * 0.9;
      if (horiz) { ctx.moveTo(r.x + m, cy); ctx.lineTo(r.x + r.w - m, cy); ctx.moveTo(r.x + r.w - m * 2, cy - m * 0.7); ctx.lineTo(r.x + r.w - m, cy); ctx.lineTo(r.x + r.w - m * 2, cy + m * 0.7); }
      else { ctx.moveTo(cx, r.y + r.h - m); ctx.lineTo(cx, r.y + m); ctx.moveTo(cx - m * 0.7, r.y + m * 2); ctx.lineTo(cx, r.y + m); ctx.lineTo(cx + m * 0.7, r.y + m * 2); }
      ctx.stroke();
    } else layFloor(ctx, layOf(floor, floorIdx, material, r), r, k, px);
    ctx.restore();
  });
  // The walls between the rooms.
  ctx.strokeStyle = PLAN.ink; ctx.lineWidth = Math.max(Wl.inner, 1.2 * px); ctx.lineJoin = 'miter';
  for (const r of floor.rooms) { roomPath(ctx, r); ctx.stroke(); }
  // The doors between the rooms (places/furnish.js): each leaf opens into its room.
  const D = PLAN.doors, doors = doorsOf(b, detail, floorIdx), street = doors.find((d) => d.street);
  for (const d of doors) if (!d.street) door(ctx, d.x, d.y, d.ux, d.uy, d.vx, d.vy, d.w, Math.max(Wl.inner, 1.2 * px), tint(d.room), px);
  // The outer wall.
  if (round) {
    outerWall(ctx, kind, () => { ctx.beginPath(); ctx.arc(0, 0, R + T / 2, 0, Math.PI * 2); ctx.moveTo(R - T / 2, 0); ctx.arc(0, 0, R - T / 2, 0, Math.PI * 2); },
      () => { ctx.beginPath(); ctx.arc(0, 0, R + T / 2, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, R - T / 2, 0, Math.PI * 2); ctx.stroke(); },
      { x: -R - T, y: -R - T, w: (R + T) * 2, h: (R + T) * 2 }, px);
  } else {
    outerWall(ctx, kind, () => { ctx.beginPath(); ctx.rect(-W / 2 - T / 2, -H / 2 - T / 2, W + T, H + T); ctx.rect(-W / 2 + T / 2, -H / 2 + T / 2, W - T, H - T); },
      () => { ctx.strokeRect(-W / 2 - T / 2, -H / 2 - T / 2, W + T, H + T); ctx.strokeRect(-W / 2 + T / 2, -H / 2 + T / 2, W - T, H - T); },
      { x: -W / 2 - T, y: -H / 2 - T, w: W + T * 2, h: H + T * 2 }, px);
    // A window in each outside wall of a room that is long enough for one: a break in
    // the hatching with a line down the middle of it.
    const Wn = PLAN.windows;
    if (!Wn.not.includes(floor.name)) {
      const win = (x, y, ux, uy) => { // (x, y) the middle of the window on the wall's line; (ux, uy) along the wall
        const vx = -uy, vy = ux, hw = Wn.width / 2, t = T / 2;
        ctx.fillStyle = PLAN.floor;
        ctx.beginPath(); ctx.moveTo(x - ux * hw - vx * t, y - uy * hw - vy * t); ctx.lineTo(x + ux * hw - vx * t, y + uy * hw - vy * t); ctx.lineTo(x + ux * hw + vx * t, y + uy * hw + vy * t); ctx.lineTo(x - ux * hw + vx * t, y - uy * hw + vy * t); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = PLAN.ink; ctx.lineWidth = Math.max(0.03, px);
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - ux * hw, y - uy * hw); ctx.lineTo(x + ux * hw, y + uy * hw); ctx.stroke();
      };
      const edge = 0.02;
      for (const r of floor.rooms) {
        if (r.court || r.kind === 'sector') continue;
        // (Not where the street door is, in the front wall on the ground floor.)
        const front = street && Math.abs(r.x + r.w / 2 - (street.x + street.w / 2)) < (street.w + Wn.width) / 2 + 0.2;
        if (r.w >= Wn.wall) {
          if (Math.abs(r.y + H / 2) < edge) win(r.x + r.w / 2, -H / 2, 1, 0);
          if (Math.abs(r.y + r.h - H / 2) < edge && !front) win(r.x + r.w / 2, H / 2, 1, 0);
        }
        if (r.h >= Wn.wall) {
          if (Math.abs(r.x + W / 2) < edge) win(-W / 2, r.y + r.h / 2, 0, 1);
          if (Math.abs(r.x + r.w - W / 2) < edge) win(W / 2, r.y + r.h / 2, 0, 1);
        }
      }
    }
  }
  // The street door, on the ground floor: in the middle of the front wall, with its sill.
  if (floorIdx === 0) {
    const dy = street.y, w = street.w;
    door(ctx, street.x, dy, 1, 0, 0, -1, w, T, PLAN.floor, px);
    ctx.fillStyle = D.sill; ctx.fillRect(street.x, dy + T / 2 - Math.max(0.05, 1.4 * px), w, Math.max(0.1, 2.8 * px));
  }
  // What stands in the rooms, and the game's squares ruled over all of it.
  const things = opts.things === false ? [] : furnish(b, detail, floorIdx);
  for (const t of things) thing(ctx, t, px);
  if (opts.squares) rule(ctx, b, detail, floorIdx, PLAN.grid.over, px * PLAN.grid.wide);
  // The room the reader has picked out.
  if (opts.selRoom) handMark(ctx, px, (inset) => {
    const r = opts.selRoom;
    if (r.kind !== 'sector') ctx.rect(r.x + inset + px, r.y + inset + px, r.w - 2 * inset - 2 * px, r.h - 2 * inset - 2 * px);
    else if (r.a1 - r.a0 >= Math.PI * 2 - 1e-6) ctx.arc(0, 0, Math.max(0.01, r.r1 - inset), 0, Math.PI * 2);
    else { ctx.arc(0, 0, Math.max(0.01, r.r1 - inset), r.a0, r.a1); ctx.arc(0, 0, r.r0 + (r.r0 > 0 ? inset : 0), r.a1, r.a0, true); ctx.closePath(); }
  });
  // The names of the rooms, each as large as its room allows (on two lines where that
  // lets it be larger), with the floor's own colour round the letters so that they read
  // over the boards and the swing of a door.
  const Lb = PLAN.labels;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const wide = (t) => { let w = widths.get(t); if (w === undefined) { ctx.font = `100px ${Lb.font}`; w = ctx.measureText(t).width / 100; if (widths.size > 4000) widths.clear(); widths.set(t, w); } return w; };
  if (opts.names !== false) for (const r of floor.rooms) {
    let x = r.x + r.w / 2, y = r.y + r.h / 2, w = r.w, h = r.h;
    if (r.kind === 'sector') {
      const am = (r.a0 + r.a1) / 2, rm = r.r0 > 0 ? (r.r0 + r.r1) / 2 : 0;
      x = Math.cos(am) * rm; y = Math.sin(am) * rm;
      w = r.r0 > 0 ? Math.min((r.r1 - r.r0) * 1.5, (r.a1 - r.a0) * rm * 0.9) : r.r1 * 1.5; h = r.r0 > 0 ? Math.min(r.r1 - r.r0, (r.a1 - r.a0) * rm) * 0.8 : r.r1;
      // (No wider than the round wall leaves room for at that height.)
      const lim = Math.sqrt(Math.max(0, (r.r1 - 0.1) ** 2 - y * y));
      w = Math.min(w, 2 * Math.min(lim - x, lim + x));
    }
    const room = Math.max(0.1, w - T - 0.3), words = r.label.split(' '), half = Math.ceil(words.length / 2);
    const sets = [[r.label]];
    if (words.length > 1) sets.push([words.slice(0, half).join(' '), words.slice(half).join(' ')]);
    let best = null;
    for (const lines of sets) {
      const fs = Math.min(Lb.most * px, room / Math.max(...lines.map(wide)), (h * 0.78) / (lines.length * 1.12));
      if (!best || fs > best.fs * 1.08) best = { fs, lines };
    }
    if (best.fs * cam.s < Lb.least) continue;
    // (The name steps aside for the furniture: of the places it could stand in the room,
    // the one with least under it, and the nearest to the middle of those.)
    if (things.length) {
      const tw = Math.max(...best.lines.map(wide)) * best.fs / 2, th = best.lines.length * best.fs * 0.56, reach = Math.hypot(w, h) / 2 + 2;
      const near = things.filter((t) => Math.hypot(t.x - x, t.y - y) < reach && !FURN.pieces[t.a].flat), k = round ? 0.5 : 1;
      let least = Infinity, spot = [0, 0];
      const mx = Math.max(0, (w - T) / 2 - tw - 0.1) * k, my = Math.max(0, (h - T) / 2 - th - 0.1) * k;
      for (let v = -4; v <= 4; v++) for (let u = -2; u <= 2; u++) {
        const ox = (mx * u) / 2, oy = (my * v) / 4;
        let under = Math.hypot(ox, oy) * 0.02;
        for (const t of near) { const c = Math.abs(Math.cos(t.t)), s = Math.abs(Math.sin(t.t)), hw = (t.w * c + t.d * s) / 2, hd = (t.w * s + t.d * c) / 2; under += Math.max(0, Math.min(t.x + hw, x + ox + tw) - Math.max(t.x - hw, x + ox - tw)) * Math.max(0, Math.min(t.y + hd, y + oy + th) - Math.max(t.y - hd, y + oy - th)); }
        if (under < least - 1e-9) { least = under; spot = [ox, oy]; }
      }
      x += spot[0]; y += spot[1];
    }
    ctx.font = `${best.fs}px ${Lb.font}`;
    ctx.strokeStyle = tint(r); ctx.lineWidth = best.fs * 0.3; ctx.fillStyle = Lb.color;
    best.lines.forEach((t, n) => { const ly = y + (n - (best.lines.length - 1) / 2) * best.fs * 1.12; ctx.strokeText(t, x, ly); ctx.fillText(t, x, ly); });
  }
  if (opts.scale === false) return;
  // The scale, drawn over the plan at its left: so many of the game's squares, lettered in feet.
  const S = PLAN.scale, sx = -W / 2 - T / 2, sy = -(round ? R : H / 2) - T / 2 - Math.max(0.55, 16 * px), unit = PLAN.grid.size, tick = Math.max(0.1, 3.5 * px);
  ctx.strokeStyle = PLAN.ink; ctx.fillStyle = PLAN.ink; ctx.lineWidth = Math.max(0.03, px);
  ctx.beginPath();
  ctx.moveTo(sx, sy); ctx.lineTo(sx + unit * S.squares, sy);
  for (let k = 0; k <= S.squares; k++) { ctx.moveTo(sx + unit * k, sy - tick); ctx.lineTo(sx + unit * k, sy + tick); }
  ctx.stroke();
  for (let k = 0; k < S.squares; k += 2) ctx.fillRect(sx + unit * k, sy - tick * 0.45, unit, tick * 0.9);
  const size = 11 * px;
  ctx.font = S.font.replace('{size}', size); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
  for (let k = 0; k <= S.squares; k++) ctx.fillText(k ? `${k * S.feet}${k === S.squares ? ' ft' : ''}` : '0', sx + unit * k + (k === S.squares ? size * 0.5 : 0), sy - tick - 3 * px);
}

export function roomHit(detail, floorIdx, x, y) {
  const rooms = detail.floors[floorIdx].rooms;
  const d = Math.hypot(x, y);
  let a = Math.atan2(y, x);
  for (const r of rooms) {
    if (r.kind !== 'sector') continue;
    if (d < r.r0 || d > r.r1) continue;
    if (r.a1 - r.a0 >= Math.PI * 2 - 1e-6) return r;
    let aa = a;
    while (aa < r.a0) aa += Math.PI * 2;
    while (aa > r.a0 + Math.PI * 2) aa -= Math.PI * 2;
    if (aa <= r.a1) return r;
  }
  return rooms.find((r) => r.kind !== 'sector' && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
}
