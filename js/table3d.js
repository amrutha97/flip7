// The game table in 3D. It is given one frame of a recorded game at a time and
// moves the cards to match, so it works in any direction: play, step or scrub.
// Three.js 0.188.0, bundled with esbuild to just the classes named THREE.* here
// plus OrbitControls. Using another class means rebuilding the bundle.
import * as THREE from '../vendor/three.bundle.js';
import { cardLabel, DECK_SIZE, TARGET, X2, FREEZE, SECOND } from './engine.js';

const CARD_W = 0.78;
const CARD_H = 1.12;
const HAND_WIDTH = 3.3;
const TILT = 0.4; // cards lean towards the viewer so they can be read
const CHIP = 10; // points per chip
const CHIP_H = 0.09;
const MAX_CHIPS = 60;
const DECK = new THREE.Vector3(-0.65, 0, 0);
const DISCARD = new THREE.Vector3(0.65, 0, 0);
const STATUS = { stayed: 'Banked', frozen: 'Frozen', busted: 'Bust', flip7: 'Flip 7' };
const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function cardFace(card, look) {
  return canvasTexture(256, 368, (c, w, h) => {
    const mod = card > 12 && card <= X2;
    const action = card >= FREEZE && card !== SECOND;
    let bg = '#ffffff';
    let ink = `hsl(${210 - card * 17} 65% 36%)`;
    if (mod) { bg = '#fbbf24'; ink = '#27200a'; }
    if (card === SECOND) { bg = '#f9a8d4'; ink = '#500724'; }
    if (action) { bg = '#a5b4fc'; ink = '#1e1b4b'; }
    if (look === 'dup') { bg = '#dc2626'; ink = '#ffffff'; }
    if (look === 'dim') { bg = '#d4d4d8'; ink = '#71717a'; }
    c.fillStyle = bg;
    roundRect(c, 3, 3, w - 6, h - 6, 26); c.fill();
    c.strokeStyle = 'rgba(24,24,27,0.3)'; c.lineWidth = 5; c.stroke();
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    const words = cardLabel(card).split(' ');
    const size = words[0].length > 3 ? 56 : words[0].length > 2 ? 104 : 164;
    c.font = `800 ${size}px ${FONT}`;
    words.forEach((word, i) => c.fillText(word, w / 2, h / 2 + (i - (words.length - 1) / 2) * size * 1.1));
  });
}

const cardBack = () => canvasTexture(256, 368, (c, w, h) => {
  c.fillStyle = '#18181b';
  roundRect(c, 3, 3, w - 6, h - 6, 26); c.fill();
  c.strokeStyle = '#fafafa'; c.lineWidth = 6;
  roundRect(c, 22, 22, w - 44, h - 44, 16); c.stroke();
  c.fillStyle = '#fbbf24'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `900 170px ${FONT}`;
  c.fillText('7', w / 2, h / 2 + 8);
});

