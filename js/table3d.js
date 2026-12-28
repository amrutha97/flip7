// The game table in 3D. It is given one frame of a recorded game at a time and
// moves everything to match, so it works in any direction: play, step or scrub.
import { cardLabel, DECK_SIZE, TARGET, X2, FREEZE, SECOND } from './engine.js';
import { THREE, FONT, calm, canvasTexture, createStage } from './stage3d.js';

const CARD_W = 0.78;
const CARD_H = 1.12;
const HAND_WIDTH = 3.3;
const TILT = 0.4; // cards lean towards the viewer so they can be read
const CHIP = 10; // points per chip
const CHIP_H = 0.1;
const MAX_CHIPS = 60;
const TRACK_MAX = 50; // points at the far end of a player's track
const DECK = new THREE.Vector3(-0.65, 0, -0.1);
const DISCARD = new THREE.Vector3(0.65, 0, -0.1);
const STATUS = { stayed: 'Banked', frozen: 'Frozen', busted: 'Bust', flip7: 'Flip 7' };

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function cardFace(card, look) {
  return canvasTexture(256, 368, (c, w, h) => {
    const mod = card > 12 && card <= X2;
    const action = card >= FREEZE && card !== SECOND;
    let bg = '#fffdf8';
    let ink = `hsl(${210 - card * 17} 70% 36%)`;
    if (mod) { bg = '#fbbf24'; ink = '#27200a'; }
    if (card === SECOND) { bg = '#f9a8d4'; ink = '#500724'; }
    if (action) { bg = '#a5b4fc'; ink = '#1e1b4b'; }
    if (look === 'dup') { bg = '#dc2626'; ink = '#ffffff'; }
    if (look === 'dim') { bg = '#d4d4d8'; ink = '#71717a'; }
    c.fillStyle = bg;
    roundRect(c, 1, 1, w - 2, h - 2, 26); c.fill();
    c.fillStyle = ink; c.strokeStyle = ink;
    c.globalAlpha = 0.35; c.lineWidth = 4;
    roundRect(c, 16, 16, w - 32, h - 32, 16); c.stroke();
    c.globalAlpha = 1;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const words = cardLabel(card).split(' ');
    const size = words[0].length > 3 ? 54 : words[0].length > 2 ? 98 : 156;
    c.font = `800 ${size}px ${FONT}`;
    words.forEach((word, i) => c.fillText(word, w / 2, h / 2 + 6 + (i - (words.length - 1) / 2) * size * 1.1));
    if (words.length === 1) {
      c.font = `800 34px ${FONT}`;
      c.fillText(words[0], 48, 50);
      c.save(); c.translate(w - 48, h - 50); c.rotate(Math.PI); c.fillText(words[0], 0, 0); c.restore();
    }
  });
}

const cardBack = () => canvasTexture(256, 368, (c, w, h) => {
  c.fillStyle = '#18181b';
  roundRect(c, 1, 1, w - 2, h - 2, 26); c.fill();
  c.save();
  roundRect(c, 20, 20, w - 40, h - 40, 16); c.clip();
  c.strokeStyle = 'rgba(251,191,36,0.28)'; c.lineWidth = 3;
  for (let i = -h; i < w + h; i += 22) {
    c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h, h); c.moveTo(i, 0); c.lineTo(i - h, h); c.stroke();
  }
  c.restore();
  c.strokeStyle = '#fbbf24'; c.lineWidth = 5;
  roundRect(c, 20, 20, w - 40, h - 40, 16); c.stroke();
  c.fillStyle = '#18181b'; c.beginPath(); c.arc(w / 2, h / 2, 74, 0, 7); c.fill(); c.stroke();
  c.fillStyle = '#fbbf24'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `900 110px ${FONT}`;
  c.fillText('7', w / 2, h / 2 + 6);
});

