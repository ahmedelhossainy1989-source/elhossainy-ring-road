// «الحسيني على الدائري» — driving game logic
import * as THREE from './three.module.min.js';
import {
  ROAD_WIDTH, LANE_OFFSETS, buildWorld, makePlayerCar, makeTraffic,
  makePickupMarker, makeDestMarker, makeFuelCan, plateTexture
} from './models.js';

/* ------------------------------------------------------------------ */
/*  config — one line swaps the photo decal for a plain text decal     */
/* ------------------------------------------------------------------ */
const CONFIG = {
  usePhotoDecal: true,        // false → plain «ELHOSSAINY» text sticker
  shiftSeconds: 180,
  fuelStart: 100,
  nitroStart: 100,
  baseSpeed: 26,              // m/s at the start (~94 km/h)
  maxSpeedCap: 42,            // ceiling the ramp climbs to (~150 km/h)
  rampPerSecond: 0.45,
  trafficCount: 14,
  bestKey: 'elhossainy_ring_best'
};

/* ------------------------------------------------------------------ */
/*  renderer / scene / camera                                          */
/* ------------------------------------------------------------------ */
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 1200);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ------------------------------------------------------------------ */
/*  the ring road                                                      */
/* ------------------------------------------------------------------ */
const pts = [];
const R0 = 252;
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2;
  const r = R0 + Math.sin(i * 1.7) * 40 + Math.cos(i * 2.3) * 24;
  pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
}
const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
curve.arcLengthDivisions = 1600;
curve.updateArcLengths();
const L = curve.getLength();

buildWorld(scene, curve, L);

const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _side = new THREE.Vector3();
function sample(s, lat, out) {
  const u = (((s % L) + L) % L) / L;
  curve.getPointAt(u, _p);
  curve.getTangentAt(u, _t);
  _side.set(-_t.z, 0, _t.x).normalize();
  return out.copy(_p).addScaledVector(_side, lat);
}
function headingAt(s) {
  const u = (((s % L) + L) % L) / L;
  curve.getTangentAt(u, _t);
  return Math.atan2(_t.x, _t.z);
}
const wrapS = (d) => {
  let x = ((d % L) + L) % L;
  if (x > L / 2) x -= L;
  return x;
};

/* ------------------------------------------------------------------ */
/*  audio: tyre/road noise, wind, horn — all synthesised               */
/* ------------------------------------------------------------------ */
const audio = {
  ctx: null, ready: false,
  init() {
    if (this.ctx) { this.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;

    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // road / tyre rumble
    this.roadSrc = ctx.createBufferSource(); this.roadSrc.buffer = buf; this.roadSrc.loop = true;
    this.roadFilter = ctx.createBiquadFilter(); this.roadFilter.type = 'bandpass';
    this.roadFilter.frequency.value = 420; this.roadFilter.Q.value = 0.9;
    this.roadGain = ctx.createGain(); this.roadGain.gain.value = 0;
    this.roadSrc.connect(this.roadFilter); this.roadFilter.connect(this.roadGain); this.roadGain.connect(ctx.destination);

    // wind
    this.windSrc = ctx.createBufferSource(); this.windSrc.buffer = buf; this.windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'highpass';
    this.windFilter.frequency.value = 1200;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(ctx.destination);

    // horn: two detuned square oscillators through a band pass
    this.hornGain = ctx.createGain(); this.hornGain.gain.value = 0;
    this.hornFilter = ctx.createBiquadFilter(); this.hornFilter.type = 'bandpass';
    this.hornFilter.frequency.value = 780; this.hornFilter.Q.value = 0.7;
    this.hornGain.connect(this.hornFilter); this.hornFilter.connect(ctx.destination);
    this.hornOsc = [];
    for (const f of [392, 466, 588]) {
      const o = ctx.createOscillator();
      o.type = 'square'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = f === 588 ? 0.35 : 1;
      o.connect(g); g.connect(this.hornGain); o.start();
      this.hornOsc.push(o);
    }

    this.roadSrc.start(); this.windSrc.start();
    this.ready = true;
    this.resume();
  },
  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  update(speedRatio, boosting, braking) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const r = Math.min(1.2, speedRatio);
    const roadTarget = 0.03 + r * 0.1 + (boosting ? 0.03 : 0) + (braking ? 0.02 : 0);
    this.roadGain.gain.setTargetAtTime(roadTarget, t, 0.12);
    this.roadFilter.frequency.setTargetAtTime(360 + r * 950, t, 0.2);
    this.windGain.gain.setTargetAtTime(0.012 + r * 0.075, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(1000 + r * 2400, t, 0.25);
  },
  horn(on) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.hornGain.gain.setTargetAtTime(on ? 0.19 : 0, t, on ? 0.008 : 0.04);
  }
};
const wakeAudio = () => { audio.init(); audio.resume(); };
window.addEventListener('pointerdown', wakeAudio, { once: true, passive: true });
window.addEventListener('keydown', wakeAudio, { once: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) audio.resume(); });

