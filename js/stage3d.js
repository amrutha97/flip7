// What both 3D views share: renderer, lighting, camera, drag controls, resizing,
// and a loop that draws only while something is moving.
//
// Three.js 0.188.0 is bundled with esbuild to just the classes used here, so
// using another class means adding it to the bundle.
import * as THREE from '../vendor/three.bundle.js';

export { THREE };
export const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
export const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

export function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Text that always faces the camera. `height` is in world units.
export function textSprite(text, { color = '#71717a', height = 0.4, weight = 600 } = {}) {
  let ratio = 1;
  const map = canvasTexture(512, 96, (c, w, h) => {
    c.font = `${weight} 60px ${FONT}`;
    ratio = w / h;
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, w / 2, h / 2, w);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  s.scale.set(height * ratio, height, 1);
  return s;
}

// eye and target are [x, y, z]. The view widens on screens narrower than
// `aspect` so the whole scene still fits. `lens` is the vertical angle in degrees. update(now) moves things and returns
// true while it wants another frame.
export function createStage(el, { eye, target, aspect, lens = 38, spread = 10, update }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const canvas = renderer.domElement;
  el.append(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  const sun = new THREE.DirectionalLight('#fff7ed', 2.3);
  sun.position.set(-6, 13, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -spread, right: spread, top: spread, bottom: -spread });
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(lens, 2, 0.1, 100);
  camera.position.set(...eye);
  const controls = new THREE.OrbitControls(camera, canvas);
  controls.target.set(...target);
  controls.enableZoom = false; // leave the wheel to the page
  controls.enablePan = false;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = 1.4;
  controls.update();
  controls.saveState();
  canvas.style.touchAction = 'pan-y';

  // Open with a short glide in from a lower angle.
  const home = camera.position.clone();
  const low = new THREE.Vector3(home.x - 7, home.y * 0.45, home.z * 1.15);
  let glide = calm.matches ? null : { start: 0 };
  canvas.addEventListener('pointerdown', () => { glide = null; });

  let ticking = false;
  function tick(now) {
    let busy = update(now);
    if (glide) {
      glide.start ||= now;
      const t = Math.min(1, (now - glide.start) / 1800);
      camera.position.lerpVectors(low, home, 1 - (1 - t) ** 3);
      camera.lookAt(controls.target);
      if (t === 1) { glide = null; controls.update(); } else busy = true;
    }
    renderer.render(scene, camera);
    ticking = busy;
    if (busy) requestAnimationFrame(tick);
  }
  function wake() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(tick);
  }
  controls.addEventListener('change', wake);

  new ResizeObserver(() => {
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    const half = Math.tan((lens * Math.PI) / 360) * Math.max(1, aspect / camera.aspect);
    camera.fov = (2 * Math.atan(half) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    wake();
  }).observe(el);

  // Calls back with the object under a click, as opposed to a drag.
  function onClick(handler) {
    const ray = new THREE.Raycaster();
    let down = null;
    canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(
        ((e.clientX - box.left) / box.width) * 2 - 1,
        1 - ((e.clientY - box.top) / box.height) * 2,
      ), camera);
      const hit = ray.intersectObjects(scene.children).find((h) => h.object.userData.seat !== undefined);
      if (hit) handler(hit.object.userData.seat);
    });
  }

  return { scene, wake, onClick, reset: () => { glide = null; controls.reset(); wake(); } };
}