// The cloth: a woven grain, a printed oval, and the name of the game.
const feltPrint = () => canvasTexture(2048, 1300, (c, w, h) => {
  const glow = c.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.55);
  glow.addColorStop(0, '#2f8a68'); glow.addColorStop(1, '#1d5a45');
  c.fillStyle = glow; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 60000; i++) {
    c.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    c.fillRect(Math.random() * w, Math.random() * h, 3, 1);
  }
  c.strokeStyle = 'rgba(253,230,138,0.55)'; c.lineWidth = 5;
  c.beginPath(); c.ellipse(w / 2, h / 2, w * 0.473, h * 0.465, 0, 0, 7); c.stroke();
  c.lineWidth = 2;
  c.beginPath(); c.ellipse(w / 2, h / 2, w * 0.464, h * 0.452, 0, 0, 7); c.stroke();
  c.fillStyle = 'rgba(253,230,138,0.5)'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `900 78px ${FONT}`;
  c.fillText('F L I P   7', w / 2, h * 0.625);
});

const wood = () => {
  const t = canvasTexture(1024, 128, (c, w, h) => {
    c.fillStyle = '#7c4a24'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) {
      c.strokeStyle = i % 3 ? 'rgba(50,24,8,0.16)' : 'rgba(222,160,100,0.16)';
      c.lineWidth = 1 + Math.random() * 2;
      const y = Math.random() * h;
      c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w / 3, y + 7, (2 * w) / 3, y - 7, w, y); c.stroke();
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(5, 1);
  return t;
};

const chipSide = (color) => canvasTexture(512, 32, (c, w, h) => {
  c.fillStyle = color; c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffffff';
  for (let i = 0; i < 8; i++) c.fillRect((i * w) / 8, 0, w / 22, h);
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, 0, w, 3); c.fillRect(0, h - 3, w, 3);
});
const chipTop = (color) => canvasTexture(256, 256, (c, w) => {
  const m = w / 2;
  c.fillStyle = color; c.beginPath(); c.arc(m, m, m, 0, 7); c.fill();
  c.strokeStyle = '#ffffff'; c.lineWidth = 26;
  for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(m, m, m - 13, (i * Math.PI) / 4, (i * Math.PI) / 4 + 0.28); c.stroke(); }
  c.lineWidth = 5; c.beginPath(); c.arc(m, m, m * 0.62, 0, 7); c.stroke();
  c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `800 84px ${FONT}`; c.fillText('10', m, m + 5);
});