/* ------------------------------------------------------------------ */
/*  player car + decal                                                 */
/* ------------------------------------------------------------------ */
const plateTex = plateTexture();

function plainDecalTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 340;
  const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,255,255,0.96)';
  g.font = 'bold 150px "DejaVu Sans", Arial';
  g.fillText('ELHOSSAINY', 512, 140);
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(250, 235); g.lineTo(774, 235); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.78)';
  g.font = 'bold 54px "DejaVu Sans", Arial';
  g.fillText('RING ROAD  •  CAIRO', 512, 288);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let car = null;
let carParts = null;
const loader = new THREE.TextureLoader();
function placeCarIdle() {
  if (!car) return;
  sample(state.player.s, state.player.lat, car.position);
  car.rotation.y = headingAt(state.player.s);
}
function buildCar(decalTex) {
  if (car) scene.remove(car);
  carParts = makePlayerCar(decalTex, plateTex);
  car = carParts.group;
  scene.add(car);
  placeCarIdle();
}
if (CONFIG.usePhotoDecal) {
  loader.load('./decal.png', (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    buildCar(tex);
  }, undefined, () => buildCar(plainDecalTexture()));
} else {
  buildCar(plainDecalTexture());
}

/* ------------------------------------------------------------------ */
/*  traffic                                                            */
/* ------------------------------------------------------------------ */
const trafficRig = makeTraffic(scene, CONFIG.trafficCount);
const traffic = [];
for (let i = 0; i < CONFIG.trafficCount; i++) {
  traffic.push({
    s: (i / CONFIG.trafficCount) * L + 40,
    lat: LANE_OFFSETS[(i % 4)],
    targetLat: LANE_OFFSETS[(i % 4)],
    speed: 13 + Math.random() * 7,
    changeIn: 4 + Math.random() * 10
  });
}

/* ------------------------------------------------------------------ */
/*  markers                                                            */
/* ------------------------------------------------------------------ */
const pickup = makePickupMarker(); pickup.visible = false; scene.add(pickup);
const dest = makeDestMarker(); dest.visible = false; scene.add(dest);
const fuels = [];
for (let i = 0; i < 3; i++) {
  const f = makeFuelCan(); f.visible = false; scene.add(f);
  fuels.push({ s: 0, lat: ROAD_WIDTH / 2 - 2.2, mesh: f, active: false });
}

/* ------------------------------------------------------------------ */
/*  game state                                                         */
/* ------------------------------------------------------------------ */
const state = {
  running: false,
  over: false,
  player: { s: 0, lat: 0, speed: 0 },
  coins: 0,
  rides: 0,
  timeLeft: CONFIG.shiftSeconds,
  fuel: CONFIG.fuelStart,
  nitro: CONFIG.nitroStart,
  boosting: false,
  ride: 'none',
  pickupS: 0, pickupLat: 0,
  destS: 0, destLat: 0,
  rideDistance: 0,
  shake: 0,
  lastHit: -99,
  clock: 0,
  orbit: 0
};
const best = { value: Number(localStorage.getItem(CONFIG.bestKey) || 0) };

