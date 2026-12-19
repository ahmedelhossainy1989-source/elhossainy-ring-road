// Low-poly models + world building for «الحسيني على الدائري»
import * as THREE from './three.module.min.js';

export const ROAD_WIDTH = 14;
export const LANE_OFFSETS = [-4.2, -1.4, 1.4, 4.2];

/* ---------- small canvas helpers ---------- */

function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
  t.anisotropy = 4;
  return t;
}

function asphaltTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#2b2f36'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = 34 + Math.random() * 40;
      g.fillStyle = `rgba(${v},${v + 3},${v + 7},${0.25 + Math.random() * 0.4})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
    }
  });
}

export function plateTexture() {
  return canvasTexture(256, 96, (g, w, h) => {
    g.fillStyle = '#f2f4f7'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1b1f24'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#12161a';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 52px "DejaVu Sans", Arial';
    g.direction = 'rtl';
    g.fillText('د  ب', w / 2, h * 0.42);
    g.font = 'bold 22px Arial';
    g.fillText('D   B', w / 2, h * 0.82);
  });
}

/* ---------- world: dusk ring road ---------- */

export function buildWorld(scene, curve, roadLength) {
  scene.fog = new THREE.Fog(0x2e3a55, 100, 320);
  scene.background = new THREE.Color(0x222c42);

  const hemi = new THREE.HemisphereLight(0xa8bce0, 0x2f2618, 1.0);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb27a, 0.85);
  sun.position.set(-120, 45, 90);
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(900, 48),
    new THREE.MeshLambertMaterial({ color: 0x3a3527 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  scene.add(ground);

  const half = ROAD_WIDTH / 2;

  scene.add(ribbon(curve, half + 0.2, half + 7.5, 0x2e2a20, -0.06));
  scene.add(ribbon(curve, -half, half, 0xffffff, 0, asphaltTexture()));

  scene.add(ribbon(curve, -half + 0.35, -half + 0.65, 0xd7dde4, 0.012));
  scene.add(ribbon(curve, half - 0.65, half - 0.35, 0xd7dde4, 0.012));

  // dashed lane dividers
  const dashGeo = new THREE.BoxGeometry(0.16, 0.02, 3.2);
  const dashMat = new THREE.MeshLambertMaterial({ color: 0xe8edf2 });
  const dashPerLine = Math.floor(roadLength / 11);
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashPerLine * 3);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  let di = 0;
  for (const lat of [-2.8, 0, 2.8]) {
    for (let i = 0; i < dashPerLine; i++) {
      const s = (i / dashPerLine) * roadLength + (lat < 0 ? 0 : lat > 0 ? 5.5 : 2.75);
      const u = ((s % roadLength) + roadLength) % roadLength / roadLength;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      const side = new THREE.Vector3(-t.z, 0, t.x).normalize();
      pos.copy(p).addScaledVector(side, lat); pos.y = 0.012;
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(t.x, 0, t.z).normalize());
      m.compose(pos, q, sc);
      dashes.setMatrixAt(di++, m);
    }
  }
  dashes.count = di;
  dashes.instanceMatrix.needsUpdate = true;
  scene.add(dashes);

  // light poles with glowing lamps
  const poleGeo = new THREE.BoxGeometry(0.16, 7, 0.16);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x6b7480 });
  const lampGeo = new THREE.SphereGeometry(0.32, 8, 6);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const poleCount = Math.floor(roadLength / 55) * 2;
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, poleCount);
  let pi = 0;
  for (let i = 0; i < poleCount / 2; i++) {
    for (const sgn of [-1, 1]) {
      const s = (i / (poleCount / 2)) * roadLength + (sgn > 0 ? 27 : 0);
      const u = s / roadLength;
      const p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const side = new THREE.Vector3(-t.z, 0, t.x).normalize();
      pos.copy(p).addScaledVector(side, sgn * (half + 2.2)); pos.y = 3.4;
      m.compose(pos, new THREE.Quaternion(), sc);
      poles.setMatrixAt(pi, m);
      pos.y = 6.9;
      m.compose(pos, new THREE.Quaternion(), sc);
      lamps.setMatrixAt(pi, m);
      pi++;
    }
  }
  poles.count = lamps.count = pi;
  poles.instanceMatrix.needsUpdate = true; lamps.instanceMatrix.needsUpdate = true;
  scene.add(poles, lamps);

  // palms
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 4.2, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x3f3324 });
  const crownGeo = new THREE.ConeGeometry(1.7, 1.5, 7);
  const crownMat = new THREE.MeshLambertMaterial({ color: 0x25401f });
  const palmsPerSide = Math.floor(roadLength / 62);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmsPerSide * 2);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, palmsPerSide * 2);
  let ti = 0;
  for (let i = 0; i < palmsPerSide * 2; i++) {
    const s = (i / (palmsPerSide * 2)) * roadLength;
    const u = s / roadLength;
    const p = curve.getPointAt(u), t = curve.getTangentAt(u);
    const side = new THREE.Vector3(-t.z, 0, t.x).normalize();
    const sgn = i % 2 ? 1 : -1;
    const off = half + 5 + Math.random() * 4;
    pos.copy(p).addScaledVector(side, sgn * off); pos.y = 2.1;
    m.compose(pos, new THREE.Quaternion(), sc);
    trunks.setMatrixAt(ti, m);
    pos.y = 4.6;
    m.compose(pos, new THREE.Quaternion(), sc);
    crowns.setMatrixAt(ti, m);
    ti++;
  }
  trunks.count = crowns.count = ti;
  trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
  scene.add(trunks, crowns);

  // distant buildings
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  const bMat = new THREE.MeshLambertMaterial({ color: 0x54565f });
  const N = 120;
  const buildings = new THREE.InstancedMesh(bGeo, bMat, N);
  const col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.random() * 0.05;
    const r = 400 + Math.random() * 240;
    const h = 12 + Math.random() * 30;
    pos.set(Math.cos(a) * r, h / 2 - 0.1, Math.sin(a) * r);
    sc.set(16 + Math.random() * 26, h, 16 + Math.random() * 26);
    m.compose(pos, new THREE.Quaternion(), sc);
    buildings.setMatrixAt(i, m);
    col.setHSL(0.6, 0.06, 0.18 + Math.random() * 0.12);
    buildings.setColorAt(i, col);
  }
  buildings.instanceMatrix.needsUpdate = true;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
  scene.add(buildings);

  // lit windows sprinkled on the skyline
  const winGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffd79a });
  const wins = new THREE.InstancedMesh(winGeo, winMat, 400);
  let wi = 0;
  for (let i = 0; i < 400; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 400 + Math.random() * 240;
    const h = 4 + Math.random() * 32;
    pos.set(Math.cos(a) * r, h, Math.sin(a) * r);
    sc.set(1, 1, 1);
    m.compose(pos, new THREE.Quaternion(), sc);
    wins.setMatrixAt(wi++, m);
  }
  wins.count = wi;
  wins.instanceMatrix.needsUpdate = true;
  scene.add(wins);
}

function ribbon(curve, offA, offB, color, y, map) {
  const N = 800;
  const posArr = new Float32Array((N + 1) * 2 * 3);
  const uvArr = new Float32Array((N + 1) * 2 * 2);
  const idx = [];
  const len = curve.getLength();
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const p = curve.getPointAt(u % 1);
    const t = curve.getTangentAt(u % 1);
    const side = new THREE.Vector3(-t.z, 0, t.x).normalize();
    const a = p.clone().addScaledVector(side, offA);
    const b = p.clone().addScaledVector(side, offB);
    const o = i * 6;
    posArr[o] = a.x; posArr[o + 1] = y; posArr[o + 2] = a.z;
    posArr[o + 3] = b.x; posArr[o + 4] = y; posArr[o + 5] = b.z;
    const uo = i * 4;
    uvArr[uo] = 0; uvArr[uo + 1] = (u * len) / 8;
    uvArr[uo + 2] = 1; uvArr[uo + 3] = (u * len) / 8;
    if (i < N) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color, map: map || null });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/* ---------- the player's maroon Nissan Sunny ---------- */

// side silhouette of a Sunny-ish sedan, drawn in (longitudinal z, height y)
const PROFILE = [
  [2.26, 0.28], [2.28, 0.66], [2.22, 0.84], [1.62, 0.90], [0.94, 0.96],
  [0.34, 1.42], [-0.72, 1.45], [-1.36, 1.02], [-2.06, 1.00], [-2.24, 0.74],
  [-2.26, 0.28]
];

function bodyGeometry(width) {
  const shape = new THREE.Shape();
  shape.moveTo(PROFILE[0][0], PROFILE[0][1]);
  for (let i = 1; i < PROFILE.length; i++) shape.lineTo(PROFILE[i][0], PROFILE[i][1]);
  shape.lineTo(PROFILE[0][0], PROFILE[0][1]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, steps: 1 });
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function quad(points, mat) {
  const g = new THREE.BufferGeometry();
  const arr = [];
  for (const p of points) arr.push(p[0], p[1], p[2]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

export function makePlayerCar(decalTexture, plateTex) {
  const group = new THREE.Group();
  const W = 1.72;

  const paint = new THREE.MeshLambertMaterial({ color: 0x6d1220 });      // نبيتي
  const paintDark = new THREE.MeshLambertMaterial({ color: 0x4a0c16 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x121a26 });
  const blackMat = new THREE.MeshLambertMaterial({ color: 0x0d0f12 });
  const chromeMat = new THREE.MeshLambertMaterial({ color: 0xc9d2da });
  const tyreMat = new THREE.MeshLambertMaterial({ color: 0x0b0c0e });

  // main shell
  const shell = new THREE.Mesh(bodyGeometry(W), paint);
  group.add(shell);

  // side crease + sills
  const crease = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.05, 3.2), paintDark);
  crease.position.set(0, 0.62, 0);
  group.add(crease);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.12, 3.0), paintDark);
  sill.position.set(0, 0.3, 0);
  group.add(sill);

  // glass: windscreen, rear screen, side windows
  const wsTop = 1.44, wsBase = 0.96;
  const wind = quad([
    [-0.76, wsBase, 0.92], [0.76, wsBase, 0.92], [0.72, wsTop, 0.32], [-0.72, wsTop, 0.32]
  ], glassMat);
  group.add(wind);

  const rearGlassGeo = quad([
    [0.72, wsTop - 0.02, -0.70], [-0.72, wsTop - 0.02, -0.70],
    [-0.70, 1.02, -1.34], [0.70, 1.02, -1.34]
  ], glassMat);
  group.add(rearGlassGeo);

  for (const sx of [-1, 1]) {
    const side = quad([
      [sx * 0.80, 1.00, 0.80], [sx * 0.80, 1.40, 0.28],
      [sx * 0.80, 1.40, -0.66], [sx * 0.80, 1.02, -1.24]
    ], glassMat);
    group.add(side);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.08), paint);
    pillar.position.set(sx * 0.80, 1.2, -0.05);
    group.add(pillar);
  }

  // the ELHOSSAINY sticker on the rear glass
  if (decalTexture) {
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(1.36, 0.45),
      new THREE.MeshBasicMaterial({ map: decalTexture, transparent: true, depthWrite: false, opacity: 0.97 })
    );
    const cx = 0, cy = (wsTop - 0.02 + 1.02) / 2 + 0.03, cz = (-0.70 - 1.34) / 2 - 0.012;
    decal.position.set(cx, cy, cz);
    decal.rotation.set(Math.atan2(wsTop - 0.02 - 1.02, -0.70 + 1.34), Math.PI, 0);
    decal.renderOrder = 2;
    group.add(decal);
  }

  // wheels + arches
  const tyre = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16);
  const rim = new THREE.CylinderGeometry(0.19, 0.19, 0.26, 12);
  const archGeo = new THREE.TorusGeometry(0.44, 0.07, 6, 14, Math.PI);
  for (const [x, z] of [[-0.84, 1.36], [0.84, 1.36], [-0.84, -1.36], [0.84, -1.36]]) {
    const w = new THREE.Mesh(tyre, tyreMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.34, z);
    group.add(w);
    const r = new THREE.Mesh(rim, chromeMat);
    r.rotation.z = Math.PI / 2;
    r.position.set(x, 0.34, z);
    group.add(r);
    const arch = new THREE.Mesh(archGeo, paintDark);
    arch.rotation.y = Math.PI / 2;
    arch.position.set(x, 0.36, z);
    group.add(arch);
  }

  // chrome grille + slats
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.2, 0.06), chromeMat);
  grille.position.set(0, 0.7, 2.26);
  group.add(grille);
  for (let i = -1; i <= 1; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.04), blackMat);
    slat.position.set(0, 0.7 + i * 0.06, 2.29);
    group.add(slat);
  }
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.24, 0.14), paintDark);
  bumper.position.set(0, 0.44, 2.24);
  group.add(bumper);
  const rearBumper = bumper.clone();
  rearBumper.position.z = -2.24;
  group.add(rearBumper);

  // headlights (Sunny-ish wide lamps) + spot lights that light the road
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  const headlights = [];
  for (const sx of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.17, 0.07), headMat);
    lamp.position.set(sx * 0.56, 0.8, 2.25);
    lamp.rotation.y = sx * 0.08;
    group.add(lamp);
    headlights.push(lamp);

    const spot = new THREE.SpotLight(0xfff0c8, 55, 70, 0.5, 0.55, 1.3);
    spot.position.set(sx * 0.6, 0.82, 2.2);
    const target = new THREE.Object3D();
    target.position.set(sx * 1.4, -0.6, 26);
    group.add(target);
    spot.target = target;
    group.add(spot);

    // visible beam cone
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.4, 17, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe6b0, transparent: true, opacity: 0.07,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
      })
    );
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(sx * 0.6, 0.5, 10.5);
    group.add(cone);
  }

  // tail lights (brighten on braking)
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x58100f });
  const brakeLights = [];
  for (const sx of [-1, 1]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.07), brakeMat);
    t.position.set(sx * 0.56, 0.86, -2.24);
    group.add(t);
    brakeLights.push(t);
  }

  // indicators (blink when steering)
  const indMatL = new THREE.MeshBasicMaterial({ color: 0x4a2a00 });
  const indMatR = new THREE.MeshBasicMaterial({ color: 0x4a2a00 });
  const indicators = { left: [], right: [] };
  for (const sx of [-1, 1]) {
    const mat = sx < 0 ? indMatL : indMatR;
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.07), mat);
    front.position.set(sx * 0.84, 0.74, 2.24);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.07), mat);
    back.position.set(sx * 0.84, 0.8, -2.24);
    group.add(front, back);
    (sx < 0 ? indicators.left : indicators.right).push(mat);
  }

  // mirrors, handles, plates
  for (const sx of [-1, 1]) {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.13), paintDark);
    mir.position.set(sx * 0.94, 1.02, 0.66);
    group.add(mir);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.16), chromeMat);
    handle.position.set(sx * 0.87, 0.9, 0.15);
    group.add(handle);
    const handle2 = handle.clone();
    handle2.position.z = -0.85;
    group.add(handle2);
  }
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.23), plateMat);
  rearPlate.position.set(0, 0.5, -2.32);
  rearPlate.rotation.y = Math.PI;
  rearPlate.renderOrder = 3;
  group.add(rearPlate);
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.23), plateMat);
  frontPlate.position.set(0, 0.5, 2.32);
  group.add(frontPlate);

  // soft shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.55, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1, 1.85, 1);
  shadow.position.y = 0.015;
  group.add(shadow);

  return { group, brakeMat, indicators, headlights };
}

/* ---------- traffic ---------- */

export function makeTraffic(scene, count) {
  const bodyGeo = new THREE.BoxGeometry(1.8, 0.66, 4.2);
  const cabinGeo = new THREE.BoxGeometry(1.56, 0.6, 2.0);
  const skirtGeo = new THREE.BoxGeometry(1.7, 0.34, 3.8);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const cabinMat = new THREE.MeshLambertMaterial({ color: 0x1b232e });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x0f1114 });

  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const cabins = new THREE.InstancedMesh(cabinGeo, cabinMat, count);
  const skirts = new THREE.InstancedMesh(skirtGeo, skirtMat, count);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.12, 0.06), new THREE.MeshBasicMaterial({ color: 0xff4b3a }), count);
  for (const im of [bodies, cabins, skirts, lights]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); }

  const palette = [0x2f6fb5, 0xdfe3e6, 0x2b2f33, 0x9aa0a6, 0x1f6b4a, 0xd9a520, 0x8c3f9e, 0xcf3b3b, 0x3fa0a8];
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    color.setHex(palette[i % palette.length]);
    bodies.setColorAt(i, color);
  }
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  return { bodies, cabins, skirts, lights };
}

/* ---------- markers ---------- */

export function makePickupMarker() {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.9, 0.16, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x36e07a })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.85, 9, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x36e07a, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.y = 4.5;
  g.add(beam);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 1.0, 8), new THREE.MeshLambertMaterial({ color: 0xe8a13a }));
  body.position.y = 1.05;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshLambertMaterial({ color: 0xd9a06a }));
  head.position.y = 1.72;
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.2), new THREE.MeshLambertMaterial({ color: 0x2b3a4a }));
  bag.position.set(0.34, 1.0, 0);
  g.add(body, head, bag);
  g.userData.ring = ring;
  g.userData.person = [body, head, bag];
  return g;
}

export function makeDestMarker() {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.0, 0.16, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x3ea8ff })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, 9, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x3ea8ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.y = 4.5;
  g.add(beam);
  const pin = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 8), new THREE.MeshLambertMaterial({ color: 0x3ea8ff }));
  pin.position.y = 3.4;
  pin.rotation.x = Math.PI;
  g.add(pin);
  g.userData.ring = ring;
  return g;
}

export function makeFuelCan() {
  const g = new THREE.Group();
  const can = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.66, 0.34), new THREE.MeshLambertMaterial({ color: 0xf0b428 }));
  can.position.y = 0.36;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.08), new THREE.MeshLambertMaterial({ color: 0x2a2a2a }));
  handle.position.y = 0.74;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.08, 6, 18), new THREE.MeshBasicMaterial({ color: 0xf0b428 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  g.add(can, handle, ring);
  return g;
}