export function createTable(el, { colors, onPick }) {
  const stage = createStage(el, { eye: [0, 14.8, 15.4], target: [0, 0, 0.55], aspect: 1.95, lens: 27, update });
  const { scene, wake } = stage;
  stage.onClick(onPick);

  // ---- Furniture ----
  const outline = [[0, -0.5], [0.9, -0.5], [1.045, -0.34], [1.075, -0.1], [1.055, 0.07], [1.02, 0.1], [0.99, 0.05], [0.985, -0.02]];
  const rim = new THREE.Mesh(
    new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 128),
    new THREE.MeshPhysicalMaterial({ map: wood(), roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.25 }),
  );
  rim.scale.set(8.25, 1.5, 5.3);
  rim.castShadow = true; rim.receiveShadow = true;
  const felt = new THREE.Mesh(
    new THREE.CircleGeometry(1, 128),
    new THREE.MeshStandardMaterial({ map: feltPrint(), roughness: 1, envMapIntensity: 0.35 }),
  );
  felt.rotation.x = -Math.PI / 2;
  felt.scale.set(8.2, 5.27, 1);
  felt.receiveShadow = true;
  const inlay = new THREE.Mesh(
    new THREE.TorusGeometry(1.032, 0.0045, 10, 160),
    new THREE.MeshStandardMaterial({ color: '#f5c451', metalness: 1, roughness: 0.25 }),
  );
  inlay.rotation.x = Math.PI / 2;
  inlay.scale.set(8.25, 5.3, 8);
  inlay.position.y = 0.14;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.6;
  floor.receiveShadow = true;
  scene.add(rim, felt, inlay, floor);

  // A lamp that follows the player in focus.
  const lamp = new THREE.SpotLight('#fff1c9', 160, 22, 0.24, 0.8, 1.6);
  lamp.position.set(0, 9, 1);
  scene.add(lamp, lamp.target);
  const lampGoal = new THREE.Vector3();

  // ---- Cards ----
  const outlineShape = new THREE.Shape();
  {
    const [x, y, r] = [CARD_W / 2, CARD_H / 2, 0.08];
    outlineShape.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r)
      .lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y)
      .lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r)
      .lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  }
  const THICK = 0.022;
  const slab = new THREE.ExtrudeGeometry(outlineShape, { depth: THICK, bevelEnabled: false, curveSegments: 6 });
  slab.translate(0, 0, -THICK / 2);
  const slabMaterial = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.8 });
  const plane = new THREE.PlaneGeometry(CARD_W, CARD_H);
  const paper = (map) => new THREE.MeshPhysicalMaterial({ map, alphaTest: 0.5, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const backMaterial = paper(cardBack());
  const faces = new Map();
  const face = (card, look) => {
    const key = `${card}:${look}`;
    if (!faces.has(key)) faces.set(key, paper(cardFace(card, look)));
    return faces.get(key);
  };

  function makeCard(card, seat) {
    const body = new THREE.Group();
    const flip = new THREE.Group();
    const front = new THREE.Mesh(plane, face(card, ''));
    front.position.z = THICK / 2 + 0.002;
    const back = new THREE.Mesh(plane, backMaterial);
    back.rotation.y = Math.PI;
    back.position.z = -THICK / 2 - 0.002;
    const core = new THREE.Mesh(slab, slabMaterial);
    core.castShadow = true;
    for (const m of [front, back, core]) m.userData.seat = seat;
    flip.add(front, back, core);
    flip.rotation.y = Math.PI;
    body.add(flip);
    body.rotation.x = -Math.PI / 2;
    body.position.set(DECK.x, pile.scale.y + 0.05, DECK.z);
    scene.add(body);
    return { card, body, flip, front, toss: Math.sin(card * 7.3 + seat) };
  }

  const edgeLines = canvasTexture(16, 128, (c, w, h) => {
    c.fillStyle = '#fafaf9'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
  });
  const pileSide = new THREE.MeshStandardMaterial({ map: edgeLines, roughness: 0.9 });
  const makePile = (at) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, 1, CARD_H), [0, 1, 2, 3, 4, 5].map((i) => (i === 2 ? backMaterial : pileSide)));
    m.position.copy(at);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const pile = makePile(DECK);
  const discards = makePile(DISCARD);
  const setPile = (m, cards) => {
    const h = Math.max(0.01, cards * 0.006);
    m.visible = cards > 0;
    m.scale.y = h;
    m.position.y = h / 2;
  };

  // ---- Seats ----
  const chipShape = new THREE.CylinderGeometry(0.31, 0.31, CHIP_H * 0.92, 36);
  const ringShape = new THREE.TorusGeometry(0.42, 0.024, 10, 56);
  const postShape = new THREE.CylinderGeometry(0.018, 0.018, 1, 8);
  const gold = new THREE.MeshStandardMaterial({ color: '#f5c451', metalness: 1, roughness: 0.25 });
  const matShape = new THREE.PlaneGeometry(HAND_WIDTH + 0.35, CARD_H + 0.3);
  const edgeShape = new THREE.PlaneGeometry(HAND_WIDTH + 0.55, CARD_H + 0.5);
  const trackShape = new THREE.RoundedBoxGeometry(HAND_WIDTH + 0.12, 0.07, 0.24, 3, 0.03);
  const fillShape = new THREE.BoxGeometry(1, 0.1, 0.14);
  fillShape.translate(0.5, 0, 0);
  const flagShape = new THREE.BoxGeometry(0.34, 0.2, 0.02);
  flagShape.translate(0.17, 0, 0);
  const trackMaterial = new THREE.MeshStandardMaterial({ color: '#17362b', roughness: 0.6 });
  const trackX = (points) => (Math.min(TRACK_MAX, points) / TRACK_MAX - 0.5) * HAND_WIDTH;
  let seats = [];

  function makeSeat(i, n) {
    const root = new THREE.Group();
    const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
    root.position.set(Math.cos(a) * 4.9, 0, Math.sin(a) * 3.05 - 0.15);
    scene.add(root);
    const add = (shape, material, x, y, z) => {
      const m = new THREE.Mesh(shape, material);
      m.position.set(x, y, z);
      root.add(m);
      return m;
    };
    const flat = (shape, y, color) => {
      const m = add(shape, new THREE.MeshStandardMaterial({ color, transparent: true, roughness: 0.9 }), 0, y, 0);
      m.rotation.x = -Math.PI / 2;
      m.receiveShadow = true;
      return m;
    };
    const mat = flat(matShape, 0.014, '#ffffff');
    mat.userData.seat = i;
    const edge = flat(edgeShape, 0.008, colors[i]);

    const side = chipSide(colors[i]);
    const top = chipTop(colors[i]);
    const chipX = -HAND_WIDTH / 2 - 0.66;
    const stack = (opacity) => {
      const make = (map) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.4, clearcoat: 0.5, transparent: opacity < 1, opacity });
      const face3 = make(top);
      const m = new THREE.InstancedMesh(chipShape, [make(side), face3, face3], MAX_CHIPS);
      const at = new THREE.Object3D();
      for (let k = 0; k < MAX_CHIPS; k++) {
        at.position.set(Math.sin(k * 5.1) * 0.018, (k + 0.5) * CHIP_H, Math.cos(k * 3.7) * 0.018);
        at.rotation.y = k * 0.9;
        at.updateMatrix();
        m.setMatrixAt(k, at.matrix);
      }
      m.position.set(chipX, 0, 0);
      m.castShadow = opacity === 1;
      m.receiveShadow = opacity === 1;
      m.frustumCulled = false;
      m.count = 0;
      root.add(m);
      return m;
    };
    const top200 = (TARGET / CHIP) * CHIP_H;
    add(ringShape, gold, chipX, top200, 0).rotation.x = Math.PI / 2;
    add(postShape, gold, chipX, top200 / 2, -0.42).scale.y = top200;

    // The climb: how far this hand has got, and the flag where they stop.
    const trackZ = CARD_H / 2 + 0.38;
    add(trackShape, trackMaterial, 0, 0.04, trackZ).receiveShadow = true;
    const fill = add(fillShape, new THREE.MeshStandardMaterial({ roughness: 0.35, emissiveIntensity: 0.35 }), -HAND_WIDTH / 2, 0.09, trackZ);
    const flag = new THREE.Group();
    const pole = new THREE.Mesh(postShape, gold);
    pole.scale.y = 0.62; pole.position.y = 0.31;
    const cloth = new THREE.Mesh(flagShape, new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.6 }));
    cloth.position.y = 0.52;
    pole.castShadow = true; cloth.castShadow = true;
    flag.add(pole, cloth);
    flag.position.z = trackZ;
    root.add(flag);

    const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
    label.scale.set(3.3, 0.62, 1);
    label.position.set(0, 0.05, trackZ + 0.52);
    label.renderOrder = 10;
    root.add(label);
    return {
      root, mat, edge, fill, flag, label, banked: stack(1), atRisk: stack(0.4),
      cards: new Map(), text: '', status: '', level: 0, goal: 0,
    };
  }

  function drawLabel(seat, i, name, p, winner) {
    const badge = winner ? 'Winner' : STATUS[p.status] ?? '';
    const text = [name, p.total, badge].join('|');
    if (text === seat.text) return;
    seat.text = text;
    seat.label.material.map?.dispose();
    seat.label.material.map = canvasTexture(640, 120, (c, w, h) => {
      c.fillStyle = 'rgba(255,255,255,0.97)';
      roundRect(c, 4, 4, w - 8, h - 8, 28); c.fill();
      c.strokeStyle = '#d4d4d8'; c.lineWidth = 3; c.stroke();
      c.fillStyle = colors[i];
      c.beginPath(); c.arc(44, h / 2, 14, 0, 7); c.fill();
      c.textBaseline = 'middle';
      c.textAlign = 'right'; c.fillStyle = '#18181b';
      c.font = `800 58px ${FONT}`;
      c.fillText(p.total, w - 30, h / 2 + 3);
      let right = w - 50 - c.measureText(p.total).width;
      if (badge) {
        c.font = `700 34px ${FONT}`;
        c.fillStyle = p.status === 'busted' ? '#dc2626' : winner || p.status === 'flip7' ? '#16a34a' : '#71717a';
        c.fillText(badge, right, h / 2 + 3);
        right -= c.measureText(badge).width + 20;
      }
      c.textAlign = 'left'; c.fillStyle = '#18181b';
      c.font = `600 44px ${FONT}`;
      c.fillText(name, 76, h / 2 + 3, right - 76);
    });
    seat.label.material.needsUpdate = true;
  }

  // ---- Movement ----
  const moves = new Map();
  const bursts = [];

  function move(c, to, duration, delay = 0, done = null) {
    moves.set(c, {
      from: c.body.position.clone(), to: to.at,
      rx: [c.body.rotation.x, to.rx], rz: [c.body.rotation.z, to.rz ?? 0], ry: [c.flip.rotation.y, to.ry],
      start: performance.now() + delay, duration: calm.matches ? 1 : duration, lift: to.lift ?? 0, done,
    });
  }

  // A spray of confetti or shards from a point on the table.
  function burst(at, palette, count, power) {
    if (calm.matches) return;
    const spots = new Float32Array(count * 3);
    const tints = new Float32Array(count * 3);
    const speed = [];
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const out = Math.random() * power;
      speed.push([Math.cos(a) * out, power * (0.7 + Math.random()), Math.sin(a) * out]);
      new THREE.Color(palette[k % palette.length]).toArray(tints, k * 3);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(spots, 3));
    shape.setAttribute('color', new THREE.BufferAttribute(tints, 3));
    const cloud = new THREE.Points(shape, new THREE.PointsMaterial({ size: 0.13, vertexColors: true, transparent: true }));
    cloud.position.copy(at);
    cloud.frustumCulled = false;
    scene.add(cloud);
    bursts.push({ cloud, speed, start: performance.now() });
  }

  const cool = new THREE.Color('#22c55e');
  const warm = new THREE.Color('#facc15');
  const danger = new THREE.Color('#ef4444');
  // Green well below 25 points, amber near it, red beyond.
  const heat = (points, out) => (points < 25
    ? out.copy(cool).lerp(warm, Math.max(0, (points - 8) / 17))
    : out.copy(warm).lerp(danger, Math.min(1, (points - 25) / 12)));

  function update(now) {
    for (const [c, m] of moves) {
      const t = Math.min(1, Math.max(0, (now - m.start) / m.duration));
      const e = 1 - (1 - t) ** 3;
      const mix = ([a, b]) => a + (b - a) * e;
      c.body.position.lerpVectors(m.from, m.to, e);
      c.body.position.y += Math.sin(Math.PI * e) * m.lift;
      c.body.rotation.x = mix(m.rx);
      c.body.rotation.z = mix(m.rz);
      c.flip.rotation.y = mix(m.ry);
      if (t === 1) { moves.delete(c); m.done?.(); }
    }
    let busy = moves.size > 0;
    for (const s of seats) {
      const gap = s.goal - s.level;
      if (Math.abs(gap) > 0.05 && !calm.matches) { s.level += gap * 0.16; busy = true; } else s.level = s.goal;
      s.fill.visible = s.level > 0.1;
      s.fill.scale.x = Math.max(0.001, (Math.min(TRACK_MAX, s.level) / TRACK_MAX) * HAND_WIDTH);
      heat(s.level, s.fill.material.color);
      s.fill.material.emissive.copy(s.fill.material.color);
    }
    const drift = lampGoal.distanceTo(lamp.target.position);
    if (drift > 0.02 && !calm.matches) { lamp.target.position.lerp(lampGoal, 0.12); busy = true; } else lamp.target.position.copy(lampGoal);
    for (let b = bursts.length - 1; b >= 0; b--) {
      const { cloud, speed, start } = bursts[b];
      const t = (now - start) / 1000;
      if (t > 1.4) {
        scene.remove(cloud); cloud.geometry.dispose(); cloud.material.dispose(); bursts.splice(b, 1);
        continue;
      }
      const spots = cloud.geometry.attributes.position;
      speed.forEach(([x, y, z], k) => spots.setXYZ(k, x * t, Math.max(0, y * t - 4.5 * t * t), z * t));
      spots.needsUpdate = true;
      cloud.material.opacity = 1 - (t / 1.4) ** 2;
      busy = true;
    }
    return busy;
  }

  // ---- Matching the table to a frame ----
  const drop = (c) => { moves.delete(c); scene.remove(c.body); };

  function clear() {
    for (const s of seats) {
      for (const c of s.cards.values()) drop(c);
      scene.remove(s.root);
      s.label.material.map?.dispose();
      for (const m of [...s.banked.material, ...s.atRisk.material]) { m.map?.dispose(); m.dispose(); }
    }
    seats = [];
  }

  const cold = new THREE.Color('#f4f4f5');
  const hot = new THREE.Color('#f87171');

  // `forward` is true for a single step on, which is when effects play.
  function show(frame, { names, stops, focus, winner, duration, forward }) {
    if (seats.length !== names.length) {
      clear();
      seats = names.map((_, i) => makeSeat(i, names.length));
    }
    const over = frame.type === 'score' || frame.type === 'end';
    let dealt = 0;
    let inHands = 0;
    frame.players.forEach((p, i) => {
      const seat = seats[i];
      const spot = seat.root.position;
      const bust = p.status === 'busted';
      const n = p.cards.length;
      inHands += n;
      const gap = Math.min(CARD_W + 0.04, (HAND_WIDTH - CARD_W) / Math.max(1, n - 1));
      const seen = {};
      const keep = new Set();
      p.cards.forEach((card, k) => {
        seen[card] = (seen[card] ?? 0) + 1;
        const key = `${card}:${seen[card]}`;
        keep.add(key);
        const isNew = !seat.cards.has(key);
        if (isNew) seat.cards.set(key, makeCard(card, i));
        const c = seat.cards.get(key);
        c.front.material = face(card, bust ? (k === n - 1 ? 'dup' : 'dim') : '');
        // A busted hand is knocked out of line.
        const at = new THREE.Vector3(
          spot.x + (k - (n - 1) / 2) * gap,
          (CARD_H / 2) * Math.sin(TILT) + 0.04 + k * 0.026,
          spot.z + (bust ? c.toss * 0.12 : 0),
        );
        move(c, { at, rx: -Math.PI / 2 + TILT, ry: 0, rz: bust ? c.toss * 0.22 : 0, lift: isNew ? 1.5 : 0 }, duration, isNew ? dealt++ * 45 : 0);
      });
      for (const [key, c] of seat.cards) {
        if (keep.has(key)) continue;
        seat.cards.delete(key);
        const at = new THREE.Vector3(DISCARD.x, 0.6, DISCARD.z);
        move(c, { at, rx: -Math.PI / 2, ry: Math.PI, lift: 0.9 }, duration, 0, () => drop(c));
      }

      seat.mat.material.color.copy(cold).lerp(hot, over || p.status !== 'active' || p.second ? 0 : Math.min(1, p.risk * 2));
      seat.mat.material.opacity = p.status === 'active' ? 0.95 : 0.5;
      seat.edge.visible = i === focus;
      seat.goal = p.hand;
      seat.flag.position.x = trackX(stops[i]);
      const banked = Math.min(MAX_CHIPS, Math.round(p.total / CHIP));
      seat.banked.count = banked;
      seat.atRisk.count = over ? 0 : Math.min(MAX_CHIPS, Math.round(p.hand / CHIP));
      seat.atRisk.position.y = banked * CHIP_H;
      drawLabel(seat, i, names[i], p, i === winner);

      if (forward && p.status !== seat.status) {
        const at = spot.clone().setY(0.5);
        if (bust) burst(at, ['#ef4444', '#991b1b', '#d4d4d8'], 70, 2.6);
        if (p.status === 'flip7') burst(at, ['#fbbf24', '#ffffff', colors[i]], 160, 4);
      }
      if (forward && i === winner) burst(spot.clone().setY(1), ['#fbbf24', '#ffffff', ...colors], 260, 5);
      seat.status = p.status;
    });
    lampGoal.copy(seats[focus].root.position);
    setPile(pile, frame.deckSize);
    setPile(discards, Math.max(0, DECK_SIZE - frame.deckSize - inHands));
    wake();
  }

  return { show, resetView: stage.reset };
}