/* ------------------------------------------------------------------ */
/*  HUD                                                                */
/* ------------------------------------------------------------------ */
const el = (id) => document.getElementById(id);
const hud = {
  coins: el('coinsVal'), timer: el('timerVal'), timerChip: el('timer'),
  fuelFill: el('fuelFill'), fuelBar: el('fuelBar'),
  nitroFill: el('nitroFill'), nitroBar: el('nitroBar'), nitroBtn: el('nitroBtn'),
  speed: el('speedVal'),
  hint: el('hint'), hintText: el('hintText'), hintDist: el('hintDist'),
  toast: el('toast')
};
let lastHud = {};
function setText(node, key, value) {
  if (lastHud[key] !== value) { lastHud[key] = value; node.textContent = value; }
}
let toastTimer = null;
function toast(msg, kind = '') {
  hud.toast.textContent = msg;
  hud.toast.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { hud.toast.className = ''; }, 1400);
}
function fmtTime(t) {
  const m = Math.floor(Math.max(0, t) / 60);
  const s = Math.floor(Math.max(0, t) % 60);
  return m + ':' + String(s).padStart(2, '0');
}

/* ------------------------------------------------------------------ */
/*  input                                                              */
/* ------------------------------------------------------------------ */
const input = { left: false, right: false, brake: false, gas: false, nitro: false, horn: false };
function holdButton(node, key, onDown) {
  const on = (e) => {
    e.preventDefault();
    input[key] = true; node.classList.add('active');
    if (onDown) onDown();
  };
  const off = (e) => { if (e) e.preventDefault(); input[key] = false; node.classList.remove('active'); };
  node.addEventListener('pointerdown', on);
  node.addEventListener('pointerup', off);
  node.addEventListener('pointercancel', off);
  node.addEventListener('pointerleave', off);
  node.addEventListener('contextmenu', (e) => e.preventDefault());
}
holdButton(el('leftBtn'), 'left');
holdButton(el('rightBtn'), 'right');
holdButton(el('brakeBtn'), 'brake');
holdButton(el('gasBtn'), 'gas');
holdButton(el('nitroBtn'), 'nitro');
holdButton(el('hornBtn'), 'horn', () => audio.horn(true));

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') input.left = true;
  if (e.key === 'ArrowRight') input.right = true;
  if (e.key === 'ArrowUp') input.gas = true;
  if (e.key === 'ArrowDown') { input.brake = true; e.preventDefault(); }
  if (e.key === ' ') { input.nitro = true; e.preventDefault(); }
  if (e.key === 'h' || e.key === 'H') { input.horn = true; audio.horn(true); }
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft') input.left = false;
  if (e.key === 'ArrowRight') input.right = false;
  if (e.key === 'ArrowUp') input.gas = false;
  if (e.key === 'ArrowDown') input.brake = false;
  if (e.key === ' ') input.nitro = false;
  if (e.key === 'h' || e.key === 'H') { input.horn = false; audio.horn(false); }
});

/* ------------------------------------------------------------------ */
/*  ride spawning                                                      */
/* ------------------------------------------------------------------ */
function spawnPickup(aheadFromPlayer = 110) {
  const p = state.player;
  state.pickupS = p.s + aheadFromPlayer + Math.random() * 60;
  state.pickupLat = 4.4;
  state.ride = 'toPickup';
  pickup.visible = true;
  sample(state.pickupS, state.pickupLat, pickup.position);
  pickup.position.y = 0;
  dest.visible = false;
}
function spawnDest() {
  const p = state.player;
  const dist = 280 + Math.random() * 260;
  state.destS = p.s + dist;
  state.destLat = LANE_OFFSETS[Math.random() < 0.5 ? 0 : 3];
  state.ride = 'toDest';
  dest.visible = true;
  sample(state.destS, state.destLat, dest.position);
  dest.position.y = 0;
  state.rideDistance = dist;
}
function resetFuels() {
  const p = state.player;
  fuels.forEach((f, i) => {
    f.s = p.s + 380 + i * 430 + Math.random() * 120;
    f.active = true;
    f.mesh.visible = true;
    sample(f.s, f.lat, f.mesh.position);
  });
}