export function createTable(el, { colors, onPick }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  el.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 2, 0.1, 100);
  camera.position.set(0, 11, 10.4);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0.65);
  controls.enableZoom = false; // leave the wheel to the page
  controls.enablePan = false;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = 1.35;
  controls.update();
  controls.saveState();
  renderer.domElement.style.touchAction = 'pan-y';

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd4d4d8, 2.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(-5, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 8, bottom: -8 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const disc = (rx, rz, h, y, color) => {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, h, 96),
      new THREE.MeshStandardMaterial({ color, roughness: 0.95 }),
    );
    m.scale.set(rx, 1, rz);
    m.position.y = y;
    m.receiveShadow = true;
    scene.add(m);
  };
  disc(8.5, 5.5, 0.4, -0.23, '#e4e4e7');
  disc(8.2, 5.2, 0.4, -0.2, '#3f7d67');

  // ---- Shared card parts ----
  const plane = new THREE.PlaneGeometry(CARD_W, CARD_H);
  const paper = (map) => new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.7 });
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
    const back = new THREE.Mesh(plane, backMaterial);
    back.rotation.y = Math.PI;
    back.position.z = -0.006;
    front.castShadow = true;
    front.userData.seat = seat;
    back.userData.seat = seat;
    flip.add(front, back);
    flip.rotation.y = Math.PI;
    body.add(flip);
    body.rotation.x = -Math.PI / 2;
    body.position.set(DECK.x, pile.position.y * 2 + 0.05, DECK.z);
    scene.add(body);
    return { card, body, flip, front };
  }

  const pileMaterial = [0, 1, 2, 3, 4, 5].map((i) => (i === 2 ? backMaterial : new THREE.MeshStandardMaterial({ color: '#f4f4f5' })));
  const makePile = (at) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, 1, CARD_H), pileMaterial);
    m.position.copy(at);
    m.castShadow = true;
    scene.add(m);
    return m;
  };
  const pile = makePile(DECK);
  const discards = makePile(DISCARD);
  const setPile = (m, cards) => {
    const h = Math.max(0.01, cards * 0.012);
    m.visible = cards > 0;
    m.scale.y = h;
    m.position.y = h / 2;
  };

  // ---- Seats ----
  const chipShape = new THREE.CylinderGeometry(0.3, 0.3, CHIP_H * 0.86, 28);
  const ringShape = new THREE.TorusGeometry(0.4, 0.022, 8, 48);
  const postShape = new THREE.CylinderGeometry(0.018, 0.018, 1, 8);
  const matShape = new THREE.PlaneGeometry(HAND_WIDTH + 0.35, CARD_H + 0.3);
  const edgeShape = new THREE.PlaneGeometry(HAND_WIDTH + 0.55, CARD_H + 0.5);
  let seats = [];

  function flat(shape, x, y, z) {
    const m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  }

  function makeSeat(i, n) {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
    const x = Math.cos(a) * 4.9;
    const z = Math.sin(a) * 3.1;
    const mat = flat(matShape, x, 0.012, z);
    mat.userData.seat = i;
    const edge = flat(edgeShape, x, 0.006, z);
    edge.material.color.set(colors[i]);

    const stack = (opacity) => {
      const m = new THREE.InstancedMesh(chipShape, new THREE.MeshStandardMaterial({
        roughness: 0.6, transparent: opacity < 1, opacity,
      }), MAX_CHIPS);
      const at = new THREE.Matrix4();
      const light = new THREE.Color(colors[i]).lerp(new THREE.Color('#ffffff'), 0.45);
      for (let k = 0; k < MAX_CHIPS; k++) {
        m.setMatrixAt(k, at.makeTranslation(0, (k + 0.5) * CHIP_H, 0));
        m.setColorAt(k, k % 2 ? light : new THREE.Color(colors[i]));
      }
      m.position.set(x - HAND_WIDTH / 2 - 0.62, 0, z);
      m.castShadow = opacity === 1;
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      return m;
    };
    const ring = new THREE.Mesh(ringShape, new THREE.MeshBasicMaterial({ color: '#fbbf24' }));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x - HAND_WIDTH / 2 - 0.62, (TARGET / CHIP) * CHIP_H, z);
    const post = new THREE.Mesh(postShape, ring.material);
    post.position.set(ring.position.x, ring.position.y / 2, z - 0.4);
    post.scale.y = ring.position.y;
    scene.add(ring, post);

    const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
    label.scale.set(3.3, 0.62, 1);
    label.position.set(x, 0.1, z + 1.02);
    label.renderOrder = 10;
    scene.add(label);
    return { x, z, mat, edge, ring, post, label, banked: stack(1), atRisk: stack(0.4), cards: new Map(), text: '' };
  }

  function drawLabel(seat, i, name, p, winner) {
    const badge = winner ? 'Winner' : STATUS[p.status] ?? '';
    const text = [name, p.total, badge].join('|');
    if (text === seat.text) return;
    seat.text = text;
    seat.label.material.map?.dispose();
    seat.label.material.map = canvasTexture(640, 120, (c, w, h) => {
      c.fillStyle = 'rgba(255,255,255,0.96)';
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

  // ---- Movement. Frames are drawn only while something is moving. ----
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const moves = new Map();
  let ticking = false;

  function move(c, to, duration, delay = 0, done = null) {
    moves.set(c, {
      from: c.body.position.clone(), to: to.at, rx0: c.body.rotation.x, rx1: to.rx,
      ry0: c.flip.rotation.y, ry1: to.ry, start: performance.now() + delay,
      duration: still.matches ? 1 : duration, lift: to.lift ?? 0, done,
    });
    wake();
  }
  function wake() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(tick);
  }
  function tick(now) {
    for (const [c, m] of moves) {
      const t = Math.min(1, Math.max(0, (now - m.start) / m.duration));
      const e = 1 - (1 - t) ** 3;
      c.body.position.lerpVectors(m.from, m.to, e);
      c.body.position.y += Math.sin(Math.PI * e) * m.lift;
      c.body.rotation.x = m.rx0 + (m.rx1 - m.rx0) * e;
      c.flip.rotation.y = m.ry0 + (m.ry1 - m.ry0) * e;
      if (t === 1) { moves.delete(c); m.done?.(); }
    }
    renderer.render(scene, camera);
    ticking = moves.size > 0;
    if (ticking) requestAnimationFrame(tick);
  }
  controls.addEventListener('change', wake);

  // ---- Matching the table to a frame ----
  const drop = (c) => { moves.delete(c); scene.remove(c.body); };

  function clear() {
    for (const s of seats) {
      for (const c of s.cards.values()) drop(c);
      for (const m of [s.mat, s.edge, s.ring, s.post, s.label, s.banked, s.atRisk]) {
        scene.remove(m);
        m.material.map?.dispose();
        m.material.dispose();
      }
    }
    seats = [];
  }

  const cold = new THREE.Color('#f4f4f5');
  const hot = new THREE.Color('#f87171');

  function show(frame, { names, focus, winner, duration }) {
    if (seats.length !== names.length) {
      clear();
      seats = names.map((_, i) => makeSeat(i, names.length));
    }
    const over = frame.type === 'score' || frame.type === 'end';
    let dealt = 0;
    let inHands = 0;
    frame.players.forEach((p, i) => {
      const seat = seats[i];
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
        const bust = p.status === 'busted';
        c.front.material = face(card, bust ? (k === n - 1 ? 'dup' : 'dim') : '');
        const at = new THREE.Vector3(
          seat.x + (k - (n - 1) / 2) * gap,
          (CARD_H / 2) * Math.sin(TILT) + 0.03 + k * 0.012,
          seat.z,
        );
        move(c, { at, rx: -Math.PI / 2 + TILT, ry: 0, lift: isNew ? 1.3 : 0 }, duration, isNew ? dealt++ * 45 : 0);
      });
      for (const [key, c] of seat.cards) {
        if (keep.has(key)) continue;
        seat.cards.delete(key);
        const at = new THREE.Vector3(DISCARD.x, 0.6, DISCARD.z);
        move(c, { at, rx: -Math.PI / 2, ry: Math.PI, lift: 0.8 }, duration, 0, () => drop(c));
      }

      seat.mat.material.color.copy(cold).lerp(hot, over || p.status !== 'active' ? 0 : Math.min(1, p.second ? 0 : p.risk * 2));
      seat.mat.material.opacity = p.status === 'active' ? 0.95 : 0.55;
      seat.edge.material.opacity = i === focus ? 1 : 0;
      const banked = Math.min(MAX_CHIPS, Math.round(p.total / CHIP));
      seat.banked.count = banked;
      seat.atRisk.count = over ? 0 : Math.min(MAX_CHIPS, Math.round(p.hand / CHIP));
      seat.atRisk.position.y = banked * CHIP_H;
      drawLabel(seat, i, names[i], p, i === winner);
    });
    setPile(pile, frame.deckSize);
    setPile(discards, Math.max(0, DECK_SIZE - frame.deckSize - inHands));
    wake();
  }

  // ---- Picking a player, and fitting the canvas ----
  const ray = new THREE.Raycaster();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const box = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      1 - ((e.clientY - box.top) / box.height) * 2,
    ), camera);
    const hit = ray.intersectObjects(scene.children).find((h) => h.object.userData.seat !== undefined);
    if (hit) onPick(hit.object.userData.seat);
  });

  new ResizeObserver(() => {
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // On a narrow screen, widen the view until the whole table fits.
    const half = Math.tan((19 * Math.PI) / 180) * Math.max(1, 1.95 / camera.aspect);
    camera.fov = (2 * Math.atan(half) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    wake();
  }).observe(el);

  return { show, resetView: () => { controls.reset(); wake(); } };
}
