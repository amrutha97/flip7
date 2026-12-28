// What one more card is worth, as ground you can stand on. Each column is a
// hand: how many number cards it holds, and what they add up to. Above the
// waterline another card gains points on average; below it, it loses them.
import { THREE, calm, textSprite, createStage } from './stage3d.js';

const STEP = 0.9; // world size of one column
const RISE = 0.3; // world height of one point of value
const FLOOR = -9; // values are cut off here so the drop stays in view

const heightOf = (value) => (Math.max(FLOOR + 0.6, value) - FLOOR) * RISE;
const WATER = heightOf(0);

export function createLandscape(el, card, { colors }) {
  const width = (card.columns - 1) * STEP;
  const depth = card.rows.length * STEP;
  const X = (total) => (total / card.bucket) * STEP - width / 2;
  const Z = (held) => (held - 0.5) * STEP - depth / 2;
  const stage = createStage(el, { eye: [12, 16.5, 18.5], target: [-0.4, 1.9, -0.2], aspect: 1.9, lens: 24, spread: 8, update });
  const { scene, wake } = stage;

  const box = new THREE.RoundedBoxGeometry(STEP * 0.94, 1, STEP * 0.94, 2, 0.03);
  box.translate(0, 0.5, 0);
  const land = new THREE.Color();
  const value = new Map();
  for (const row of card.rows) {
    for (const cell of row.cells) {
      value.set(`${row.held}:${cell.col}`, cell.ev);
      if (cell.ev >= 0) land.set('#bbf7d0').lerp(new THREE.Color('#15803d'), Math.min(1, cell.ev / 7));
      else land.set('#fecaca').lerp(new THREE.Color('#b91c1c'), Math.min(1, -cell.ev / 12));
      const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: land.clone(), roughness: 0.7 }));
      m.scale.y = heightOf(cell.ev);
      m.position.set(X((cell.col + 0.5) * card.bucket), 0, Z(row.held));
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
    }
  }

  const water = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.7, WATER, depth + 0.7),
    new THREE.MeshPhysicalMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.3, roughness: 0.08, clearcoat: 1, depthWrite: false }),
  );
  water.position.y = WATER / 2 - 0.01;
  water.renderOrder = 5;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.14 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(water, ground);

  const put = (sprite, x, y, z) => { sprite.position.set(x, y, z); sprite.renderOrder = 12; scene.add(sprite); };
  for (let total = 0; total <= (card.columns - 1) * card.bucket; total += 10) {
    put(textSprite(String(total), { height: 0.42 }), X(total), 0.25, depth / 2 + 0.75);
  }
  put(textSprite('hand total in points', { height: 0.46, color: '#3f3f46' }), 0, 0.3, depth / 2 + 1.5);
  for (const row of card.rows) {
    put(textSprite(`${row.held} card${row.held > 1 ? 's' : ''}`, { height: 0.42 }), width / 2 + 1.1, 0.25, Z(row.held));
  }

  // ---- The hands in play ----
  const ball = new THREE.SphereGeometry(0.27, 32, 24);
  let pieces = [];

  function setPlayers(count) {
    for (const p of pieces) scene.remove(p.ball, p.fence);
    pieces = Array.from({ length: count }, (_, i) => {
      const marker = new THREE.Mesh(ball, new THREE.MeshPhysicalMaterial({ color: colors[i], roughness: 0.2, clearcoat: 1 }));
      marker.castShadow = true;
      marker.visible = false;
      const fence = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 1.5, depth + 0.4),
        new THREE.MeshStandardMaterial({ color: colors[i], transparent: true, opacity: 0.4, depthWrite: false }),
      );
      fence.renderOrder = 6;
      scene.add(marker, fence);
      return { ball: marker, fence, from: new THREE.Vector3(), to: new THREE.Vector3(), start: 0, duration: 1, sinking: false, shown: false };
    });
  }

  function update(now) {
    let busy = false;
    for (const p of pieces) {
      if (!p.shown) continue;
      const t = Math.min(1, (now - p.start) / p.duration);
      const e = 1 - (1 - t) ** 3;
      p.ball.position.lerpVectors(p.from, p.to, e);
      p.ball.position.y += Math.sin(Math.PI * e) * (p.sinking ? 0.4 : 1);
      if (t < 1) busy = true;
      else if (p.sinking) { p.shown = false; p.ball.visible = false; }
    }
    return busy;
  }

  // The grid was measured on hands of plain number cards, so a hand stands
  // where its number cards put it.
  function show(frame, { stops, duration }) {
    if (pieces.length !== frame.players.length) setPlayers(frame.players.length);
    const over = frame.type === 'score' || frame.type === 'end';
    frame.players.forEach((p, i) => {
      const piece = pieces[i];
      piece.fence.position.set(X(stops[i]) + (i - (pieces.length - 1) / 2) * 0.03, WATER + 0.75, 0);
      const numbers = p.cards.filter((c) => c <= 12);
      if (p.status === 'busted') numbers.pop();
      const held = Math.min(card.rows.length, numbers.length);
      const total = Math.min((card.columns - 1) * card.bucket - 0.5, numbers.reduce((a, b) => a + b, 0));
      const sinking = p.status === 'busted';
      if (!held || over || (sinking && !piece.shown)) {
        piece.shown = false;
        piece.ball.visible = false;
        return;
      }
      const ev = value.get(`${held}:${Math.floor(total / card.bucket)}`) ?? 0;
      const to = new THREE.Vector3(X(total), sinking ? -0.6 : heightOf(ev) + 0.27, Z(held) + (i - (pieces.length - 1) / 2) * 0.13);
      if (piece.shown && piece.to.equals(to)) return;
      if (piece.shown) piece.from.copy(piece.ball.position);
      else piece.from.copy(to).setY(to.y + 2.5);
      piece.to.copy(to);
      piece.sinking = sinking;
      piece.shown = true;
      piece.ball.visible = true;
      piece.start = performance.now();
      piece.duration = calm.matches ? 1 : duration * (sinking ? 1.6 : 1);
    });
    wake();
  }

  return { show, resetView: stage.reset };
}