/* ------------------------------------------------------------------ */
/*  start / end                                                        */
/* ------------------------------------------------------------------ */
function startRun() {
  audio.init();
  state.running = true;
  state.over = false;
  state.player = { s: 0, lat: 0, speed: 0 };
  state.coins = 0;
  state.rides = 0;
  state.timeLeft = CONFIG.shiftSeconds;
  state.fuel = CONFIG.fuelStart;
  state.nitro = CONFIG.nitroStart;
  state.boosting = false;
  state.shake = 0;
  state.lastHit = -99;
  state.clock = 0;
  state.ride = 'none';
  pickup.visible = false; dest.visible = false;
  el('startScreen').classList.add('hidden');
  el('overScreen').classList.add('hidden');
  traffic.forEach((t, i) => {
    t.s = state.player.s + 70 + i * (L / CONFIG.trafficCount);
    t.speed = 13 + Math.random() * 7;
  });
  resetFuels();
  spawnPickup(120);
  lastHud = {};
}
function endRun(reason) {
  state.running = false;
  state.over = true;
  audio.horn(false);
  if (state.coins > best.value) {
    best.value = state.coins;
    localStorage.setItem(CONFIG.bestKey, String(best.value));
  }
  el('endCoins').textContent = state.coins;
  el('endRides').textContent = state.rides;
  el('endBest').textContent = best.value;
  el('endReason').textContent = reason;
  el('overScreen').classList.remove('hidden');
}
el('startBtn').addEventListener('click', startRun);
el('againBtn').addEventListener('click', startRun);

/* ------------------------------------------------------------------ */
/*  update                                                             */
/* ------------------------------------------------------------------ */
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler();

const speedCap = () => Math.min(CONFIG.maxSpeedCap, CONFIG.baseSpeed + state.clock * CONFIG.rampPerSecond);

function updatePlayer(dt) {
  const p = state.player;
  const cap = speedCap();

  // nitro
  state.boosting = input.nitro && state.nitro > 0.5 && state.running;
  if (state.boosting) state.nitro = Math.max(0, state.nitro - 26 * dt);
  else state.nitro = Math.min(100, state.nitro + 7.5 * dt);
  hud.nitroBtn.classList.toggle('empty', state.nitro < 3);

  // steering
  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const agility = 2.4 + Math.min(p.speed / 40, 1) * 4.2;
  p.lat += steer * agility * dt;
  const limit = ROAD_WIDTH / 2 - 1.0;
  if (p.lat > limit) { p.lat = limit; p.speed *= 0.985; }
  if (p.lat < -limit) { p.lat = -limit; p.speed *= 0.985; }

  // throttle / brake / coast
  const hasFuel = state.fuel > 0;
  const target = state.boosting ? cap + 14 : (input.gas ? cap : cap * 0.7);
  if (input.brake) {
    p.speed = Math.max(0, p.speed - 19 * dt);
  } else if (!hasFuel) {
    p.speed = Math.max(0, p.speed - 5 * dt);
  } else if (p.speed < target) {
    const accel = state.boosting ? 24 : (input.gas ? 13 : 6.5);
    p.speed = Math.min(target, p.speed + accel * dt);
  } else {
    p.speed = Math.max(target, p.speed - 4.5 * dt);
  }

  p.s += p.speed * dt;
  p.s = ((p.s % L) + L) % L;

  if (state.running) {
    state.fuel = Math.max(0, state.fuel - (0.42 + (p.speed / CONFIG.maxSpeedCap) * 1.3) * dt);
    if (state.fuel <= 0) { endRun('البنزين خلص'); return; }
  }

  // place the car
  sample(p.s, p.lat, car.position);
  const head = headingAt(p.s);
  car.rotation.y = head - steer * 0.05;
  car.rotation.z = -steer * 0.035;
  car.position.y = 0.02 + Math.sin(state.clock * 12) * 0.004 * (p.speed / 40);

  // lights
  if (carParts) {
    const braking = input.brake || !state.running;
    carParts.brakeMat.color.setHex(braking ? 0xff2b18 : 0x58100f);
    const blinkOn = Math.sin(state.clock * 13) > 0;
    const amber = 0xffa719, off = 0x4a2a00;
    for (const m of carParts.indicators.left) m.color.setHex(input.left && blinkOn ? amber : off);
    for (const m of carParts.indicators.right) m.color.setHex(input.right && blinkOn ? amber : off);
  }

  audio.update(p.speed / CONFIG.maxSpeedCap, state.boosting, input.brake);
}

