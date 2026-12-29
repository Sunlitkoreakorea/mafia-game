// 3D 마을. 광장 둘레에 사람 수만큼 집이 있고, 밤낮에 따라 하늘과 불빛이 바뀐다.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const WALL = [0xd8b48c, 0xc98f6b, 0x9fb5c4, 0xc9c39a, 0xb5a2c6, 0xd2a3a0, 0x9dc4a6, 0xdfc26e];
const ROOF = [0x8a3b2e, 0x3f5a73, 0x5d4a3a, 0x6b2f45, 0x2f5a45];
const GRAY = new THREE.Color(0x56595f);
const SKY_NIGHT = new THREE.Color(0x0a0f1f), SKY_DUSK = new THREE.Color(0xe7865a), SKY_DAY = new THREE.Color(0x9fd2f5);
const MOONLIGHT = new THREE.Color(0x8ea6ff), SUNLIGHT = new THREE.Color(0xfff0d8);
const DAYLIGHT = { night: 0, day: 1, vote: 0.42, lobby: 0.85, end: 0.9 };

const ease = t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

function std(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...extra });
}

function label(text, me) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 72;
  const g = cv.getContext('2d');
  g.font = '700 34px "Pretendard Variable", Pretendard, system-ui, sans-serif';
  const w = Math.min(240, g.measureText(text).width + 34);
  g.fillStyle = me ? 'rgba(229,72,77,.95)' : 'rgba(12,14,19,.72)';
  g.beginPath(); g.roundRect((256 - w) / 2, 10, w, 52, 26); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 37, 220);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(3, 0.84, 1);
  s.renderOrder = 5;
  return s;
}

function makeGhost() {
  const g = new THREE.Group();
  const m = std(0xf4f6ff, { transparent: true, opacity: 0.82, emissive: 0x8090c0, emissiveIntensity: 0.25 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), m);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 14, 1, true), m);
  tail.rotation.x = Math.PI; tail.position.y = -0.24;
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x111111 });
  [-0.09, 0.09].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), eyeM); e.position.set(x, 0.04, 0.25); g.add(e); });
  g.add(head, tail);
  return g;
}

function makeHouse(i, name, me) {
  const g = new THREE.Group();
  const wallColor = new THREE.Color(WALL[i % WALL.length]);
  const roofColor = new THREE.Color(ROOF[(i * 3) % ROOF.length]);
  const wall = std(wallColor.clone()), roof = std(roofColor.clone());
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 1.3), wall);
  body.position.y = 0.575; body.castShadow = body.receiveShadow = true;
  const top = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.85, 4), roof);
  top.position.y = 1.57; top.rotation.y = Math.PI / 4; top.castShadow = true;
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.22), std(0x6b6058));
  chim.position.set(0.38, 1.7, -0.25); chim.castShadow = true;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.62, 0.05), std(0x4a3223));
  door.position.set(0, 0.31, 0.66);
  const glass = std(0x23252c, { emissive: 0xffc35c, emissiveIntensity: 0 });
  const wins = [-0.45, 0.45].map(x => { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), glass); w.position.set(x, 0.78, 0.656); return w; });
  const tomb = new THREE.Group();
  const stoneM = std(0x8d9097);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.12), stoneM);
  slab.position.y = 0.25;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 14, 1, false, 0, Math.PI), stoneM);
  cap.rotation.set(Math.PI / 2, 0, Math.PI / 2); cap.position.y = 0.5;
  tomb.add(slab, cap); tomb.position.set(0, -0.7, 1.15); tomb.castShadow = true;
  const ghost = makeGhost(); ghost.visible = false; ghost.position.set(0, 2.3, 0.3);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.04, 1.4);
  const tag = label(name, me);
  tag.position.y = 2.7;
  g.add(body, top, chim, door, ...wins, tomb, ghost, ring, tag);
  return {
    g, wall, roof, glass, tomb, ghost, ring, tag, name, me,
    wallColor, roofColor, dead: 0, deadTo: 0, hold: false, shake: 0, votes: 0, ang: 0, angTo: 0
  };
}

