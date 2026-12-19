// Low-poly models + world building for «الحسيني على الدائري»
import * as THREE from './three.module.min.js';

export const ROAD_WIDTH = 14;          // metres of asphalt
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
    g.fillStyle = '#33373d'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = 40 + Math.random() * 45;
      g.fillStyle = `rgba(${v},${v + 3},${v + 7},${0.25 + Math.random() * 0.4})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
    }
  }, { repeat: [1, 1] });
}

export function plateTexture() {
  // Egyptian plate: letters «د ب» + latin D B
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

/* ---------- ground, sky, road ---------- */

export function buildWorld(scene, curve, roadLength) {
  scene.fog = new THREE.Fog(0xd9d2c2, 120, 340);
  scene.background = new THREE.Color(0xcfd8e0);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x9c8f76, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dd, 1.25);
  sun.position.set(80, 140, 40);
  scene.add(sun);

  // sandy ground disc
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(900, 48),
    new THREE.MeshLambertMaterial({ color: 0x9a8a68 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  scene.add(ground);

  const half = ROAD_WIDTH / 2;

  // wide dark verge under the asphalt
  const verge = ribbon(curve, half + 0.2, half + 7.5, 0x6f6450, -0.06);
  scene.add(verge);

  // asphalt
  const asphalt = ribbon(curve, -half, half, 0xffffff, 0, asphaltTexture());
  scene.add(asphalt);

  // solid edge lines
  scene.add(ribbon(curve, -half + 0.35, -half + 0.65, 0xdfe3e6, 0.012));
  scene.add(ribbon(curve, half - 0.65, half - 0.35, 0xdfe3e6, 0.012));

  // dashed lane dividers
  const dashGeo = new THREE.BoxGeometry(0.16, 0.02, 3.2);
  const dashMat = new THREE.MeshLambertMaterial({ color: 0xf2f4f6 });
  const dashPerLine = Math.floor(roadLength / 11);
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashPerLine * 3);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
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

  // light poles on both shoulders
  const poleGeo = new THREE.BoxGeometry(0.16, 7, 0.16);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x9aa3ab });
  const poleCount = Math.floor(roadLength / 55) * 2;
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
  let pi = 0;
  for (let i = 0; i < poleCount / 2; i++) {
    for (const sgn of [-1, 1]) {
      const s = (i / (poleCount / 2)) * roadLength + (sgn > 0 ? 27 : 0);
      const u = s / roadLength;
      const p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const side = new THREE.Vector3(-t.z, 0, t.x).normalize();
      pos.copy(p).addScaledVector(side, sgn * (half + 2.2)); pos.y = 3.4;
      q.identity();
      m.compose(pos, q, sc);
      poles.setMatrixAt(pi++, m);
    }
  }
  poles.count = pi; poles.instanceMatrix.needsUpdate = true;
  scene.add(poles);

  // palms on the verges
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 4.2, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b543a });
  const crownGeo = new THREE.ConeGeometry(1.7, 1.5, 7);
  const crownMat = new THREE.MeshLambertMaterial({ color: 0x3f6b3a });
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

  // distant low-poly buildings outside the ring
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  const bMat = new THREE.MeshLambertMaterial({ color: 0xb9b0a0 });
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
    col.setHSL(0.09, 0.12, 0.52 + Math.random() * 0.22);
    buildings.setColorAt(i, col);
  }
  buildings.instanceMatrix.needsUpdate = true;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
  scene.add(buildings);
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

/* ---------- the player's Nissan Sunny ---------- */

export function makePlayerCar(decalTexture, plateTex) {
  const car = new THREE.Group();
  const red = new THREE.MeshLambertMaterial({ color: 0xc21b1b });
  const redDark = new THREE.MeshLambertMaterial({ color: 0x8e1212 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x1b2733, transparent: true, opacity: 0.92 });
  const black = new THREE.MeshLambertMaterial({ color: 0x14171a });
  const chrome = new THREE.MeshLambertMaterial({ color: 0xb9c0c6 });

  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    car.add(mesh);
    return mesh;
  };

  // main body
  add(new THREE.BoxGeometry(1.74, 0.56, 4.36), red, 0, 0.62, 0);
  // hood + trunk
  add(new THREE.BoxGeometry(1.68, 0.14, 1.3), red, 0, 0.9, 1.36);
  add(new THREE.BoxGeometry(1.68, 0.16, 1.0), red, 0, 0.92, -1.6);
  // side sills
  add(new THREE.BoxGeometry(1.78, 0.16, 3.9), redDark, 0, 0.4, 0);
  // cabin glass block
  add(new THREE.BoxGeometry(1.5, 0.56, 2.06), glass, 0, 1.18, -0.12);
  // roof
  add(new THREE.BoxGeometry(1.56, 0.1, 2.1), red, 0, 1.48, -0.12);
  // pillars
  for (const zz of [0.92, -1.12]) {
    add(new THREE.BoxGeometry(1.54, 0.56, 0.1), red, 0, 1.18, zz);
  }
  // rear glass panel (tilted), carries the ELHOSSAINY decal
  const rearGlass = add(new THREE.PlaneGeometry(1.34, 0.62), new THREE.MeshLambertMaterial({ color: 0x16202b }), 0, 1.2, -1.2, -0.28, Math.PI, 0);
  rearGlass.renderOrder = 1;
  if (decalTexture) {
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 0.38),
      new THREE.MeshBasicMaterial({ map: decalTexture, transparent: true, depthWrite: false, opacity: 0.95 })
    );
    decal.position.set(0, 1.2, -1.245);
    decal.rotation.set(-0.28, Math.PI, 0);
    decal.renderOrder = 2;
    car.add(decal);
  }
  // front windshield
  add(new THREE.PlaneGeometry(1.34, 0.56), glass, 0, 1.2, 0.98, 0.34, 0, 0);

  // wheels
  const tyre = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
  const hub = new THREE.CylinderGeometry(0.17, 0.17, 0.26, 10);
  for (const [x, z] of [[-0.86, 1.32], [0.86, 1.32], [-0.86, -1.34], [0.86, -1.34]]) {
    add(tyre, black, x, 0.34, z, 0, 0, Math.PI / 2);
    add(hub, chrome, x, 0.34, z, 0, 0, Math.PI / 2);
  }
  // bumpers
  add(new THREE.BoxGeometry(1.76, 0.22, 0.16), black, 0, 0.52, 2.2);
  add(new THREE.BoxGeometry(1.76, 0.22, 0.16), black, 0, 0.52, -2.2);
  // lights
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4d0 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  for (const x of [-0.56, 0.56]) {
    add(new THREE.BoxGeometry(0.42, 0.16, 0.06), headMat, x, 0.86, 2.21);
    add(new THREE.BoxGeometry(0.42, 0.16, 0.06), tailMat, x, 0.9, -2.21);
  }
  // mirrors
  for (const x of [-0.92, 0.92]) {
    add(new THREE.BoxGeometry(0.2, 0.1, 0.12), black, x, 1.08, 0.72);
  }
  // plates
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  const rearPlate = add(new THREE.PlaneGeometry(0.62, 0.23), plateMat, 0, 0.62, -2.29, 0, Math.PI, 0);
  rearPlate.renderOrder = 3;
  add(new THREE.PlaneGeometry(0.62, 0.23), plateMat, 0, 0.62, 2.29, 0, 0, 0);

  // soft blob shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.26 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1, 1.7, 1);
  shadow.position.y = 0.02;
  car.add(shadow);

  car.scale.setScalar(1.0);
  return car;
}

/* ---------- traffic ---------- */

export function makeTraffic(scene, count) {
  const bodyGeo = new THREE.BoxGeometry(1.8, 0.66, 4.2);
  const cabinGeo = new THREE.BoxGeometry(1.56, 0.6, 2.0);
  const skirtGeo = new THREE.BoxGeometry(1.7, 0.34, 3.8);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const cabinMat = new THREE.MeshLambertMaterial({ color: 0x2a3440 });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x15181b });

  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const cabins = new THREE.InstancedMesh(cabinGeo, cabinMat, count);
  const skirts = new THREE.InstancedMesh(skirtGeo, skirtMat, count);
  for (const im of [bodies, cabins, skirts]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); }

  const palette = [0x2f6fb5, 0xdfe3e6, 0x2b2f33, 0x9aa0a6, 0x1f6b4a, 0xd9a520, 0x8c3f9e, 0xcf3b3b, 0x3fa0a8];
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    color.setHex(palette[i % palette.length]);
    bodies.setColorAt(i, color);
  }
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  return { bodies, cabins, skirts };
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
  g.userData.beam = beam;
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
  g.userData.can = can;
  return g;
}