function updateTraffic(dt) {
  const p = state.player;
  const baseSpeed = 13 + Math.min(9, state.clock * 0.18);
  for (let i = 0; i < traffic.length; i++) {
    const t = traffic[i];
    t.s = ((t.s + t.speed * dt) % L + L) % L;
    t.changeIn -= dt;
    if (t.changeIn <= 0) {
      t.changeIn = 6 + Math.random() * 10;
      const lanes = LANE_OFFSETS.filter((l) => Math.abs(l - t.lat) > 0.1);
      t.targetLat = lanes[Math.floor(Math.random() * lanes.length)];
    }
    t.lat += Math.sign(t.targetLat - t.lat) * Math.min(Math.abs(t.targetLat - t.lat), 1.6 * dt);

    sample(t.s, t.lat, _v1);
    const h = headingAt(t.s);
    _e.set(0, h, 0); _q.setFromEuler(_e);

    _m.compose(_v2.copy(_v1).setY(0.64), _q, _sc);
    trafficRig.bodies.setMatrixAt(i, _m);
    _v3.set(Math.sin(h), 0, Math.cos(h)).multiplyScalar(-0.12);
    _m.compose(_v2.copy(_v1).setY(1.18).add(_v3), _q, _sc);
    trafficRig.cabins.setMatrixAt(i, _m);
    _m.compose(_v2.copy(_v1).setY(0.3), _q, _sc);
    trafficRig.skirts.setMatrixAt(i, _m);
    _v3.set(Math.sin(h), 0, Math.cos(h)).multiplyScalar(-2.12);
    _m.compose(_v2.copy(_v1).setY(0.72).add(_v3), _q, _sc);
    trafficRig.lights.setMatrixAt(i, _m);

    if (state.running && state.clock - state.lastHit > 1.1) {
      const ds = Math.abs(wrapS(t.s - p.s));
      const dl = Math.abs(t.lat - p.lat);
      if (ds < 3.5 && dl < 1.55) {
        state.lastHit = state.clock;
        p.speed = Math.min(p.speed, 4);
        state.coins = Math.max(0, state.coins - 15);
        state.timeLeft = Math.max(0, state.timeLeft - 4);
        state.shake = 0.55;
        toast('خبطت! −15', 'bad');
      }
    }
  }
  trafficRig.bodies.instanceMatrix.needsUpdate = true;
  trafficRig.cabins.instanceMatrix.needsUpdate = true;
  trafficRig.skirts.instanceMatrix.needsUpdate = true;
  trafficRig.lights.instanceMatrix.needsUpdate = true;
}

function updateRide(dt) {
  const p = state.player;
  if (!state.running) return;

  if (state.ride === 'toPickup') {
    const ds = wrapS(state.pickupS - p.s);
    const dl = Math.abs(state.pickupLat - p.lat);
    if (ds < 26 && ds > -32 && dl < 6 && p.speed < 4.5) {
      state.ride = 'toDest';
      pickup.visible = false;
      spawnDest();
      toast('الراكب ركب — يلا نوصّله', 'good');
    } else if (ds < -45) {
      spawnPickup(200);
      toast('الراكب مشي — في واحد تاني مستني', 'bad');
    }
  } else if (state.ride === 'toDest') {
    const ds = wrapS(state.destS - p.s);
    const dl = Math.abs(state.destLat - p.lat);
    if (ds < 28 && ds > -32 && dl < 7 && p.speed < 4.5) {
      const fare = Math.round(30 + state.rideDistance * 0.07);
      state.coins += fare;
      state.rides += 1;
      state.timeLeft += 18;
      state.fuel = Math.min(100, state.fuel + 6);
      state.nitro = Math.min(100, state.nitro + 25);
      dest.visible = false;
      toast('+' + fare + ' جنيه', 'good');
      spawnPickup(150);
    } else if (ds < -70) {
      state.destS = p.s + 160;
      state.rideDistance = 160;
      sample(state.destS, state.destLat, dest.position);
      toast('العميل قال قدّام شوية', 'bad');
    }
  }

  for (const f of fuels) {
    if (!f.active) continue;
    const ds = wrapS(f.s - p.s);
    if (ds < 5 && ds > -5 && Math.abs(f.lat - p.lat) < 3.4) {
      f.active = false;
      f.mesh.visible = false;
      state.fuel = Math.min(100, state.fuel + 40);
      toast('بنزين +40', 'good');
      f.s = p.s + 430 + Math.random() * 280;
      f.active = true;
      f.mesh.visible = true;
      sample(f.s, f.lat, f.mesh.position);
    }
  }
}

function updateMarkersVisual(dt) {
  const t = state.clock;
  pickup.position.y = 0;
  pickup.userData.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.07);
  dest.position.y = 0;
  dest.userData.ring.scale.setScalar(1 + Math.sin(t * 4 + 1) * 0.07);
  for (const f of fuels) {
    if (f.active) f.mesh.rotation.y += dt * 1.6;
  }
}