export function createVillage() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.className = 'village';

  const scene = new THREE.Scene();
  scene.background = SKY_NIGHT.clone();
  scene.fog = new THREE.Fog(SKY_NIGHT.clone(), 22, 48);
  const camera = new THREE.PerspectiveCamera(38, 2, 0.1, 200);

  const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x3a3020, 0.6);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 80 });
  const flash = new THREE.PointLight(0xff3020, 0, 9);
  scene.add(hemi, sun, sun.target, flash);

  const ground = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.05, 1, 56), std(0x5f7d4b));
  ground.position.y = -0.5; ground.receiveShadow = true;
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.06, 40), std(0xb7b0a1));
  plaza.position.y = 0.03; plaza.receiveShadow = true;
  const well = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.82, 0.5, 18), std(0x8f8a80));
  rim.position.y = 0.25; rim.castShadow = true;
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 18), std(0x3d6f9a, { emissive: 0x10233a }));
  water.position.y = 0.46;
  well.add(rim, water);
  scene.add(ground, plaza, well);

  // 나무
  const trees = [];
  const trunkM = std(0x5b4030), leafM = [std(0x3f6b3a), std(0x4f7f3f), std(0x35603d)];
  for (let i = 0; i < 22; i++) {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 6), trunkM);
    trunk.position.y = 0.25;
    const h = 1 + ((i * 37) % 7) / 10;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.5, h, 7), leafM[i % 3]);
    leaf.position.y = 0.5 + h / 2; leaf.castShadow = true;
    t.add(trunk, leaf);
    trees.push({ t, a: (i / 22) * Math.PI * 2 + ((i * 13) % 5) * 0.06, k: (i * 29) % 10 / 10 });
    scene.add(t);
  }

  // 하늘: 해, 달, 별
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false }));
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1.2, 20, 14), new THREE.MeshBasicMaterial({ color: 0xf3f0e2, fog: false }));
  const starPos = [];
  for (let i = 0; i < 380; i++) {
    const a = Math.random() * Math.PI * 2, e = 0.12 + Math.random() * 1.3, r = 70;
    starPos.push(r * Math.cos(e) * Math.cos(a), r * Math.sin(e), r * Math.cos(e) * Math.sin(a));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, transparent: true, fog: false }));
  scene.add(sunBall, moon, stars);

  // 처형 때 광장에서 날아가는 사람
  const flyer = new THREE.Group();
  const flyM = std(0xe5484d);
  const fb = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.7, 10), flyM);
  fb.position.y = 0.35;
  const fh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), std(0xf1d3b5));
  fh.position.y = 0.92;
  flyer.add(fb, fh); flyer.visible = false; flyer.scale.setScalar(1.5);
  let flyTag = null;
  const puffs = [];
  const puffM = std(0xdedede, { transparent: true, opacity: 0.8 });
  for (let i = 0; i < 10; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), puffM.clone()); p.visible = false; puffs.push(p); scene.add(p); }
  scene.add(flyer);

  const houses = new Map();
  let order = [], radius = 5.5, back = 1, light = 0, lightTo = 0, phase = 'lobby';
  let anim = null;
  const played = new Set();
  let slot = null, ro = null, raf = 0, last = 0, orbit = Math.random() * Math.PI * 2;

  function layout() {
    const n = Math.max(order.length, 4);
    // 12명을 넘으면 집을 더 촘촘히 놓고, 카메라는 물러나고, 이름은 키운다
    const over = Math.max(0, n - 12);
    radius = Math.max(5, Math.min(n, 12) * 0.62 + over * 0.34);
    back = 1 + over * 0.016;
    houses.forEach(h => { const s = 1 + over * 0.03; h.tag.scale.set(3 * s, 0.84 * s, 1); });
    const gr = radius + 5;
    ground.scale.set(gr, 1, gr);
    trees.forEach(({ t, a, k }) => {
      const r = radius + 2.3 + k * 2.2;
      t.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    });
    order.forEach((u, i) => { houses.get(u).angTo = (i / order.length) * Math.PI * 2 - Math.PI / 2; });
    scene.fog.near = radius * 2.6 * back; scene.fog.far = (radius * 5.5 + 10) * back;
  }

  function placeHouse(h) {
    h.g.position.set(Math.cos(h.ang) * radius, 0, Math.sin(h.ang) * radius);
    h.g.lookAt(0, 0, 0);
  }

  function update(s) {
    phase = s.phase;
    lightTo = DAYLIGHT[phase] ?? 1;
    const ids = s.houses.map(h => h.u);
    let changed = ids.length !== order.length || ids.some((u, i) => u !== order[i]);
    for (const [u, h] of houses) if (!ids.includes(u)) { scene.remove(h.g); houses.delete(u); changed = true; }
    s.houses.forEach((x, i) => {
      let h = houses.get(x.u);
      if (h && (h.name !== x.name || h.me !== x.me)) {
        h.g.remove(h.tag); h.tag = label(x.name, x.me); h.tag.position.y = 2.7; h.g.add(h.tag);
        h.name = x.name; h.me = x.me; changed = true;
      }
      if (!h) {
        h = makeHouse(i, x.name, x.me);
        houses.set(x.u, h);
        scene.add(h.g);
        h.ang = h.angTo = (i / s.houses.length) * Math.PI * 2 - Math.PI / 2;
        h.dead = h.deadTo = x.alive ? 0 : 1;
      }
      h.deadTo = x.alive ? 0 : 1;
      h.votes = s.votes[x.u] || 0;
    });
    order = ids;
    if (changed) layout();
    const ev = s.event;
    if (ev && !played.has(ev.key) && houses.has(ev.u)) {
      played.add(ev.key);
      const h = houses.get(ev.u);
      h.hold = true;
      anim = { ...ev, h, t: 0, len: ev.type === 'kill' ? 3.4 : 3.8 };
      if (ev.type === 'exec') {
        if (flyTag) flyer.remove(flyTag);
        flyTag = label(h.name, h.me);
        flyTag.position.y = 1.6; flyTag.scale.set(2, 0.56, 1);
        flyer.add(flyTag);
      }
    }
  }

  function applyDead(h, dt) {
    if (!h.hold) h.dead += clamp(h.deadTo - h.dead, -dt * 1.5, dt * 1.5);
    const k = h.dead;
    h.wall.color.copy(h.wallColor).lerp(GRAY, k * 0.85);
    h.roof.color.copy(h.roofColor).lerp(GRAY, k * 0.85);
    h.tomb.position.y = -0.7 + 0.7 * ease(k);
    h.tomb.visible = k > 0.01;
    h.ghost.visible = k > 0.6;
    h.tag.material.opacity = 1 - k * 0.5;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!slot || !canvas.isConnected || document.hidden) { last = now; return; }
    if (now - last < 31) return;          // 30프레임이면 충분하다
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    const time = now / 1000;

    // 밤낮
    light += clamp(lightTo - light, -dt * 0.6, dt * 0.6);
    const sky = light < 0.5 ? SKY_NIGHT.clone().lerp(SKY_DUSK, light / 0.5) : SKY_DUSK.clone().lerp(SKY_DAY, (light - 0.5) / 0.5);
    scene.background.copy(sky);
    scene.fog.color.copy(sky);
    const el = (-0.15 + light * 1.25) * (Math.PI / 2.4);
    const le = Math.max(el, 0.75);          // 밤에는 달빛으로 비춘다
    sun.position.set(Math.cos(le) * 30, Math.sin(le) * 30, -12);
    sunBall.position.set(Math.cos(el) * 60, Math.sin(el) * 60, -40);
    moon.position.set(-Math.cos(el) * 55, Math.max(6, -Math.sin(el) * 55 + 18), -35);
    sun.intensity = 0.55 + light * 1.3;
    sun.color.copy(MOONLIGHT).lerp(SUNLIGHT, light);
    hemi.intensity = 0.42 + light * 0.35;
    stars.material.opacity = clamp(1 - light * 1.6);
    moon.visible = light < 0.75;
    sunBall.visible = light > 0.25;

    // 집
    for (const h of houses.values()) {
      h.ang += (h.angTo - h.ang) * Math.min(1, dt * 4);
      placeHouse(h);
      applyDead(h, dt);
      const on = (1 - light) * (1 - h.dead) * 1.8;
      h.glass.emissiveIntensity = on * (0.9 + 0.1 * Math.sin(time * 3 + h.ang * 5));
      h.ghost.position.y = 2.25 + Math.sin(time * 2 + h.ang * 3) * 0.12;
      h.ghost.rotation.y = Math.sin(time + h.ang) * 0.4;
      const v = h.votes;
      h.ring.material.opacity = v ? 0.55 + 0.25 * Math.sin(time * 5) : 0;
      h.ring.scale.setScalar(v ? 0.8 + Math.min(v, 6) * 0.35 : 1);
      if (h.shake) h.g.rotateZ(Math.sin(time * 60) * 0.05 * h.shake);
    }

    // 카메라: 천천히 돈다. 사건이 있으면 그 집으로 다가간다.
    orbit += dt * 0.06;
    const dist = (radius * 1.3 + 4.5) * back, height = (radius * 0.72 + 3.6) * back;
    const base = new THREE.Vector3(Math.cos(orbit) * dist, height, Math.sin(orbit) * dist);
    const look = new THREE.Vector3(0, 0.6, 0);
    let focus = 0;
    if (anim) {
      anim.t += dt;
      const { t, h, len } = anim;
      focus = ease(clamp(t / 0.9)) * (1 - ease(clamp((t - (len - 0.9)) / 0.9)));
      const hp = h.g.position;
      if (anim.type === 'kill') {
        const out = hp.clone().setLength(radius + 5.5); out.y = 3.2;
        base.lerp(out, focus);
        look.lerp(new THREE.Vector3(hp.x, 0.9, hp.z), focus);
        flash.position.set(hp.x * 1.08, 1.5, hp.z * 1.08);
        flash.intensity = t > 0.9 && t < 1.9 ? 18 * Math.abs(Math.sin(t * 22)) : 0;
        h.shake = t > 0.9 && t < 1.8 ? 1 : 0;
        if (t > 1.6) h.hold = false;
      } else {
        const up = Math.max(0, t - 1.1);
        flyer.visible = t < len - 0.5;
        flyer.position.set(0, t < 1.1 ? -1 + ease(clamp(t / 0.8)) * 1.5 : 0.5 + up * up * 9, 0);
        flyer.rotation.y = up * 9;
        flyM.color.copy(h.wallColor);
        puffs.forEach((p, i) => {
          const pt = t - 1.1 - i * 0.04;
          p.visible = pt > 0 && pt < 1.6;
          if (p.visible) {
            const a = i * 0.63;
            p.position.set(Math.cos(a) * pt * 1.4, 0.3 + pt * 0.4, Math.sin(a) * pt * 1.4);
            p.scale.setScalar(0.6 + pt * 1.2);
            p.material.opacity = 0.8 * (1 - pt / 1.6);
          }
        });
        const cam = new THREE.Vector3(Math.cos(orbit) * radius * 0.62, 2.4, Math.sin(orbit) * radius * 0.62);
        base.lerp(cam, focus);
        look.lerp(new THREE.Vector3(0, Math.min(3.4, 1 + up * up * 4), 0), focus);
        if (t > 2.2) h.hold = false;
      }
      if (t >= len) { h.hold = false; h.shake = 0; flash.intensity = 0; flyer.visible = false; puffs.forEach(p => { p.visible = false; }); anim = null; }
    }
    camera.position.copy(base);
    camera.lookAt(look);
    renderer.render(scene, camera);
  }

  function resize() {
    if (!slot) return;
    const w = slot.clientWidth, h = slot.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return {
    mount(el) {
      if (slot === el && canvas.parentNode === el) return;
      slot = el;
      el.appendChild(canvas);
      if (ro) ro.disconnect();
      ro = new ResizeObserver(resize);
      ro.observe(el);
      resize();
      if (!raf) raf = requestAnimationFrame(frame);
    },
    unmount() {
      if (ro) ro.disconnect();
      ro = null; slot = null;
      if (canvas.parentNode) canvas.remove();
      cancelAnimationFrame(raf); raf = 0;
    },
    update,
    debug: () => ({
      houses: [...houses.values()].map(h => ({ name: h.name, p: h.g.position.toArray().map(v => +v.toFixed(2)), r: h.g.rotation.toArray().slice(0, 3).map(v => +v.toFixed(2)), dead: h.dead, wall: h.wall.color.getHexString() })),
      phase, light, anim: anim && anim.type, cam: camera.position.toArray().map(v => +v.toFixed(1))
    })
  };
}