function updateHud() {
  setText(hud.coins, 'coins', String(state.coins));
  setText(hud.timer, 'time', fmtTime(state.timeLeft));
  if (state.timeLeft < 30) hud.timerChip.classList.add('low');
  else hud.timerChip.classList.remove('low');

  const fuelPct = Math.round(state.fuel);
  if (lastHud.fuel !== fuelPct) {
    lastHud.fuel = fuelPct;
    hud.fuelFill.style.width = fuelPct + '%';
    if (fuelPct < 30) hud.fuelBar.classList.add('low'); else hud.fuelBar.classList.remove('low');
  }
  const nitroPct = Math.round(state.nitro);
  if (lastHud.nitro !== nitroPct) {
    lastHud.nitro = nitroPct;
    hud.nitroFill.style.width = nitroPct + '%';
  }
  setText(hud.speed, 'speed', String(Math.round(state.player.speed * 3.6)));

  let show = false, text = '', dist = '';
  if (state.running) {
    if (state.ride === 'toPickup') {
      const d = Math.max(0, Math.round(wrapS(state.pickupS - state.player.s)));
      show = true; text = d < 45 ? 'فرامل — الراكب هنا' : 'راكب على بعد';
      dist = d + 'م';
      hud.hint.className = 'show';
    } else if (state.ride === 'toDest') {
      const d = Math.max(0, Math.round(wrapS(state.destS - state.player.s)));
      show = true; text = d < 45 ? 'فرامل — نزّل هنا' : 'مكان النزول';
      dist = d + 'م';
      hud.hint.className = 'show dest';
    }
  }
  if (!show) hud.hint.className = '';
  if (show) { setText(hud.hintText, 'hintText', text); setText(hud.hintDist, 'hintDist', dist); }
}

/* ------------------------------------------------------------------ */
/*  camera                                                             */
/* ------------------------------------------------------------------ */
const camTarget = new THREE.Vector3();
const camLook = new THREE.Vector3();
function updateCamera(dt) {
  const p = state.player;
  sample(p.s, p.lat, _v1);
  const head = headingAt(p.s);
  const f = _v2.set(Math.sin(head), 0, Math.cos(head));

  if (state.running) {
    camTarget.copy(_v1).addScaledVector(f, -7.0).setY(3.15);
    camLook.copy(_v1).addScaledVector(f, 6.2).setY(1.05);
  } else {
    state.orbit += dt * 0.35;
    const a = head + Math.PI + state.orbit * 0.9;
    camTarget.set(_v1.x + Math.sin(a) * 6.4, 2.1, _v1.z + Math.cos(a) * 6.4);
    camLook.copy(_v1).setY(0.9);
  }

  if (state.shake > 0.001) {
    camTarget.x += (Math.random() - 0.5) * state.shake;
    camTarget.y += (Math.random() - 0.5) * state.shake * 0.6;
    state.shake *= Math.exp(-4 * dt);
  }

  const k = 1 - Math.exp(-8 * dt);
  camera.position.lerp(camTarget, state.running ? k : 1 - Math.exp(-4 * dt));
  camera.lookAt(camLook);

  const targetFov = 62 + Math.min(state.player.speed / CONFIG.maxSpeedCap, 1) * 10;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
}

/* ------------------------------------------------------------------ */
/*  main loop                                                          */
/* ------------------------------------------------------------------ */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.clock += dt;

  if (state.running) {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) { state.timeLeft = 0; endRun('الوقت خلص'); }
  }

  if (car) {
    if (state.running) updatePlayer(dt);
    else {
      sample(state.player.s, state.player.lat, car.position);
      car.rotation.y = headingAt(state.player.s);
      if (carParts) carParts.brakeMat.color.setHex(0xff2b18);
      audio.update(0, false, false);
    }
  }
  updateTraffic(dt);
  updateRide(dt);
  updateMarkersVisual(dt);
  updateHud();
  if (audio.ready) audio.horn(input.horn);
  updateCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

placeCarIdle();
camera.position.set(0, 5, -10);
el('loadNote').remove();
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => { last = performance.now(); });

// small debug handle (harmless in play, used to verify the build)
window.__game = { state, audio, input, get cap() { return speedCap(); } };
