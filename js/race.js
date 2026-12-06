// 糸島トゥクトゥク レースエンジン：6台レース進行・AI対戦・物理・周回判定・順位判定
import * as THREE from 'three';
import * as G from './geo.js';
import * as X from './tex.js';
import {
  collide,
  createChickenMesh,
  createOysterShellMesh,
  createEggMesh,
  createYamakasaMesh,
  createAmaouMesh,
  createCharcoalMesh,
  createMiniMeotoMesh,
} from './world.js';

const { groundH, SIZE, X0, Z0, clamp, lerp } = G;

export const angDiff = (a, b) => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

// レーサー定義（計6台：プレイヤー1台＋AIトゥクトゥク5台）
export const RACER_CONFIGS = [
  {
    id: 'p1', name: '糸島トゥクトゥク (YOU)', isAI: false, num: '1',
    primary: '#12b5a8', stripe1: '#ff4f8b', stripe2: '#ffd23f', accent: '#ffffff',
  },
  {
    id: 'ai1', name: 'いとゴン号', isAI: true, num: '2',
    primary: '#2bb673', stripe1: '#ffd23f', stripe2: '#ffffff', accent: '#005826',
    speedMult: 0.96, cornerSkill: 1.04, avoidSkill: 1.0, aggression: 0.98,
  },
  {
    id: 'ai2', name: '二見サンセット号', isAI: true, num: '3',
    primary: '#f97316', stripe1: '#ffd23f', stripe2: '#ffffff', accent: '#fff7ed',
    speedMult: 0.99, cornerSkill: 0.96, avoidSkill: 0.92, aggression: 1.04,
  },
  {
    id: 'ai3', name: '白糸マイナスイオン号', isAI: true, num: '4',
    primary: '#0284c7', stripe1: '#ffffff', stripe2: '#7dd3fc', accent: '#ffffff',
    speedMult: 0.98, cornerSkill: 1.12, avoidSkill: 1.15, aggression: 0.95,
  },
  {
    id: 'ai4', name: '芥屋ブラック号', isAI: true, num: '5',
    primary: '#1d3557', stripe1: '#ffd166', stripe2: '#457b9d', accent: '#f1faee',
    speedMult: 1.02, cornerSkill: 0.94, avoidSkill: 0.95, aggression: 1.06,
  },
  {
    id: 'ai5', name: '伊都菜彩グリーン号', isAI: true, num: '6',
    primary: '#65a30d', stripe1: '#ffb300', stripe2: '#ffffff', accent: '#ecfccb',
    speedMult: 1.0, cornerSkill: 1.14, avoidSkill: 1.08, aggression: 1.01,
  },
];

export function createTukTukModel(cfg = RACER_CONFIGS[0]) {
  const car = new THREE.Group();
  const rig = new THREE.Group();
  car.add(rig);

  const bodyT = cfg.isAI === false && cfg.useDefaultTex ? X.bodyTex() : X.bodyCustomTex(cfg);
  const bodyM = new THREE.MeshLambertMaterial({ map: bodyT });
  const dark = new THREE.MeshLambertMaterial({ color: 0x232326 });
  const mk = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    rig.add(m);
    return m;
  };

  mk(new THREE.BoxGeometry(1.5, 0.12, 2.6), dark, 0, 0.42, -0.1);
  mk(new THREE.BoxGeometry(1.5, 0.75, 1.7), bodyM, 0, 0.8, -0.55);
  mk(new THREE.BoxGeometry(0.95, 0.85, 1.0), bodyM, 0, 0.82, 1.0);
  mk(new THREE.BoxGeometry(0.7, 0.5, 0.5), bodyM, 0, 0.7, 1.55);

  const seatM = new THREE.MeshLambertMaterial({ color: 0xb02a3a });
  mk(new THREE.BoxGeometry(1.3, 0.3, 0.7), seatM, 0, 1.2, -1.0);
  mk(new THREE.BoxGeometry(1.3, 0.55, 0.15), seatM, 0, 1.5, -1.38);
  mk(new THREE.BoxGeometry(0.5, 0.25, 0.5), seatM, 0, 1.1, 0.2);

  const roofMats = [0, 1, 2, 3, 4, 5].map((i) =>
    i === 2
      ? new THREE.MeshLambertMaterial({ map: X.canopyTex() })
      : new THREE.MeshLambertMaterial({ color: cfg.primary || '#ffd23f' })
  );
  mk(new THREE.BoxGeometry(1.95, 0.09, 2.75), roofMats, 0, 2.15, -0.15);

  const poleG = new THREE.CylinderGeometry(0.035, 0.035, 1.2, 6);
  const poleM = new THREE.MeshLambertMaterial({ color: 0xdddddd });
  for (const [x, z] of [[-0.85, 1.0], [0.85, 1.0], [-0.85, -1.35], [0.85, -1.35]]) {
    mk(poleG, poleM, x, 1.55, z);
  }
  const head = mk(
    new THREE.SphereGeometry(0.2, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff4c0 }),
    0, 0.95, 1.8
  );
  head.castShadow = false;

  const tireM = new THREE.MeshLambertMaterial({ map: X.tireTex() });
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.2, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.22, 8);
  rimGeo.rotateZ(Math.PI / 2);
  const rimM = new THREE.MeshLambertMaterial({ color: 0xd9d9d9 });
  const mkWheel = (x, z) => {
    const sg = new THREE.Group();
    sg.position.set(x, 0.34, z);
    rig.add(sg);
    const spin = new THREE.Group();
    sg.add(spin);
    const w = new THREE.Mesh(wheelGeo, tireM);
    w.castShadow = true;
    const r = new THREE.Mesh(rimGeo, rimM);
    spin.add(w, r);
    return { steer: sg, spin };
  };
  const wF = mkWheel(0, 1.25);
  const wL = mkWheel(-0.88, -0.9);
  const wR = mkWheel(0.88, -0.9);

  const bar = mk(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), poleM, 0, 1.25, 0.75);
  bar.rotation.z = Math.PI / 2;

  const drv = new THREE.Group();
  rig.add(drv);
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.17, 0.35, 4, 8),
    new THREE.MeshLambertMaterial({ color: cfg.isAI ? cfg.stripe1 : 0x2f6fb5 })
  );
  torso.position.set(0, 1.55, 0.15);
  torso.castShadow = true;
  const hd = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xe0b08c })
  );
  hd.position.set(0, 2.0, 0.15);
  hd.castShadow = true;
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.17, 0.08, 10),
    new THREE.MeshLambertMaterial({ color: cfg.isAI ? cfg.primary : 0xffffff })
  );
  cap.position.set(0, 2.1, 0.15);
  drv.add(torso, hd, cap);

  // 無敵オーラメッシュ（天然真鯛使用時に点灯）
  const auraGeo = new THREE.SphereGeometry(2.3, 16, 12);
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xffd700, transparent: true, opacity: 0,
    wireframe: true, side: THREE.DoubleSide,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.set(0, 1.1, 0);
  auraMesh.visible = false;
  rig.add(auraMesh);

  // ブースト排気炎（ミニターボ・ロケットスタート・またいちの塩用）
  const flameGeo = new THREE.ConeGeometry(0.22, 1.0, 6);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x40a9ff, transparent: true, opacity: 0 });
  const flameL = new THREE.Mesh(flameGeo, flameMat);
  flameL.position.set(-0.4, 0.5, -1.6);
  const flameR = new THREE.Mesh(flameGeo, flameMat);
  flameR.position.set(0.4, 0.5, -1.6);
  rig.add(flameL, flameR);

  // 前原の山笠（キラー突進時に車体全体を覆う神輿3Dモデル）
  const yamakasaMesh = createYamakasaMesh();
  yamakasaMesh.position.set(0, 0.25, 0);
  yamakasaMesh.scale.set(1.2, 1.2, 1.2);
  yamakasaMesh.visible = false;
  rig.add(yamakasaMesh);

  return { carGroup: car, rig, wF, wL, wR, drv, auraMesh, boostFlames: { flameL, flameR, flameMat }, yamakasaMesh };
}

export class RaceManager {
  constructor(scene, sound = null, courseId = 'maebara') {
    this.scene = scene;
    this.sound = sound;
    this.state = 'IDLE'; // IDLE, ATTRACT, OPENING, COUNTDOWN, RACING, FINISHED
    this.openingTimer = 0;
    this.openingDuration = 3.8;
    this.countdownTimer = 3.8;
    this.raceTime = 0;
    this.racers = [];
    this.activeProjectiles = [];
    this.activeChickens = [];
    this.activeTraps = [];
    this.onRaceEvent = null;
    this.isWrongWay = false;
    this.playerInkTimer = 0;
    this.resultShown = false;
    this.itemHistory = [];
    this.playerBestLapTime = Infinity;
    this.lastCrashEmitAt = -10;
    this.visible = false;

    // オンライン対戦状態
    this.onlineMode = null; // null | 'host' | 'guest'
    this.localSlot = 0;
    this.onlineCallbacks = {};
    this.nextNetId = 1;
    this.firstHumanFinishAt = null;
    this.finalStandings = null;
    this.remoteEntities = {
      proj: new Map(),
      chk: new Map(),
      trp: new Map(),
    };

    this.initRacers();
    this.loadCourse(courseId, null, false);
    this.setVisible(false);
  }

  setOnlineCallbacks(cbs = {}) {
    this.onlineCallbacks = cbs || {};
  }

  configureOnlineRacers(slots = [], localSlot = 0, mode = 'host') {
    this.onlineMode = mode;
    this.localSlot = Math.max(0, Math.min(this.racers.length - 1, Number(localSlot) || 0));
    const slotMap = new Map();
    for (const s of slots) {
      if (s && typeof s.slot === 'number') slotMap.set(s.slot, s);
    }
    this.racers.forEach((r, idx) => {
      const base = RACER_CONFIGS[idx];
      const onlineEntry = slotMap.get(idx);
      if (onlineEntry && !onlineEntry.isAI) {
        r.isAI = false;
        r.isRemoteHuman = idx !== this.localSlot;
        r.name = onlineEntry.name || `プレイヤー${idx + 1}`;
        r.disconnected = false;
      } else {
        r.isAI = true;
        r.isRemoteHuman = false;
        r.name = base.name;
        r.disconnected = false;
      }
      r.hitLockTimer = 0;
      r.netTarget = null;
    });
    this.player = this.racers[this.localSlot] || this.racers[0];
  }

  clearOnlineMode() {
    this.onlineMode = null;
    this.localSlot = 0;
    this.firstHumanFinishAt = null;
    this.finalStandings = null;
    this._clearRemoteEntities();
    this.racers.forEach((r, idx) => {
      const base = RACER_CONFIGS[idx];
      r.isAI = Boolean(base.isAI);
      r.isRemoteHuman = false;
      r.disconnected = false;
      r.name = base.name;
      r.hitLockTimer = 0;
      r.netTarget = null;
    });
    this.player = this.racers[0];
  }

  convertRacerToAI(slotIdx, labelName = null) {
    const r = this.racers[slotIdx];
    if (!r || r === this.player) return;
    r.isAI = true;
    r.isRemoteHuman = false;
    r.disconnected = true;
    if (labelName) r.name = `${labelName} (AI)`;
    else if (!r.name.endsWith('(AI)')) r.name = `${r.name} (AI)`;
    if (this.onlineMode === 'host' && this.state === 'RACING') {
      this._checkOnlineRaceCompletion();
    }
  }

  _clearRemoteEntities() {
    for (const group of ['proj', 'chk', 'trp']) {
      const m = this.remoteEntities[group];
      for (const ent of m.values()) {
        if (ent.mesh && this.scene) this.scene.remove(ent.mesh);
      }
      m.clear();
    }
  }

  _notifyOnlineEvent(type, detail) {
    if (this.onlineMode === 'host' && typeof this.onlineCallbacks.onBroadcastEvent === 'function') {
      this.onlineCallbacks.onBroadcastEvent(type, detail);
    }
  }

  _notifyEffectApply(racer, patch) {
    if (this.onlineMode !== 'host' || !racer || racer === this.player || racer.isAI) return;
    const slot = this.racers.indexOf(racer);
    if (slot >= 0 && typeof this.onlineCallbacks.onEffectApply === 'function') {
      this.onlineCallbacks.onEffectApply(slot, patch);
    }
  }

  recordItemHistory(entry) {
    if (!entry) return;
    this.itemHistory.push({
      ...entry,
      at: Math.round((Number(this.raceTime) || 0) * 100) / 100,
    });
    if (this.itemHistory.length > 24) this.itemHistory.shift();
  }

  getItemHistory() {
    return [...this.itemHistory];
  }

  _sfx(name, ...args) {
    if (this.state === 'ATTRACT') return;
    if (this.sound && typeof this.sound[name] === 'function') {
      this.sound[name](...args);
    }
  }

  emitEvent(type, detail = null) {
    if (this.state === 'ATTRACT') return;
    if (typeof this.onRaceEvent === 'function') {
      this.onRaceEvent(type, detail);
    }
  }

  initRacers() {
    RACER_CONFIGS.forEach((cfg, idx) => {
      const model = createTukTukModel(cfg);
      this.scene.add(model.carGroup);
      const racer = {
        ...cfg,
        ...model,
        x: 0, y: 0, z: 0, h: 0,
        vx: 0, vz: 0, vy: 0,
        speed: 0, steer: 0, pitch: 0, roll: 0, spin: 0, shake: 0,
        grounded: true,
        drift: 0, driftDir: 0, driftTime: 0, miniTurboLevel: 0, driftMag: 0,
        spinTimer: 0,
        boostTimer: 0,
        invincibleTimer: 0,
        giantTimer: 0,
        yamakasaTimer: 0,
        porkTimer: 0,
        charcoalSlowTimer: 0,
        aiSquidBlindTimer: 0,
        squashTimer: 0,
        curScaleXZ: 1.0,
        curScaleY: 1.0,
        item: null,
        itemRolling: false,
        itemRollTimer: 0,
        itemRollDisplay: null,
        itemNext: null,
        itemUsed: false,
        inputThr: 0, inputBrk: 0, inputStr: 0,
        lap: 0, nextCp: 1, passedCpCount: 0,
        s: 0, totalProgress: 0, rank: idx + 1,
        finished: false, finishTime: 0,
        lapTimes: [], currentLapTime: 0,
        laneOffset: (Math.random() - 0.5) * 4.4,
        aiAggression: (cfg.aggression || 1.0) * (0.97 + Math.random() * 0.06),
        aiItemDecisionTimer: 1.0 + Math.random() * 2.0,
        aiStuckTimer: 0, aiUnstuckTimer: 0, aiUnstuckDir: 1.0,
        isOffCourse: false, courseDist: 0,
      };
      this.racers.push(racer);
    });
    this.player = this.racers[0];
  }

  setVisible(vis) {
    this.visible = Boolean(vis);
    for (const r of this.racers) {
      if (r.carGroup) r.carGroup.visible = this.visible;
    }
    for (const p of this.activeProjectiles) if (p.mesh) p.mesh.visible = this.visible;
    for (const c of this.activeChickens) if (c.mesh) c.mesh.visible = this.visible;
    for (const t of this.activeTraps) if (t.mesh) t.mesh.visible = this.visible;
  }

  loadCourse(courseId = 'maebara', world = null, startMode = true) {
    this.currentCourseId = courseId || 'maebara';
    this.course = G.getCourse(this.currentCourseId);
    this.circuitSamples = this.course.samples;
    this.circuitLength = this.course.length;
    this.checkpoints = this.course.checkpoints;
    this.totalLaps = this.course.laps || 3;
    this.openingTimer = 0;
    this.openingDuration = 3.8;
    this.countdownTimer = 3.8;
    this.raceTime = 0;
    if (startMode === 'opening') this.state = 'OPENING';
    else if (startMode === 'attract') this.state = 'ATTRACT';
    else if (startMode === true || startMode === 'countdown') this.state = 'COUNTDOWN';
    else this.state = 'IDLE';
    this.resultShown = false;
    this.isWrongWay = false;
    this.playerInkTimer = 0;
    this.itemHistory = [];
    this.playerBestLapTime = Infinity;
    this.lastCrashEmitAt = -10;

    this.activeProjectiles.forEach((p) => { if (p.mesh && this.scene) this.scene.remove(p.mesh); });
    this.activeChickens.forEach((c) => { if (c.mesh && this.scene) this.scene.remove(c.mesh); });
    this.activeTraps.forEach((t) => { if (t.mesh && this.scene) this.scene.remove(t.mesh); });
    this.activeProjectiles = [];
    this.activeChickens = [];
    this.activeTraps = [];
    this._clearRemoteEntities();
    this.firstHumanFinishAt = null;
    this.finalStandings = null;

    const s0 = this.circuitSamples[0];
    const th = Math.atan2(s0.tx, s0.tz);

    this.racers.forEach((r, idx) => {
      const row = Math.floor(idx / 2);
      const col = idx % 2;
      const lateralOff = col === 0 ? -2.8 : 2.8;
      const forwardOff = -4.0 - row * 6.5;

      const gx = s0.x + s0.nx * lateralOff + s0.tx * forwardOff;
      const gz = s0.z + s0.nz * lateralOff + s0.tz * forwardOff;
      const gy = groundH(gx, gz);

      r.x = gx; r.y = gy; r.z = gz; r.h = th;
      if (this.state === 'ATTRACT') {
        const initSpd = 15.0 + (5 - idx) * 0.7;
        r.vx = Math.sin(th) * initSpd;
        r.vz = Math.cos(th) * initSpd;
        r.speed = initSpd;
      } else {
        r.vx = r.vz = r.speed = 0;
      }
      r.vy = 0;
      r.steer = r.pitch = r.roll = r.spin = r.shake = 0;
      r.grounded = true;
      r.drift = 0; r.driftDir = 0; r.driftTime = 0; r.miniTurboLevel = 0; r.driftMag = 0;
      r.spinTimer = 0; r.boostTimer = 0; r.invincibleTimer = 0;
      r.giantTimer = 0; r.yamakasaTimer = 0; r.porkTimer = 0;
      r.charcoalSlowTimer = 0; r.aiSquidBlindTimer = 0; r.squashTimer = 0;
      r.curScaleXZ = 1.0; r.curScaleY = 1.0;
      r.item = null; r.itemRolling = false; r.itemRollTimer = 0; r.itemRollDisplay = null; r.itemNext = null; r.itemUsed = false;
      r.aiItemDecisionTimer = 1.0 + Math.random() * 2.0;
      r.inputThr = 0; r.inputBrk = 0; r.inputStr = 0;
      r.lap = 0; r.nextCp = 1; r.passedCpCount = 0;
      r.s = Math.max(0, this.circuitLength + forwardOff);
      r.totalProgress = forwardOff;
      r.rank = idx + 1;
      r.finished = false;
      r.finishTime = 0;
      r.lapTimes = [];
      r.currentLapTime = 0;
      r.aiStuckTimer = 0; r.aiUnstuckTimer = 0;
      r.isOffCourse = false; r.courseDist = 0;
      r.hitLockTimer = 0;
      r.netTarget = null;

      if (r.carGroup) {
        r.carGroup.position.set(gx, gy, gz);
        r.carGroup.rotation.y = th;
      }
      if (r.rig) r.rig.scale.set(1, 1, 1);
      if (r.auraMesh) r.auraMesh.visible = false;
      if (r.yamakasaMesh) r.yamakasaMesh.visible = false;
      if (r.boostFlames) r.boostFlames.flameMat.opacity = 0;
    });

    if (world && world.setCourseMode) {
      world.setCourseMode(this.currentCourseId);
      this.syncGateLights(world, 3.8);
    }
  }

  startAttract(courseId = 'maebara', world = null) {
    this.loadCourse(courseId, world, 'attract');
    this.setVisible(true);
  }

  skipOpening(world = null) {
    if (this.state !== 'OPENING') return false;
    this.state = 'COUNTDOWN';
    this.countdownTimer = 3.8;
    this.syncGateLights(world, 3.8);
    return true;
  }

  syncGateLights(world, cd) {
    if (!world || !world.startGate || !world.startGate.lights) return;
    const lights = world.startGate.lights;
    const go = this.state === 'RACING' || this.state === 'FINISHED';
    lights.forEach((l, i) => {
      let on = false;
      if (go) on = i === 3;
      else if (i === 0) on = cd <= 3.1;
      else if (i === 1) on = cd <= 2.1;
      else if (i === 2) on = cd <= 1.1;
      l.bulb.material.color.setHex(on ? l.onColor : l.offColor);
    });
  }

  respawnPlayer() {
    const r = this.player;
    if (!r || !this.circuitSamples || !this.circuitSamples.length) return;
    const proj = G.getCoursePathProjection(r.x, r.z, this.course, r.h);
    const pt = this.circuitSamples[proj.index % this.circuitSamples.length] || this.circuitSamples[0];
    r.x = pt.x;
    r.z = pt.z;
    r.y = groundH(r.x, r.z);
    r.h = Math.atan2(pt.tx, pt.tz);
    r.vx = r.vz = r.vy = r.speed = 0;
    r.steer = 0;
    r.drift = 0;
    r.driftTime = 0;
    r.miniTurboLevel = 0;
  }

  update(dt, playerInput, world, countdownDt = dt) {
    if (this.state === 'IDLE') return;
    if (this.playerInkTimer > 0) this.playerInkTimer = Math.max(0, this.playerInkTimer - dt);

    // オンラインゲスト：自車のみローカル物理、他車・ワールド・進行はホスト配信を補間
    if (this.onlineMode === 'guest') {
      this._updateOnlineGuest(dt, playerInput, world, countdownDt);
      return;
    }

    if (this.state === 'OPENING') {
      this.openingTimer += countdownDt;
      for (const r of this.racers) this.updateRacerVisuals(r, dt);
      if (this.openingTimer >= this.openingDuration) {
        this.skipOpening(world);
      }
      return;
    }

    if (this.state === 'ATTRACT') {
      this.raceTime += dt;
      this.updateRacers(dt, { attractAI: true });
      this.updateItemsAndProjectiles(dt);
      this.checkItemBoxCollisions(world);
      this.updateRanks();
      return;
    }

    if (this.state === 'COUNTDOWN') {
      this.updateCountdown(countdownDt, playerInput, world);
      for (const r of this.racers) this.updateRacerVisuals(r, dt);
      return;
    }

    if (this.state === 'RACING') {
      this.raceTime += dt;
      this.updateRacers(dt, playerInput);
      this.updateItemsAndProjectiles(dt);
      this.checkItemBoxCollisions(world);
      this.updateRanks();
      if (
        this.onlineMode === 'host' &&
        this.firstHumanFinishAt !== null &&
        this.raceTime - this.firstHumanFinishAt >= 15.0
      ) {
        this._finalizeOnlineRace();
      }
    } else if (this.state === 'FINISHED') {
      this.raceTime += dt;
      this.updateRacers(dt, { thr: 0, brk: 0, str: 0, hb: 0, finishedCruise: true });
      this.updateItemsAndProjectiles(dt);
    }
  }

  _updateOnlineGuest(dt, playerInput, world, countdownDt) {
    if (this.state === 'COUNTDOWN') {
      if (this.player) {
        this.player.inputThr = (playerInput && playerInput.thr > 0) ? 1 : 0;
      }
      this.countdownTimer = Math.max(0, this.countdownTimer - countdownDt);
      this.syncGateLights(world, this.countdownTimer);
      for (const r of this.racers) this.updateRacerVisuals(r, dt);
      return;
    }

    if (this.state === 'RACING' || this.state === 'FINISHED') {
      this.raceTime += dt;
      if (this.state === 'RACING') {
        for (const r of this.racers) {
          if (!r.finished) r.currentLapTime += dt;
        }
      }
      const p = this.player;
      if (p) {
        if (this.state === 'FINISHED' || p.finished || p.yamakasaTimer > 0) {
          if (p.yamakasaTimer > 0) p.yamakasaTimer = Math.max(0, p.yamakasaTimer - dt);
          this._interpolateRemoteRacer(p, dt);
          this.updateRacerVisuals(p, dt);
        } else {
          this.updatePlayerRacer(p, dt, playerInput || {});
          this.updateRacerPhysics(p, dt);
          this.updateRacerVisuals(p, dt);
        }
        // 逆走・コース外判定のみ即時ローカル表示
        const proj = G.getCoursePathProjection(p.x, p.z, this.course, p.h);
        p.courseDist = proj.dist;
        p.isOffCourse = proj.dist > (G.COURSE_WIDTH / 2 + 0.35);
        const pfx = Math.sin(p.h), pfz = Math.cos(p.h);
        const align = pfx * proj.tx + pfz * proj.tz;
        this.isWrongWay = !(!p.isOffCourse && align > -0.2) && (align < -0.4 && p.speed > 2.0);
      }

      for (const r of this.racers) {
        if (r === p) continue;
        this._interpolateRemoteRacer(r, dt);
        this.updateRacerVisuals(r, dt);
      }
      this._stepRemoteEntities(dt);
    }
  }

  _interpolateRemoteRacer(r, dt) {
    const tgt = r.netTarget;
    if (!tgt) return;
    const age = Math.min(0.14, Math.max(0, (performance.now() - tgt.receivedAt) / 1000));
    const tx = tgt.x + tgt.vx * age;
    const tz = tgt.z + tgt.vz * age;
    const ty = groundH(tx, tz);
    const kPos = 1 - Math.exp(-dt * 14);
    const dist = Math.hypot(tx - r.x, tz - r.z);
    if (dist > 28) {
      r.x = tx; r.z = tz; r.y = ty; r.h = tgt.h;
    } else {
      r.x = lerp(r.x, tx, kPos);
      r.z = lerp(r.z, tz, kPos);
      r.y = lerp(r.y, ty, kPos);
      r.h += angDiff(r.h, tgt.h) * kPos;
    }
    r.vx = tgt.vx;
    r.vz = tgt.vz;
    r.speed = lerp(r.speed, tgt.speed, kPos);
    r.steer = lerp(r.steer, tgt.steer, kPos);
    r.pitch = lerp(r.pitch, tgt.pitch, kPos);
    r.roll = lerp(r.roll, tgt.roll, kPos);
    r.spin += r.speed * dt / 0.34;
    if (r.spinTimer > 0) r.h += 14.0 * dt;
  }

  _stepRemoteEntities(dt) {
    for (const ent of this.remoteEntities.proj.values()) {
      if (ent.kind === 'egg') {
        ent.mesh.rotation.x += dt * 8;
        ent.mesh.rotation.y += dt * 6;
      } else {
        ent.mesh.rotation.y += dt * 14;
      }
      if (ent.target) {
        const k = 1 - Math.exp(-dt * 16);
        ent.mesh.position.x = lerp(ent.mesh.position.x, ent.target.x, k);
        ent.mesh.position.y = lerp(ent.mesh.position.y, ent.target.y, k);
        ent.mesh.position.z = lerp(ent.mesh.position.z, ent.target.z, k);
      }
    }
    for (const ent of this.remoteEntities.chk.values()) {
      ent.walkTimer = (ent.walkTimer || 0) + dt;
      if (ent.target) {
        const k = 1 - Math.exp(-dt * 14);
        ent.mesh.position.x = lerp(ent.mesh.position.x, ent.target.x, k);
        ent.mesh.position.y = lerp(ent.mesh.position.y, ent.target.y, k);
        ent.mesh.position.z = lerp(ent.mesh.position.z, ent.target.z, k);
        ent.mesh.rotation.y += angDiff(ent.mesh.rotation.y, ent.target.h) * k;
      }
      if (ent.mesh.wingL) ent.mesh.wingL.rotation.z = Math.sin(ent.walkTimer * 12) * 0.4;
      if (ent.mesh.wingR) ent.mesh.wingR.rotation.z = -Math.sin(ent.walkTimer * 12) * 0.4;
    }
    for (const ent of this.remoteEntities.trp.values()) {
      if (ent.kind === 'charcoal_zone' && ent.mesh && ent.mesh.flame) {
        ent.mesh.flame.scale.y = 0.8 + 0.3 * Math.sin(this.raceTime * 12);
      }
    }
  }

  updateCountdown(dt, playerInput, world) {
    const prevSec = Math.ceil(this.countdownTimer);
    this.countdownTimer -= dt;
    const curSec = Math.ceil(this.countdownTimer);

    if (prevSec !== curSec && curSec >= 1 && curSec <= 3) {
      if (this.sound && this.sound.beep) this.sound.beep(880, 0.14);
    }

    if (this.countdownTimer <= 0) {
      this.state = 'RACING';
      if (this.sound && this.sound.beepGo) this.sound.beepGo();
      const rocketStart = Boolean(playerInput && playerInput.thr > 0);
      if (rocketStart) {
        this.player.boostTimer = 1.6;
        if (this.sound && this.sound.boost) this.sound.boost();
      }
      for (const r of this.racers) {
        if (r.isAI) {
          // Botも全車公平にスタートダッシュ（1.40〜1.80秒、基準1.6秒の自然なばらつき）
          r.boostTimer = +(1.4 + Math.random() * 0.4).toFixed(2);
        }
      }
      if (this.onlineMode === 'host') {
        for (const r of this.racers) {
          if (!r.isAI && r !== this.player && r.inputThr > 0) {
            r.boostTimer = 1.6;
            this._notifyEffectApply(r, { boostTimer: 1.6, rocketStart: true });
          }
        }
        this._notifyOnlineEvent('race_start', { rocketStart: false });
      }
      this.emitEvent('race_start', { rocketStart });
    }
    this.syncGateLights(world, this.countdownTimer);
  }

  updateRacers(dt, playerInput) {
    for (const r of this.racers) {
      if (r.isAI) {
        this.updateAIRacer(r, dt);
        this.updateRacerPhysics(r, dt);
      } else if (playerInput && (playerInput.finishedCruise || playerInput.attractAI)) {
        this.updateAIRacer(r, dt);
        this.updateRacerPhysics(r, dt);
      } else if (this.onlineMode && r.finished) {
        this.updateAIRacer(r, dt);
        this.updateRacerPhysics(r, dt);
      } else if (r === this.player) {
        this.updatePlayerRacer(r, dt, playerInput || {});
        this.updateRacerPhysics(r, dt);
      } else if (this.onlineMode === 'host') {
        this.updateRemoteHumanRacer(r, dt);
      } else {
        this.updatePlayerRacer(r, dt, playerInput || {});
        this.updateRacerPhysics(r, dt);
      }
      this.updateRacerVisuals(r, dt);
      this.updateProgressAndCheckpoints(r, dt);
    }

    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        this.resolveRacerCollision(this.racers[i], this.racers[j]);
      }
    }
  }

  updateRemoteHumanRacer(r, dt) {
    if (r.hitLockTimer > 0) r.hitLockTimer = Math.max(0, r.hitLockTimer - dt);
    if (r.yamakasaTimer > 0) {
      this.updateRacerPhysics(r, dt);
      return;
    }
    if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);
    if (r.invincibleTimer > 0) r.invincibleTimer = Math.max(0, r.invincibleTimer - dt);
    if (r.giantTimer > 0) r.giantTimer = Math.max(0, r.giantTimer - dt);
    if (r.porkTimer > 0) r.porkTimer = Math.max(0, r.porkTimer - dt);
    if (r.charcoalSlowTimer > 0) r.charcoalSlowTimer = Math.max(0, r.charcoalSlowTimer - dt);
    if (r.squashTimer > 0) r.squashTimer = Math.max(0, r.squashTimer - dt);
    if (r.spinTimer > 0) {
      r.spinTimer = Math.max(0, r.spinTimer - dt);
      r.h += 14.0 * dt;
      r.vx *= Math.max(0, 1 - 3.0 * dt);
      r.vz *= Math.max(0, 1 - 3.0 * dt);
    }
    r.x += r.vx * dt;
    r.z += r.vz * dt;
    r.y = groundH(r.x, r.z);
    r.spin += r.speed * dt / 0.34;
    r.shake = Math.max(0, (r.shake || 0) - dt * 1.8);
  }

  updatePlayerRacer(r, dt, input) {
    const brk = input.brk ? 1 : 0;

    // アイテム使用（キーボード Shift/L または画面アイテムスロットタップ）
    if (input.useItem && !r.itemUsed) {
      r.itemUsed = true;
      if (this.onlineMode === 'guest') {
        if (r.item && !r.itemRolling && typeof this.onlineCallbacks.onGuestRequestUseItem === 'function') {
          this.onlineCallbacks.onGuestRequestUseItem(brk > 0);
        }
      } else {
        this.useItem(r, brk > 0);
      }
    }
    if (!input.useItem) {
      r.itemUsed = false;
    }

    if (r.spinTimer > 0) {
      r.spinTimer -= dt;
      r.steer = 0;
      r.inputThr = 0;
      r.inputBrk = 0;
      r.inputStr = 0;
      r.inputHb = 0;
      return;
    }

    const thr = input.thr ? 1 : 0;
    const str = clamp(Number(input.str) || 0, -1, 1);
    const hb = input.hb ? 1 : 0;

    const driftSpeed = Math.max(Math.abs(r.speed), Math.hypot(r.vx, r.vz));
    const minDriftSpd = r.drift ? 5.5 : 8.0;
    if (hb && driftSpeed > minDriftSpd && Math.abs(str) > 0.15) {
      if (!r.drift) {
        r.drift = 1;
        r.driftDir = Math.sign(str);
        r.driftTime = 0;
      }
      r.driftTime += dt;
      if (r.driftTime > 1.65) r.miniTurboLevel = 2;
      else if (r.driftTime > 0.75) r.miniTurboLevel = 1;
    } else {
      if (r.drift && r.miniTurboLevel > 0) {
        const dur = r.miniTurboLevel === 2 ? 1.8 : 1.0;
        r.boostTimer = Math.max(r.boostTimer, dur);
        if (this.sound && this.sound.boost) this.sound.boost();
        this.emitEvent('mini_turbo', { racerId: r.id, racerName: r.name, level: r.miniTurboLevel });
      }
      r.drift = 0;
      r.driftTime = 0;
      r.miniTurboLevel = 0;
    }

    r.inputThr = thr;
    r.inputBrk = brk;
    r.inputStr = str;
    r.inputHb = hb;
  }

  updateAIRacer(r, dt) {
    if (r.spinTimer > 0) {
      r.spinTimer -= dt;
      r.inputThr = 0;
      r.inputBrk = 0;
      r.inputStr = 0;
      r.inputHb = 0;
      return;
    }

    if (r.aiUnstuckTimer > 0) {
      r.aiUnstuckTimer -= dt;
      r.inputThr = 0;
      r.inputBrk = 1;
      r.inputStr = r.aiUnstuckDir || 1.0;
      r.inputHb = 0;
      return;
    }

    if (Math.abs(r.speed) < 2.0 && r.inputThr > 0) {
      r.aiStuckTimer = (r.aiStuckTimer || 0) + dt;
      if (r.aiStuckTimer > 1.0) {
        r.aiUnstuckTimer = 0.85;
        r.aiStuckTimer = 0;
        const proj = G.getCoursePathProjection(r.x, r.z, this.course, r.h);
        const centerAngle = Math.atan2(proj.projX - r.x, proj.projZ - r.z);
        r.aiUnstuckDir = angDiff(r.h, centerAngle) >= 0 ? -1.0 : 1.0;
        return;
      }
    } else {
      r.aiStuckTimer = Math.max(0, (r.aiStuckTimer || 0) - dt * 2.0);
    }

    const curSpeed = Math.max(0, r.speed);
    const lookNear = 18.0 + curSpeed * 0.55;
    const lookMid = lookNear + 18.0;
    const lookFar = lookMid + 22.0;
    const sNear = (r.s + lookNear) % this.circuitLength;
    const sMid = (r.s + lookMid) % this.circuitLength;
    const sFar = (r.s + lookFar) % this.circuitLength;

    let ptNear = this.circuitSamples[0], bdNear = 1e9;
    let ptMid = this.circuitSamples[0], bdMid = 1e9;
    let ptFar = this.circuitSamples[0], bdFar = 1e9;
    for (const s of this.circuitSamples) {
      const dn = Math.abs(s.s - sNear); if (dn < bdNear) { bdNear = dn; ptNear = s; }
      const dm = Math.abs(s.s - sMid); if (dm < bdMid) { bdMid = dm; ptMid = s; }
      const df = Math.abs(s.s - sFar); if (df < bdFar) { bdFar = df; ptFar = s; }
    }

    const nearAngle = Math.atan2(ptNear.tx, ptNear.tz);
    const midAngle = Math.atan2(ptMid.tx, ptMid.tz);
    const farAngle = Math.atan2(ptFar.tx, ptFar.tz);
    const nearToMid = angDiff(nearAngle, midAngle);
    const midToFar = angDiff(midAngle, farAngle);
    const totalCurvature = Math.abs(nearToMid) + Math.abs(midToFar);

    const turnDir = Math.sign(nearToMid + midToFar);
    const cornerAggro = r.cornerSkill || 1.0;
    let dynamicLane = r.isOffCourse ? 0 : (r.laneOffset || 0) * 0.35;
    if (!r.isOffCourse && Math.abs(turnDir) > 0.05 && totalCurvature > 0.16) {
      dynamicLane = turnDir * (2.8 * clamp(cornerAggro, 0.8, 1.2));
    }

    const tx = ptNear.x + ptNear.nx * dynamicLane;
    const tz = ptNear.z + ptNear.nz * dynamicLane;
    let targetAngle = Math.atan2(tx - r.x, tz - r.z);

    if (r.isOffCourse) {
      const trackAngle = Math.atan2(ptNear.tx, ptNear.tz);
      const retDiff = angDiff(trackAngle, targetAngle);
      targetAngle = trackAngle + clamp(retDiff, -0.32, 0.32);
    }

    let strDiff = angDiff(r.h, targetAngle);

    // ライバル追い抜き回避 & ニワトリ・トラップ回避
    let dodgeBias = 0;
    let inSlipstream = false;
    const avoidDist = 34.0;
    const fx = Math.sin(r.h), fz = Math.cos(r.h);
    const rx = -Math.cos(r.h), rz = Math.sin(r.h);
    for (const rival of this.racers) {
      if (rival === r) continue;
      const dx = rival.x - r.x, dz = rival.z - r.z;
      const fwd = dx * fx + dz * fz;
      const lat = dx * rx + dz * rz;
      if (fwd > 2.0 && fwd < 20.0 && Math.abs(lat) < 3.0) {
        inSlipstream = true;
        dodgeBias += (lat >= 0 ? -1.1 : 1.1) * (1.0 - fwd / 22.0) * (r.aiAggression || 1.0);
      }
    }
    for (const ch of this.activeChickens) {
      const dx = ch.x - r.x, dz = ch.z - r.z;
      const fwd = dx * fx + dz * fz;
      if (fwd > 2.0 && fwd < avoidDist) {
        const lat = dx * rx + dz * rz;
        if (Math.abs(lat) < 3.4) dodgeBias += (lat >= 0 ? -1.0 : 1.0) * (1.0 - fwd / avoidDist);
      }
    }
    for (const tr of this.activeTraps) {
      const dx = tr.x - r.x, dz = tr.z - r.z;
      const fwd = dx * fx + dz * fz;
      if (fwd > 2.0 && fwd < avoidDist * 0.8) {
        const lat = dx * rx + dz * rz;
        if (Math.abs(lat) < 3.0) dodgeBias += (lat >= 0 ? -1.0 : 1.0) * (1.0 - fwd / (avoidDist * 0.8));
      }
    }

    strDiff += clamp(dodgeBias * 0.85 * (r.avoidSkill || 1.0), -1.1, 1.1);
    r.inputStr = -clamp(strDiff * (2.6 * (r.cornerSkill || 1.0)), -1, 1);
    r.inputHb = 0;

    // 速度と軽いラバーバンド
    const lead = r.totalProgress - this.player.totalProgress;
    const isLateRace = (r.lap >= Math.max(1, this.totalLaps - 1) || (this.raceTime > 60 && r.rank > 1));
    let targetSpeed = 25.8 * (r.speedMult || 1.0) * (r.aiAggression || 1.0);
    const hasImmunity = (r.porkTimer > 0 || r.boostTimer > 0 || r.giantTimer > 0 || r.invincibleTimer > 0 || r.yamakasaTimer > 0);
    if (r.isOffCourse && !hasImmunity) targetSpeed *= G.OFFCOURSE_SPEED_RATIO;
    if (inSlipstream) targetSpeed *= 1.05;
    if (r.boostTimer > 0 || r.porkTimer > 0) {
      targetSpeed = Math.max(targetSpeed, r.porkTimer > 0 ? 41.0 : 39.0);
    }
    if (r.aiSquidBlindTimer > 0) {
      r.aiSquidBlindTimer -= dt;
      targetSpeed *= 0.82;
      r.inputStr = clamp(r.inputStr + Math.sin(this.raceTime * 8 + Number(r.num || 1)) * 0.25, -1, 1);
    }

    if (lead > 55) targetSpeed *= 0.88;
    else if (lead < -45) targetSpeed *= 1.14;

    let maxCornerSpeed = 32.0;
    const absSteer = Math.abs(strDiff);
    if (totalCurvature > 0.32 || absSteer > 0.38) {
      maxCornerSpeed = 20.5 * clamp(r.cornerSkill || 1.0, 0.85, 1.2);
    }
    if (totalCurvature > 0.58 || absSteer > 0.72) {
      maxCornerSpeed = 15.0 * clamp(r.cornerSkill || 1.0, 0.85, 1.2);
    }
    targetSpeed = Math.min(targetSpeed, maxCornerSpeed);

    if (r.speed < targetSpeed) {
      r.inputThr = 1;
      r.inputBrk = 0;
    } else {
      r.inputThr = 0.15;
      r.inputBrk = r.speed > targetSpeed + 2.0 ? clamp((r.speed - targetSpeed) / 4.0, 0.35, 0.85) : 0;
    }

    // AI アイテム使用戦略（全12アイテム対応・糸島カート正本より移植）
    if (r.item && !r.itemRolling) {
      r.aiItemDecisionTimer -= dt;
      if (r.aiItemDecisionTimer <= 0) {
        r.aiItemDecisionTimer = 1.0 + Math.random() * 1.6;
        let shouldShoot = false;
        let isBackwards = false;
        let minAheadDist = 999;
        let minBehindDist = 999;
        for (const o of this.racers) {
          if (o === r) continue;
          const d = o.totalProgress - r.totalProgress;
          if (d > 0 && d < minAheadDist) minAheadDist = d;
          if (d < 0 && -d < minBehindDist) minBehindDist = -d;
        }

        if (r.item === 'salt') {
          shouldShoot = (totalCurvature < 0.25 || lead < -15 || isLateRace);
        } else if (r.item === 'oyster') {
          if (minBehindDist < 16.0) { shouldShoot = true; isBackwards = true; }
          else if (minAheadDist < 35.0) { shouldShoot = true; isBackwards = false; }
          else if (totalCurvature > 0.3) { shouldShoot = true; isBackwards = true; }
          else shouldShoot = (Math.random() < 0.25);
        } else if (r.item === 'egg') {
          shouldShoot = (minAheadDist < 40.0 || Math.random() < 0.45);
        } else if (r.item === 'milk') {
          shouldShoot = (minAheadDist < 25.0 || minBehindDist < 15.0 || r.rank >= 3);
        } else if (r.item === 'yamakasa') {
          shouldShoot = (r.rank >= 2 || lead < -10);
        } else if (r.item === 'bream') {
          shouldShoot = true;
        } else if (r.item === 'amaou') {
          shouldShoot = (minBehindDist < 20.0 || totalCurvature > 0.3 || Math.random() < 0.35);
          isBackwards = true;
        } else if (r.item === 'squid') {
          shouldShoot = (r.rank >= 2 || lead < 0 || Math.random() < 0.5);
        } else if (r.item === 'pork') {
          shouldShoot = (minAheadDist < 32.0 || totalCurvature < 0.3 || isLateRace);
        } else if (r.item === 'charcoal') {
          if (minBehindDist < 18.0 || totalCurvature > 0.35) { shouldShoot = true; isBackwards = true; }
          else if (minAheadDist < 24.0) { shouldShoot = true; isBackwards = false; }
          else shouldShoot = (Math.random() < 0.3);
        } else if (r.item === 'meoto') {
          shouldShoot = (r.rank === 1 || minBehindDist < 22.0 || Math.random() < 0.4);
          isBackwards = true;
        } else if (r.item === 'vege') {
          if (r.spinTimer > 0 || r.charcoalSlowTimer > 0 || r.squashTimer > 0) shouldShoot = true;
          else shouldShoot = (totalCurvature < 0.25 || isLateRace);
        }

        if (shouldShoot) {
          this.useItem(r, isBackwards);
        }
      }
    }
  }

  updateRacerPhysics(r, dt) {
    if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);
    if (r.invincibleTimer > 0) r.invincibleTimer = Math.max(0, r.invincibleTimer - dt);
    if (r.giantTimer > 0) r.giantTimer = Math.max(0, r.giantTimer - dt);
    if (r.yamakasaTimer > 0) r.yamakasaTimer = Math.max(0, r.yamakasaTimer - dt);
    if (r.porkTimer > 0) r.porkTimer = Math.max(0, r.porkTimer - dt);
    if (r.charcoalSlowTimer > 0) r.charcoalSlowTimer = Math.max(0, r.charcoalSlowTimer - dt);
    if (r.squashTimer > 0) r.squashTimer = Math.max(0, r.squashTimer - dt);

    const proj = G.getCoursePathProjection(r.x, r.z, this.course, r.h);
    r.courseDist = proj.dist;
    const isOffCourse = proj.dist > (G.COURSE_WIDTH / 2 + 0.35);
    r.isOffCourse = isOffCourse;

    // 前原の山笠（キラー相当）：神輿に乗ってコースを自動高速突進！
    if (r.yamakasaTimer > 0) {
      r.invincibleTimer = Math.max(r.invincibleTimer, 0.5);
      const targetS = (r.s + 38.0) % this.circuitLength;
      let targetPt = this.circuitSamples[0], bd = 1e9;
      for (const s of this.circuitSamples) {
        const d = Math.abs(s.s - targetS);
        if (d < bd) { bd = d; targetPt = s; }
      }
      const targetAngle = Math.atan2(targetPt.x - r.x, targetPt.z - r.z);
      r.h += angDiff(r.h, targetAngle) * Math.min(1, dt * 9.0);
      r.speed = 46.0;
      r.steer = 0;
      r.vx = Math.sin(r.h) * r.speed;
      r.vz = Math.cos(r.h) * r.speed;
      r.x += r.vx * dt;
      r.z += r.vz * dt;
      r.y = groundH(r.x, r.z);
      r.spin += r.speed * dt / 0.34;
      return;
    }

    const isBoosting = r.boostTimer > 0;
    const isInvincible = r.invincibleTimer > 0;
    const isGiant = r.giantTimer > 0;
    const isPork = r.porkTimer > 0;
    const hasImmunity = (isPork || isBoosting || isGiant || isInvincible);
    const applyOff = isOffCourse && !hasImmunity;

    let maxV = 27.0;
    let accelScale = 1.0;
    if (isPork) { maxV = 41.0; accelScale = 2.3; }
    else if (isBoosting) { maxV = 39.0; accelScale = 2.0; }
    else if (isGiant) { maxV = 32.5; accelScale = 1.5; }
    else if (isInvincible) { maxV = 34.0; accelScale = 1.5; }
    else if (r.charcoalSlowTimer > 0) { maxV = 13.5; accelScale = 0.6; }
    else if (r.squashTimer > 0) { maxV = 16.0; accelScale = 0.65; }
    else if (applyOff) {
      maxV = 27.0 * G.OFFCOURSE_SPEED_RATIO;
      accelScale = G.OFFCOURSE_SPEED_RATIO;
    }

    const fx = Math.sin(r.h), fz = Math.cos(r.h);
    const rx = -Math.cos(r.h), rz = Math.sin(r.h);
    let vf = r.vx * fx + r.vz * fz;
    let vl = r.vx * rx + r.vz * rz;

    const thr = r.inputThr || 0;
    const brk = r.inputBrk || 0;
    const str = r.inputStr || 0;
    const hb = r.inputHb || 0;

    if ((isBoosting || isPork) && vf < maxV) {
      vf += 22.0 * dt;
    } else if (thr) {
      if (vf < -0.5) vf += 22 * dt;
      else if (vf < maxV) vf += (11.5 * (1 - Math.max(0, vf) / maxV) * dt + 1.2 * dt) * accelScale * thr;
    }
    if (brk) {
      if (vf > 0.4) vf = Math.max(0, vf - 24 * brk * dt);
      else if (vf > -7) vf -= 6 * brk * dt;
    }

    const rough = applyOff ? 1 : 0;
    vf -= vf * (0.05 + rough * 0.55) * dt + vf * Math.abs(vf) * 0.0013 * dt;
    if (!thr && !brk && !isBoosting && Math.abs(vf) < 0.4) vf *= Math.max(0, 1 - 6 * dt);
    if (vf > maxV) vf -= (vf - maxV) * 1.4 * dt;

    const sl = (groundH(r.x + fx * 1.6, r.z + fz * 1.6) - groundH(r.x - fx * 1.6, r.z - fz * 1.6)) / 3.2;
    vf -= clamp(sl, -1, 1) * 9.8 * 0.7 * dt;

    if (hb) vf *= Math.exp(-0.22 * dt);
    const grip = hb ? 2.2 : (6.5 + (rough ? -1.5 : 0));
    vl *= Math.exp(-grip * dt);

    r.steer += (str - r.steer) * Math.min(1, dt * (str ? 6.5 : 9.0));
    const delta = r.steer * 0.5 / (1 + vf * vf * 0.012);
    let yaw = -vf * Math.tan(delta) / 1.9;
    if (hb && Math.abs(vf) > 4) yaw *= 1.28;
    r.h += yaw * dt;

    if (r.spinTimer > 0) {
      r.h += 14.0 * dt;
      vf *= Math.max(0, 1 - 3.0 * dt);
    }

    const fx2 = Math.sin(r.h), fz2 = Math.cos(r.h);
    const rx2 = -Math.cos(r.h), rz2 = Math.sin(r.h);
    let vx = fx * vf + rx * vl;
    let vz = fz * vf + rz * vl;
    r.driftMag = Math.abs(vx * rx2 + vz * rz2);

    let nx = r.x + vx * dt;
    let nz = r.z + vz * dt;
    const g = groundH(nx, nz);
    if (g < -1.5 || nx < X0 + 40 || nx > X0 + SIZE - 40 || nz < Z0 + 40 || nz > Z0 + SIZE - 40) {
      vx *= -0.2; vz *= -0.2; nx = r.x; nz = r.z;
      r.shake = Math.max(r.shake || 0, 0.3);
    } else if (g < -0.35) {
      vx *= 1 - 2.2 * dt; vz *= 1 - 2.2 * dt;
    }

    for (let it = 0; it < 3; it++) {
      const hs = collide(nx, nz, 1.3);
      if (!hs.length) break;
      for (const h of hs) {
        nx += h.nx * h.pen;
        nz += h.nz * h.pen;
        const vn = vx * h.nx + vz * h.nz;
        if (vn < 0) {
          vx -= 1.15 * vn * h.nx;
          vz -= 1.15 * vn * h.nz;
          const f = Math.max(0.55, 1 - -vn * 0.035);
          vx *= f; vz *= f;
          if (!r.isAI && -vn > 6 && this.raceTime - this.lastCrashEmitAt > 6.0) {
            this.lastCrashEmitAt = this.raceTime;
            r.shake = Math.max(r.shake || 0, Math.min(0.9, -vn * 0.05));
            if (this.sound && this.sound.thump) this.sound.thump(-vn);
            this.emitEvent('crash', { targetId: r.id, targetName: r.name, targetIsPlayer: true });
          }
        }
      }
    }

    r.x = nx; r.z = nz; r.vx = vx; r.vz = vz;
    r.speed = vx * fx2 + vz * fz2;

    const a = groundH(r.x + fx2 * 1.2, r.z + fz2 * 1.2);
    const b = groundH(r.x - fx2 * 0.9 + rx2 * 0.88, r.z - fz2 * 0.9 + rz2 * 0.88);
    const c = groundH(r.x - fx2 * 0.9 - rx2 * 0.88, r.z - fz2 * 0.9 - rz2 * 0.88);
    const gy = (a + (b + c) / 2) / 2;
    r.vy -= 20 * dt;
    const ny = r.y + r.vy * dt;
    if (ny <= gy) {
      const vv = (gy - r.y) / dt;
      if (r.vy < -6 && !r.isAI) r.shake = Math.max(r.shake || 0, 0.25);
      r.vy = clamp(vv, -3, 9);
      r.y = gy;
      r.grounded = true;
    } else {
      r.y = ny;
      r.grounded = false;
    }

    const tp = Math.atan2(a - (b + c) / 2, 2.1);
    const tr = Math.atan2(c - b, 1.76);
    r.pitch += (tp - r.pitch) * Math.min(1, dt * 10);
    r.roll += ((tr * 0.6 + r.steer * vf * 0.004) - r.roll) * Math.min(1, dt * 8);
    r.spin += r.speed * dt / 0.34;
    r.shake = Math.max(0, (r.shake || 0) - dt * 1.8);
  }

  updateRacerVisuals(r, dt) {
    r.carGroup.position.set(r.x, r.y, r.z);
    r.carGroup.rotation.y = r.h;
    r.rig.rotation.set(-r.pitch, 0, r.roll, 'ZXY');
    r.wF.steer.rotation.y = -r.steer * 0.5;
    r.wF.spin.rotation.x = r.wL.spin.rotation.x = r.wR.spin.rotation.x = r.spin;
    r.drv.rotation.z = -r.steer * 0.12;

    let targetScaleY = 1.0, targetScaleXZ = 1.0;
    if (r.giantTimer > 0) {
      targetScaleY = targetScaleXZ = 1.85;
    } else if (r.squashTimer > 0) {
      targetScaleXZ = 1.35;
      targetScaleY = 0.35;
    }
    r.curScaleY = lerp(r.curScaleY || 1.0, targetScaleY, Math.min(1, dt * 7.0));
    r.curScaleXZ = lerp(r.curScaleXZ || 1.0, targetScaleXZ, Math.min(1, dt * 7.0));
    r.rig.scale.set(r.curScaleXZ, r.curScaleY, r.curScaleXZ);

    if (r.yamakasaMesh) {
      r.yamakasaMesh.visible = (r.yamakasaTimer > 0);
      if (r.yamakasaMesh.visible) r.yamakasaMesh.rotation.y += dt * 3.5;
    }

    if (r.auraMesh) {
      if (r.invincibleTimer > 0 || r.yamakasaTimer > 0) {
        r.auraMesh.visible = true;
        r.auraMesh.material.opacity = 0.6 + 0.3 * Math.sin(this.raceTime * 20);
        r.auraMesh.rotation.y += dt * 6;
      } else {
        r.auraMesh.visible = false;
      }
    }

    if (r.boostFlames) {
      if (r.boostTimer > 0 || r.miniTurboLevel > 0 || r.yamakasaTimer > 0 || r.porkTimer > 0) {
        r.boostFlames.flameMat.opacity = 0.85;
        r.boostFlames.flameMat.color.setHex(
          r.miniTurboLevel === 2 ? 0xff4f8b : (r.yamakasaTimer > 0 || r.porkTimer > 0 ? 0xff7a45 : 0x40a9ff)
        );
      } else {
        r.boostFlames.flameMat.opacity = 0;
      }
    }
  }

  updateProgressAndCheckpoints(r, dt) {
    if (r.finished) return;

    if (this.state === 'RACING') {
      r.currentLapTime += dt;
    }

    const proj = G.getCoursePathProjection(r.x, r.z, this.course, r.h);
    r.courseDist = proj.dist;
    r.isOffCourse = proj.dist > (G.COURSE_WIDTH / 2 + 0.35);
    r.s = proj.s;

    // スタートグリッド後方（ラップ0の開始直前）の負の進行度を正しく扱う
    const effectiveS =
      r.lap === 0 && r.passedCpCount < 2 && r.s > this.circuitLength * 0.5
        ? r.s - this.circuitLength
        : r.s;
    r.totalProgress = r.lap * this.circuitLength + effectiveS;

    const cp = this.checkpoints[r.nextCp];
    const dx = r.x - cp.x, dz = r.z - cp.z;
    const dist = Math.hypot(dx, dz);
    const dot = dx * cp.tx + dz * cp.tz;

    if (dist < 60.0 && dot > -12.0) {
      r.passedCpCount++;

      if (r.nextCp === 0) {
        if (r.passedCpCount >= this.checkpoints.length * 0.55) {
          if (r.lap < this.totalLaps) {
            r.lapTimes.push(r.currentLapTime);
            r.lap++;
            r.currentLapTime = 0;
            r.passedCpCount = 0;

            if (!r.isAI) {
              const completedLapTime = r.lapTimes[r.lap - 1] || 0;
              if (r === this.player) {
                const isBestLap =
                  r.lap >= 2 && completedLapTime > 0 && completedLapTime < this.playerBestLapTime;
                if (completedLapTime > 0 && completedLapTime < this.playerBestLapTime) {
                  this.playerBestLapTime = completedLapTime;
                }
                if (this.sound && this.sound.lap) this.sound.lap(r.lap === this.totalLaps - 1);
                if (r.lap < this.totalLaps) {
                  this.emitEvent('lap_complete', {
                    racerId: r.id,
                    racerName: r.name,
                    isPlayer: true,
                    lap: r.lap,
                    totalLaps: this.totalLaps,
                    isFinalLap: r.lap === this.totalLaps - 1,
                    lapTime: Math.round(completedLapTime * 100) / 100,
                    isBestLap,
                  });
                }
              } else if (this.onlineMode === 'host' && r.lap < this.totalLaps) {
                this._notifyOnlineEvent('lap_complete', {
                  slot: this.racers.indexOf(r),
                  racerId: r.id,
                  racerName: r.name,
                  lap: r.lap,
                  totalLaps: this.totalLaps,
                  isFinalLap: r.lap === this.totalLaps - 1,
                  lapTime: Math.round(completedLapTime * 100) / 100,
                });
              }
            }

            if (r.lap >= this.totalLaps) {
              if (this.state === 'ATTRACT') {
                r.lap = 0;
              } else {
                r.finished = true;
                r.finishTime = this.raceTime;
                r.totalProgress = this.totalLaps * this.circuitLength + Math.max(0, 1000 - r.finishTime);
                if (!r.isAI) {
                  this.updateRanks();
                  if (r === this.player) {
                    this._sfx('cheer');
                    this.emitEvent('race_finish', {
                      racerId: r.id,
                      racerName: r.name,
                      isPlayer: true,
                      rank: r.rank,
                      finishTime: r.finishTime,
                    });
                  }
                  if (this.onlineMode === 'host') {
                    if (this.firstHumanFinishAt === null) {
                      this.firstHumanFinishAt = this.raceTime;
                    }
                    this._notifyOnlineEvent('race_finish', {
                      slot: this.racers.indexOf(r),
                      racerId: r.id,
                      racerName: r.name,
                      rank: r.rank,
                      finishTime: r.finishTime,
                    });
                    this._checkOnlineRaceCompletion();
                  } else {
                    this.state = 'FINISHED';
                  }
                }
              }
            }
          }
        }
      }

      r.nextCp = (r.nextCp + 1) % this.checkpoints.length;
    }

    if (r === this.player) {
      const pfx = Math.sin(r.h), pfz = Math.cos(r.h);
      const align = pfx * proj.tx + pfz * proj.tz;
      if (!r.isOffCourse && align > -0.2) {
        this.isWrongWay = false;
      } else {
        this.isWrongWay = align < -0.4 && r.speed > 2.0;
      }
    }
  }

  resolveRacerCollision(r1, r2) {
    const dx = r2.x - r1.x, dz = r2.z - r1.z;
    const d = Math.hypot(dx, dz);
    const minD = 2.4;
    if (d < minD && d > 1e-4) {
      const pen = (minD - d) * 0.5;
      const nx = dx / d, nz = dz / d;

      const emitCollisionHit = (atk, tgt, src) => {
        const detail = {
          attackerId: atk.id,
          attackerName: atk.name,
          attackerIsPlayer: !atk.isAI,
          targetId: tgt.id,
          targetName: tgt.name,
          targetIsPlayer: !tgt.isAI,
          source: src,
        };
        this.recordItemHistory({ kind: 'hit', item: src, ...detail });
        this.emitEvent('item_hit', detail);
      };

      if (r1.giantTimer > 0 && r2.giantTimer <= 0) {
        r2.spinTimer = 1.6; r2.squashTimer = 2.4;
        r2.vx += nx * 18; r2.vz += nz * 18;
        r2.hitLockTimer = 0.25;
        this._sfx('hit');
        this._notifyEffectApply(r2, { spinTimer: 1.6, squashTimer: 2.4, vx: r2.vx, vz: r2.vz, source: 'milk', attackerId: r1.id, attackerName: r1.name });
        emitCollisionHit(r1, r2, 'milk');
        return;
      }
      if (r2.giantTimer > 0 && r1.giantTimer <= 0) {
        r1.spinTimer = 1.6; r1.squashTimer = 2.4;
        r1.vx -= nx * 18; r1.vz -= nz * 18;
        r1.hitLockTimer = 0.25;
        this._sfx('hit');
        this._notifyEffectApply(r1, { spinTimer: 1.6, squashTimer: 2.4, vx: r1.vx, vz: r1.vz, source: 'milk', attackerId: r2.id, attackerName: r2.name });
        emitCollisionHit(r2, r1, 'milk');
        return;
      }

      if (r1.yamakasaTimer > 0 && r2.yamakasaTimer <= 0) {
        r2.spinTimer = 1.8;
        r2.vx += nx * 26; r2.vz += nz * 26;
        r2.hitLockTimer = 0.25;
        this._sfx('hit');
        this._notifyEffectApply(r2, { spinTimer: 1.8, vx: r2.vx, vz: r2.vz, source: 'yamakasa', attackerId: r1.id, attackerName: r1.name });
        emitCollisionHit(r1, r2, 'yamakasa');
        return;
      }
      if (r2.yamakasaTimer > 0 && r1.yamakasaTimer <= 0) {
        r1.spinTimer = 1.8;
        r1.vx -= nx * 26; r1.vz -= nz * 26;
        r1.hitLockTimer = 0.25;
        this._sfx('hit');
        this._notifyEffectApply(r1, { spinTimer: 1.8, vx: r1.vx, vz: r1.vz, source: 'yamakasa', attackerId: r2.id, attackerName: r2.name });
        emitCollisionHit(r2, r1, 'yamakasa');
        return;
      }

      if (r1.porkTimer > 0 && r2.porkTimer <= 0) {
        r2.spinTimer = 1.4;
        r2.vx += nx * 22; r2.vz += nz * 22;
        r2.hitLockTimer = 0.25;
        this._sfx('hit');
        this._notifyEffectApply(r2, { spinTimer: 1.4, vx: r2.vx, vz: r2.vz, source: 'pork', attackerId: r1.id, attackerName: r1.name });
        emitCollisionHit(r1, r2, 'pork');
        return;
      }
      if (r2.porkTimer > 0 && r1.porkTimer <= 0) {
        r1.spinTimer = 1.4;
        r1.vx -= nx * 22; r1.vz -= nz * 22;
        r1.hitLockTimer = 0.25;
        this._sfx('hit');
        this._notifyEffectApply(r1, { spinTimer: 1.4, vx: r1.vx, vz: r1.vz, source: 'pork', attackerId: r2.id, attackerName: r2.name });
        emitCollisionHit(r2, r1, 'pork');
        return;
      }

      if (r1.invincibleTimer > 0 && r2.invincibleTimer <= 0) {
        r2.spinTimer = 1.4;
        r2.vx += nx * 18; r2.vz += nz * 18;
        r2.hitLockTimer = 0.25;
        this._sfx('hit');
        this._notifyEffectApply(r2, { spinTimer: 1.4, vx: r2.vx, vz: r2.vz, source: 'bream', attackerId: r1.id, attackerName: r1.name });
        emitCollisionHit(r1, r2, 'bream');
        return;
      }
      if (r2.invincibleTimer > 0 && r1.invincibleTimer <= 0) {
        r1.spinTimer = 1.4;
        r1.vx -= nx * 18; r1.vz -= nz * 18;
        r1.hitLockTimer = 0.25;
        this._sfx('hit');
        this._notifyEffectApply(r1, { spinTimer: 1.4, vx: r1.vx, vz: r1.vz, source: 'bream', attackerId: r2.id, attackerName: r2.name });
        emitCollisionHit(r2, r1, 'bream');
        return;
      }

      r1.x -= nx * pen; r1.z -= nz * pen;
      r2.x += nx * pen; r2.z += nz * pen;

      const vrel = (r1.vx - r2.vx) * nx + (r1.vz - r2.vz) * nz;
      if (vrel > 0) {
        r1.vx -= vrel * 0.7 * nx; r1.vz -= vrel * 0.7 * nz;
        r2.vx += vrel * 0.7 * nx; r2.vz += vrel * 0.7 * nz;
      }
    }
  }

  checkItemBoxCollisions(world) {
    if (!world || !world.itemBoxes) return;
    for (const b of world.itemBoxes) {
      if (!b.active) continue;
      for (const r of this.racers) {
        const d = Math.hypot(r.x - b.x, r.z - b.z);
        if (d < 2.3 && (!r.item || r.itemRolling)) {
          b.active = false;
          b.respawnTimer = 4.5;
          this.startItemRoulette(r);
          if (r === this.player) this._sfx('itemBox');
          else if (!r.isAI && this.onlineMode === 'host') {
            this._notifyOnlineEvent('item_box', { slot: this.racers.indexOf(r) });
          }
          break;
        }
      }
    }
  }

  startItemRoulette(r) {
    r.itemRolling = true;
    r.itemRollTimer = 1.4;

    let pool = [];
    if (r.rank === 1) {
      pool = ['amaou', 'amaou', 'oyster', 'oyster', 'charcoal', 'charcoal', 'meoto', 'meoto', 'vege', 'salt'];
    } else if (r.rank === 2) {
      pool = ['salt', 'salt', 'amaou', 'oyster', 'pork', 'pork', 'charcoal', 'vege', 'squid'];
    } else if (r.rank <= 4) {
      pool = ['pork', 'pork', 'squid', 'squid', 'salt', 'egg', 'egg', 'milk', 'vege', 'bream'];
    } else {
      pool = ['yamakasa', 'yamakasa', 'bream', 'bream', 'milk', 'milk', 'pork', 'squid', 'vege'];
    }
    r.itemNext = pool[Math.floor(Math.random() * pool.length)];
  }

  updateItemRoulette(dt) {
    const itemList = ['egg', 'oyster', 'salt', 'bream', 'milk', 'yamakasa', 'amaou', 'squid', 'pork', 'charcoal', 'meoto', 'vege'];
    for (const r of this.racers) {
      if (r.itemRolling) {
        r.itemRollTimer -= dt;
        r.itemRollDisplay = itemList[Math.floor(Math.random() * itemList.length)];
        if (r.itemRollTimer <= 0) {
          r.itemRolling = false;
          r.item = r.itemNext;
          r.itemRollDisplay = null;
          if (r === this.player) this._sfx('itemGet');
          else if (!r.isAI && this.onlineMode === 'host') {
            this._notifyOnlineEvent('item_get', { slot: this.racers.indexOf(r), item: r.item });
          }
        }
      }
    }
  }

  useItem(r, isBackwards = false) {
    if (!r.item || r.itemRolling) return;
    const it = r.item;
    r.item = null;

    this.recordItemHistory({
      kind: 'use',
      racerId: r.id,
      racerName: r.name,
      isPlayer: !r.isAI,
      item: it,
      backwards: Boolean(isBackwards),
    });

    this.emitEvent('item_use', {
      racerId: r.id,
      racerName: r.name,
      isPlayer: !r.isAI,
      item: it,
      backwards: Boolean(isBackwards),
    });
    if (this.onlineMode === 'host') {
      this._notifyOnlineEvent('item_use', {
        slot: this.racers.indexOf(r),
        racerId: r.id,
        racerName: r.name,
        item: it,
        backwards: Boolean(isBackwards),
      });
    }

    const fx = Math.sin(r.h), fz = Math.cos(r.h);

    if (it === 'egg') {
      const eggMesh = createEggMesh();
      eggMesh.position.set(r.x + fx * 2.0, r.y + 1.2, r.z + fz * 2.0);
      this.scene.add(eggMesh);
      this.activeProjectiles.push({
        netId: this.nextNetId++,
        type: 'egg',
        mesh: eggMesh,
        x: r.x + fx * 2.0, y: r.y + 1.2, z: r.z + fz * 2.0,
        vx: fx * 24 + r.vx * 0.4,
        vz: fz * 24 + r.vz * 0.4,
        vy: 8.5,
        owner: r,
      });
      this._sfx('throw');
    } else if (it === 'oyster') {
      const shellMesh = createOysterShellMesh();
      if (isBackwards) {
        const bx = r.x - fx * 2.8, bz = r.z - fz * 2.8;
        shellMesh.position.set(bx, groundH(bx, bz) + 0.2, bz);
        this.scene.add(shellMesh);
        this.activeTraps.push({
          netId: this.nextNetId++,
          type: 'oyster_trap',
          mesh: shellMesh,
          x: bx, y: groundH(bx, bz), z: bz,
          life: 25.0,
          owner: r,
        });
      } else {
        shellMesh.position.set(r.x + fx * 2.2, r.y + 0.4, r.z + fz * 2.2);
        this.scene.add(shellMesh);
        this.activeProjectiles.push({
          netId: this.nextNetId++,
          type: 'oyster_shell',
          mesh: shellMesh,
          x: r.x + fx * 2.2, y: r.y + 0.4, z: r.z + fz * 2.2,
          vx: fx * 42.0,
          vz: fz * 42.0,
          life: 5.0,
          owner: r,
        });
      }
      this._sfx('throw');
    } else if (it === 'salt') {
      r.boostTimer = 3.0;
      this._sfx('boost');
      this._notifyEffectApply(r, { boostTimer: 3.0, source: 'salt' });
    } else if (it === 'bream') {
      r.invincibleTimer = 7.0;
      this._sfx('star');
      this._notifyEffectApply(r, { invincibleTimer: 7.0, source: 'bream' });
    } else if (it === 'milk') {
      r.giantTimer = 8.0;
      r.boostTimer = Math.max(r.boostTimer, 2.0);
      this._sfx('giant');
      this._notifyEffectApply(r, { giantTimer: 8.0, boostTimer: r.boostTimer, source: 'milk' });
    } else if (it === 'yamakasa') {
      r.yamakasaTimer = 6.0;
      r.invincibleTimer = 6.0;
      this._sfx('yamakasa');
      this._notifyEffectApply(r, { yamakasaTimer: 6.0, invincibleTimer: 6.0, source: 'yamakasa' });
    } else if (it === 'amaou') {
      const amaouMesh = createAmaouMesh();
      const bx = r.x - fx * 2.8;
      const bz = r.z - fz * 2.8;
      const by = groundH(bx, bz) + 0.35;
      amaouMesh.position.set(bx, by, bz);
      this.scene.add(amaouMesh);
      this.activeTraps.push({
        netId: this.nextNetId++,
        type: 'amaou_trap',
        mesh: amaouMesh,
        x: bx, y: by, z: bz,
        life: 30.0,
        owner: r,
      });
      this._sfx('throw');
    } else if (it === 'squid') {
      this.racers.forEach((other) => {
        if (other === r) return;
        const isTarget = (!r.isAI) || (other.totalProgress > r.totalProgress);
        if (isTarget) {
          if (other === this.player) this.playerInkTimer = 5.0;
          else if (!other.isAI && this.onlineMode === 'host') {
            this._notifyEffectApply(other, { inkTimer: 5.0, source: 'squid', attackerName: r.name });
          } else other.aiSquidBlindTimer = 5.0;
        }
      });
      this._sfx('squidInk');
    } else if (it === 'pork') {
      r.porkTimer = 2.0;
      r.boostTimer = Math.max(r.boostTimer, 2.0);
      this._sfx('porkDash');
      this._notifyEffectApply(r, { porkTimer: 2.0, boostTimer: r.boostTimer, source: 'pork' });
    } else if (it === 'charcoal') {
      const charMesh = createCharcoalMesh();
      const cx = isBackwards ? (r.x - fx * 2.8) : (r.x + fx * 5.5);
      const cz = isBackwards ? (r.z - fz * 2.8) : (r.z + fz * 5.5);
      const cy = groundH(cx, cz) + 0.2;
      charMesh.position.set(cx, cy, cz);
      this.scene.add(charMesh);
      this.activeTraps.push({
        netId: this.nextNetId++,
        type: 'charcoal_zone',
        mesh: charMesh,
        x: cx, y: cy, z: cz,
        radius: 3.5,
        life: 15.0,
        owner: r,
      });
      this._sfx('charcoalSizzle');
    } else if (it === 'meoto') {
      const meotoMesh = createMiniMeotoMesh();
      const mx = r.x - fx * 3.5;
      const mz = r.z - fz * 3.5;
      const my = groundH(mx, mz);
      meotoMesh.position.set(mx, my, mz);
      meotoMesh.rotation.y = r.h + Math.PI / 2;
      this.scene.add(meotoMesh);
      this.activeTraps.push({
        netId: this.nextNetId++,
        type: 'meoto_rock',
        mesh: meotoMesh,
        x: mx, y: my, z: mz,
        rotY: meotoMesh.rotation.y,
        radius: 2.4,
        life: 25.0,
        owner: r,
      });
      this._sfx('rockThud');
    } else if (it === 'vege') {
      r.spinTimer = 0;
      r.squashTimer = 0;
      r.charcoalSlowTimer = 0;
      r.speed = Math.max(r.speed, 22.0);
      r.boostTimer = Math.max(r.boostTimer, 1.6);
      this._sfx('vegeCrunch');
      this._notifyEffectApply(r, { spinTimer: 0, squashTimer: 0, charcoalSlowTimer: 0, speedMin: 22.0, boostTimer: r.boostTimer, source: 'vege' });
    }
  }

  updateItemsAndProjectiles(dt) {
    this.updateItemRoulette(dt);

    for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
      const p = this.activeProjectiles[i];
      if (p.type === 'egg') {
        p.vy -= 22 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.x += dt * 8;
        p.mesh.rotation.y += dt * 6;
        const gy = groundH(p.x, p.z);
        if (p.y <= gy + 0.3) {
          this.scene.remove(p.mesh);
          this.activeProjectiles.splice(i, 1);
          this.spawnChicken(p.x, gy, p.z, p.owner || null);
          continue;
        }
      } else if (p.type === 'oyster_shell') {
        p.life -= dt;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = groundH(p.x, p.z) + 0.3;
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.y += dt * 14;
        let hit = false;
        for (const r of this.racers) {
          if (r === p.owner && p.life > 4.7) continue;
          const d = Math.hypot(r.x - p.x, r.z - p.z);
          if (d < 2.0) {
            this.hitRacer(r, 'oyster', p.owner);
            hit = true;
            break;
          }
        }
        if (hit || p.life <= 0) {
          if (!hit && p.life <= 0 && p.owner) {
            const missInfo = {
              racerId: p.owner.id,
              racerName: p.owner.name,
              isPlayer: !p.owner.isAI,
              item: 'oyster',
            };
            this.recordItemHistory({ kind: 'miss', ...missInfo });
            this.emitEvent('item_miss', missInfo);
            if (this.onlineMode === 'host') this._notifyOnlineEvent('item_miss', missInfo);
          }
          this.scene.remove(p.mesh);
          this.activeProjectiles.splice(i, 1);
          continue;
        }
      }
    }

    for (let i = this.activeChickens.length - 1; i >= 0; i--) {
      const ch = this.activeChickens[i];
      ch.life -= dt;
      ch.walkTimer += dt;
      ch.h += (Math.sin(ch.walkTimer * 3 + ch.seed) * 1.5) * dt;
      const spd = 2.8;
      ch.x += Math.sin(ch.h) * spd * dt;
      ch.z += Math.cos(ch.h) * spd * dt;
      ch.y = groundH(ch.x, ch.z);
      ch.mesh.position.set(ch.x, ch.y, ch.z);
      ch.mesh.rotation.y = ch.h;
      if (ch.mesh.wingL) ch.mesh.wingL.rotation.z = Math.sin(ch.walkTimer * 12) * 0.4;
      if (ch.mesh.wingR) ch.mesh.wingR.rotation.z = -Math.sin(ch.walkTimer * 12) * 0.4;
      if (ch.mesh.head) ch.mesh.head.position.y = 0.68 + Math.sin(ch.walkTimer * 8) * 0.05;

      for (const r of this.racers) {
        const d = Math.hypot(r.x - ch.x, r.z - ch.z);
        if (d < (r.giantTimer > 0 || r.yamakasaTimer > 0 ? 3.4 : 2.0)) {
          ch.didHit = true;
          if (r.giantTimer > 0 || r.yamakasaTimer > 0) {
            ch.life = 0;
            this._sfx('cluck');
          } else {
            this.hitRacer(r, 'egg', ch.owner || null);
            ch.life = 0;
            this._sfx('cluck');
          }
          break;
        }
      }

      if (ch.life <= 0) {
        if (!ch.didHit && ch.owner) {
          const missInfo = {
            racerId: ch.owner.id,
            racerName: ch.owner.name,
            isPlayer: !ch.owner.isAI,
            item: 'egg',
          };
          this.recordItemHistory({ kind: 'miss', ...missInfo });
          this.emitEvent('item_miss', missInfo);
        }
        this.scene.remove(ch.mesh);
        this.activeChickens.splice(i, 1);
      }
    }

    for (let i = this.activeTraps.length - 1; i >= 0; i--) {
      const tr = this.activeTraps[i];
      tr.life -= dt;

      if (tr.type === 'oyster_trap') {
        for (const r of this.racers) {
          const d = Math.hypot(r.x - tr.x, r.z - tr.z);
          if (d < (r.giantTimer > 0 || r.yamakasaTimer > 0 ? 3.0 : 1.9)) {
            if (r.giantTimer > 0 || r.yamakasaTimer > 0) tr.life = 0;
            else { this.hitRacer(r, 'oyster', tr.owner); tr.life = 0; }
            break;
          }
        }
      } else if (tr.type === 'amaou_trap') {
        for (const r of this.racers) {
          const d = Math.hypot(r.x - tr.x, r.z - tr.z);
          if (d < (r.giantTimer > 0 || r.yamakasaTimer > 0 ? 3.2 : 2.0)) {
            if (r.giantTimer > 0 || r.yamakasaTimer > 0) tr.life = 0;
            else {
              this.hitRacer(r, 'amaou', tr.owner);
              this._sfx('amaouSlip');
              tr.life = 0;
            }
            break;
          }
        }
      } else if (tr.type === 'charcoal_zone') {
        if (tr.mesh && tr.mesh.flame) tr.mesh.flame.scale.y = 0.8 + 0.3 * Math.sin(this.raceTime * 12);
        for (const r of this.racers) {
          const d = Math.hypot(r.x - tr.x, r.z - tr.z);
          if (d < tr.radius && r.invincibleTimer <= 0 && r.yamakasaTimer <= 0 && r.giantTimer <= 0) {
            r.charcoalSlowTimer = 3.0;
          }
        }
      } else if (tr.type === 'meoto_rock') {
        for (const r of this.racers) {
          const d = Math.hypot(r.x - tr.x, r.z - tr.z);
          if (d < (r.giantTimer > 0 || r.yamakasaTimer > 0 ? 3.6 : tr.radius)) {
            if (r.giantTimer > 0 || r.yamakasaTimer > 0) {
              tr.life = 0;
              this._sfx('rockThud');
              break;
            } else {
              const wasMoving = Math.abs(r.speed) > 4.0;
              r.speed = 0;
              r.vx = -r.vx * 0.4;
              r.vz = -r.vz * 0.4;
              const pen = tr.radius - d + 0.2;
              const nx = (r.x - tr.x) / (d || 1);
              const nz = (r.z - tr.z) / (d || 1);
              r.x += nx * pen;
              r.z += nz * pen;
              r.hitLockTimer = 0.25;
              this._notifyEffectApply(r, { vx: r.vx, vz: r.vz, speedScale: 0, source: 'meoto' });
              this._sfx('rockThud');
              if (wasMoving) {
                const crashDetail = {
                  targetSlot: this.racers.indexOf(r),
                  targetId: r.id,
                  targetName: r.name,
                  targetIsPlayer: !r.isAI,
                  source: 'meoto',
                };
                this.emitEvent('crash', crashDetail);
                if (this.onlineMode === 'host') this._notifyOnlineEvent('crash', crashDetail);
              }
            }
          }
        }
      }

      if (tr.life <= 0) {
        this.scene.remove(tr.mesh);
        this.activeTraps.splice(i, 1);
      }
    }
  }

  spawnChicken(x, y, z, owner = null) {
    const chMesh = createChickenMesh();
    chMesh.position.set(x, y, z);
    this.scene.add(chMesh);
    this.activeChickens.push({
      netId: this.nextNetId++,
      mesh: chMesh,
      x, y, z,
      h: Math.random() * Math.PI * 2,
      life: 10.0,
      walkTimer: 0,
      seed: Math.random() * 10,
      owner,
      didHit: false,
    });
    this._sfx('cluck');
  }

  hitRacer(r, source = 'item', attacker = null) {
    if (r.invincibleTimer > 0 || r.yamakasaTimer > 0 || r.giantTimer > 0) return;
    r.spinTimer = 1.3;
    r.speed *= 0.2;
    r.vx *= 0.2;
    r.vz *= 0.2;
    r.hitLockTimer = 0.25;
    this._sfx('hit');
    const hitDetail = {
      targetSlot: this.racers.indexOf(r),
      targetId: r.id,
      targetName: r.name,
      targetIsPlayer: !r.isAI,
      source,
      attackerId: attacker?.id || null,
      attackerName: attacker?.name || null,
      attackerIsPlayer: attacker ? !attacker.isAI : false,
    };
    this._notifyEffectApply(r, {
      spinTimer: 1.3,
      speedScale: 0.2,
      source,
      attackerId: attacker?.id || null,
      attackerName: attacker?.name || null,
    });
    this.recordItemHistory({ kind: 'hit', item: source, ...hitDetail });
    this.emitEvent('item_hit', hitDetail);
    if (this.onlineMode === 'host') {
      this._notifyOnlineEvent('item_hit', hitDetail);
    }
  }

  updateRanks() {
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    sorted.forEach((r, idx) => {
      r.rank = idx + 1;
    });
  }

  // ---------- オンライン同期用 API（ホスト / ゲスト） ----------
  _checkOnlineRaceCompletion() {
    if (this.onlineMode !== 'host' || this.state !== 'RACING') return;
    const activeHumans = this.racers.filter((x) => !x.isAI);
    if (activeHumans.length === 0 || activeHumans.every((x) => x.finished)) {
      this._finalizeOnlineRace();
    }
  }

  _finalizeOnlineRace() {
    if (this.state === 'FINISHED') return;
    this.updateRanks();
    this.state = 'FINISHED';
    const sorted = [...this.racers].sort((a, b) => a.rank - b.rank);
    const leaderTime = sorted[0]?.finishTime || this.raceTime;
    this.finalStandings = sorted.map((r, idx) => {
      let finishTime = r.finished && r.finishTime > 0 ? r.finishTime : 0;
      let isEstimated = false;
      if (!finishTime) {
        const remDist = Math.max(5, this.totalLaps * this.circuitLength - r.totalProgress);
        finishTime = this.raceTime + remDist / 24.0;
        isEstimated = true;
      }
      const diff = idx === 0 || isEstimated ? 0 : Math.max(0, finishTime - leaderTime);
      return {
        slot: this.racers.indexOf(r),
        id: r.id,
        name: r.name,
        rank: r.rank,
        isAI: Boolean(r.isAI),
        finished: Boolean(r.finished),
        finishTime: Math.round(finishTime * 100) / 100,
        isEstimated,
        diff: Math.round(diff * 10) / 10,
      };
    });
    if (typeof this.onlineCallbacks.onHostRaceOver === 'function') {
      this.onlineCallbacks.onHostRaceOver(this.finalStandings);
    }
  }

  buildLocalClientPacket() {
    const p = this.player;
    if (!p) return null;
    return {
      type: 'CLIENT_STATE',
      x: +p.x.toFixed(3),
      y: +p.y.toFixed(3),
      z: +p.z.toFixed(3),
      h: +p.h.toFixed(4),
      vx: +p.vx.toFixed(2),
      vz: +p.vz.toFixed(2),
      spd: +p.speed.toFixed(2),
      str: +p.steer.toFixed(3),
      pt: +p.pitch.toFixed(3),
      rl: +p.roll.toFixed(3),
      dr: p.drift ? 1 : 0,
      mt: p.miniTurboLevel || 0,
      thr: p.inputThr ? 1 : 0,
    };
  }

  applyClientState(slot, msg) {
    if (this.onlineMode !== 'host') return;
    const r = this.racers[slot];
    if (!r || r.isAI || r === this.player || r.finished) return;
    if (typeof msg.thr === 'number') r.inputThr = msg.thr;
    if (this.state === 'COUNTDOWN') return;
    if (r.yamakasaTimer > 0 || (r.hitLockTimer || 0) > 0) return;

    if (Number.isFinite(msg.x) && Number.isFinite(msg.z)) {
      r.x = msg.x;
      r.y = Number.isFinite(msg.y) ? msg.y : groundH(msg.x, msg.z);
      r.z = msg.z;
    }
    if (Number.isFinite(msg.h) && r.spinTimer <= 0) r.h = msg.h;
    if (Number.isFinite(msg.vx)) r.vx = msg.vx;
    if (Number.isFinite(msg.vz)) r.vz = msg.vz;
    if (Number.isFinite(msg.spd)) r.speed = msg.spd;
    if (Number.isFinite(msg.str)) r.steer = msg.str;
    if (Number.isFinite(msg.pt)) r.pitch = msg.pt;
    if (Number.isFinite(msg.rl)) r.roll = msg.rl;
    if (typeof msg.dr === 'number') r.drift = msg.dr;
    if (typeof msg.mt === 'number') r.miniTurboLevel = msg.mt;
  }

  buildHostSyncSnapshot(world = null) {
    const inactiveBoxes = [];
    if (world && Array.isArray(world.itemBoxes)) {
      world.itemBoxes.forEach((b, idx) => {
        if (!b.active) inactiveBoxes.push(idx);
      });
    }
    return {
      type: 'STATE_SYNC',
      st: this.state,
      t: +this.raceTime.toFixed(3),
      cd: +this.countdownTimer.toFixed(3),
      racers: this.racers.map((r) => ({
        x: +r.x.toFixed(2),
        y: +r.y.toFixed(2),
        z: +r.z.toFixed(2),
        h: +r.h.toFixed(3),
        vx: +r.vx.toFixed(2),
        vz: +r.vz.toFixed(2),
        spd: +r.speed.toFixed(2),
        str: +r.steer.toFixed(2),
        pt: +r.pitch.toFixed(2),
        rl: +r.roll.toFixed(2),
        dr: r.drift ? 1 : 0,
        mt: r.miniTurboLevel || 0,
        lap: r.lap,
        clt: +r.currentLapTime.toFixed(2),
        rnk: r.rank,
        fin: r.finished ? 1 : 0,
        ft: +r.finishTime.toFixed(2),
        itm: r.item || null,
        rlg: r.itemRolling ? 1 : 0,
        rld: r.itemRollDisplay || null,
        spn: +r.spinTimer.toFixed(2),
        bst: +r.boostTimer.toFixed(2),
        inv: +r.invincibleTimer.toFixed(2),
        gnt: +r.giantTimer.toFixed(2),
        ymk: +r.yamakasaTimer.toFixed(2),
        prk: +r.porkTimer.toFixed(2),
        chr: +r.charcoalSlowTimer.toFixed(2),
        sqs: +r.squashTimer.toFixed(2),
        ai: r.isAI ? 1 : 0,
      })),
      boxes: inactiveBoxes,
      proj: this.activeProjectiles.map((p) => ({
        id: p.netId,
        t: p.type,
        x: +p.x.toFixed(2),
        y: +p.y.toFixed(2),
        z: +p.z.toFixed(2),
      })),
      chk: this.activeChickens.map((c) => ({
        id: c.netId,
        x: +c.x.toFixed(2),
        y: +c.y.toFixed(2),
        z: +c.z.toFixed(2),
        h: +c.h.toFixed(2),
      })),
      trp: this.activeTraps.map((tr) => ({
        id: tr.netId,
        t: tr.type,
        x: +tr.x.toFixed(2),
        y: +tr.y.toFixed(2),
        z: +tr.z.toFixed(2),
        ry: tr.rotY ? +tr.rotY.toFixed(2) : 0,
      })),
    };
  }

  applyHostSyncSnapshot(snap, world = null) {
    if (this.onlineMode !== 'guest' || !snap) return;
    if (snap.st && snap.st !== 'FINISHED') {
      if (this.state === 'COUNTDOWN' && snap.st === 'RACING') {
        this.state = 'RACING';
        this._sfx('beepGo');
      } else {
        this.state = snap.st;
      }
    }
    if (Number.isFinite(snap.t)) this.raceTime = snap.t;
    if (Number.isFinite(snap.cd)) this.countdownTimer = snap.cd;
    if (this.state === 'COUNTDOWN') this.syncGateLights(world, this.countdownTimer);

    const now = performance.now();
    if (Array.isArray(snap.racers)) {
      snap.racers.forEach((sr, idx) => {
        const r = this.racers[idx];
        if (!r || !sr) return;
        r.isAI = Boolean(sr.ai);
        if (sr.lap > r.lap) {
          r.currentLapTime = typeof sr.clt === 'number' ? sr.clt : 0;
          r.lap = sr.lap;
        } else if (sr.lap === r.lap) {
          if (typeof sr.clt === 'number') {
            r.currentLapTime = Math.max(r.currentLapTime, sr.clt);
          }
        } else {
          r.lap = sr.lap;
          r.currentLapTime = typeof sr.clt === 'number' ? sr.clt : 0;
        }
        r.rank = sr.rnk;
        r.finished = Boolean(sr.fin);
        r.finishTime = sr.ft || 0;
        r.item = sr.itm;
        r.itemRolling = Boolean(sr.rlg);
        r.itemRollDisplay = sr.rld;

        if (r === this.player) {
          r.boostTimer = sr.bst;
          r.invincibleTimer = sr.inv;
          r.giantTimer = sr.gnt;
          r.yamakasaTimer = sr.ymk;
          r.porkTimer = sr.prk;
          r.charcoalSlowTimer = sr.chr;
          r.squashTimer = sr.sqs;
          if (sr.spn > 0 && r.spinTimer <= 0) r.spinTimer = sr.spn;
          if (r.yamakasaTimer > 0 || r.finished) {
            r.netTarget = {
              x: sr.x, y: sr.y, z: sr.z, h: sr.h,
              vx: sr.vx, vz: sr.vz, speed: sr.spd,
              steer: sr.str, pitch: sr.pt, roll: sr.rl,
              receivedAt: now,
            };
          }
        } else {
          r.drift = sr.dr;
          r.miniTurboLevel = sr.mt;
          r.spinTimer = sr.spn;
          r.boostTimer = sr.bst;
          r.invincibleTimer = sr.inv;
          r.giantTimer = sr.gnt;
          r.yamakasaTimer = sr.ymk;
          r.porkTimer = sr.prk;
          r.charcoalSlowTimer = sr.chr;
          r.squashTimer = sr.sqs;
          r.netTarget = {
            x: sr.x, y: sr.y, z: sr.z, h: sr.h,
            vx: sr.vx, vz: sr.vz, speed: sr.spd,
            steer: sr.str, pitch: sr.pt, roll: sr.rl,
            receivedAt: now,
          };
        }
      });
    }

    if (world && Array.isArray(world.itemBoxes)) {
      const inactiveSet = new Set(Array.isArray(snap.boxes) ? snap.boxes : []);
      world.itemBoxes.forEach((b, idx) => {
        const shouldActive = !inactiveSet.has(idx);
        if (!shouldActive) {
          b.active = false;
          b.respawnTimer = 5.0;
        } else {
          b.active = true;
          b.respawnTimer = 0;
        }
      });
    }

    this._syncRemoteEntityMap(this.remoteEntities.proj, snap.proj || [], (item) => {
      const mesh = item.t === 'egg' ? createEggMesh() : createOysterShellMesh();
      mesh.position.set(item.x, item.y, item.z);
      this.scene.add(mesh);
      return { mesh, kind: item.t, target: { x: item.x, y: item.y, z: item.z } };
    });

    this._syncRemoteEntityMap(this.remoteEntities.chk, snap.chk || [], (item) => {
      const mesh = createChickenMesh();
      mesh.position.set(item.x, item.y, item.z);
      mesh.rotation.y = item.h || 0;
      this.scene.add(mesh);
      return { mesh, walkTimer: 0, target: { x: item.x, y: item.y, z: item.z, h: item.h || 0 } };
    });

    this._syncRemoteEntityMap(this.remoteEntities.trp, snap.trp || [], (item) => {
      let mesh;
      if (item.t === 'oyster_trap') mesh = createOysterShellMesh();
      else if (item.t === 'amaou_trap') mesh = createAmaouMesh();
      else if (item.t === 'charcoal_zone') mesh = createCharcoalMesh();
      else mesh = createMiniMeotoMesh();
      mesh.position.set(item.x, item.y, item.z);
      if (item.ry) mesh.rotation.y = item.ry;
      this.scene.add(mesh);
      return { mesh, kind: item.t, target: { x: item.x, y: item.y, z: item.z } };
    });
  }

  _syncRemoteEntityMap(map, list, factoryFn) {
    const keep = new Set();
    for (const item of list) {
      keep.add(item.id);
      let ent = map.get(item.id);
      if (!ent) {
        ent = factoryFn(item);
        map.set(item.id, ent);
      } else if (ent.target) {
        ent.target.x = item.x;
        ent.target.y = item.y;
        ent.target.z = item.z;
        if (typeof item.h === 'number') ent.target.h = item.h;
      }
    }
    for (const [id, ent] of map.entries()) {
      if (!keep.has(id)) {
        if (ent.mesh && this.scene) this.scene.remove(ent.mesh);
        map.delete(id);
      }
    }
  }

  applyOnlineEffect(patch) {
    const p = this.player;
    if (!p || !patch) return;
    if (typeof patch.spinTimer === 'number') p.spinTimer = patch.spinTimer;
    if (typeof patch.squashTimer === 'number') p.squashTimer = patch.squashTimer;
    if (typeof patch.charcoalSlowTimer === 'number') p.charcoalSlowTimer = patch.charcoalSlowTimer;
    if (typeof patch.boostTimer === 'number') p.boostTimer = patch.boostTimer;
    if (typeof patch.invincibleTimer === 'number') p.invincibleTimer = patch.invincibleTimer;
    if (typeof patch.giantTimer === 'number') p.giantTimer = patch.giantTimer;
    if (typeof patch.yamakasaTimer === 'number') p.yamakasaTimer = patch.yamakasaTimer;
    if (typeof patch.porkTimer === 'number') p.porkTimer = patch.porkTimer;
    if (typeof patch.inkTimer === 'number') this.playerInkTimer = Math.max(this.playerInkTimer, patch.inkTimer);
    if (typeof patch.speedScale === 'number') {
      p.speed *= patch.speedScale;
      p.vx *= patch.speedScale;
      p.vz *= patch.speedScale;
    }
    if (typeof patch.speedMin === 'number') p.speed = Math.max(p.speed, patch.speedMin);
    if (Number.isFinite(patch.vx)) p.vx = patch.vx;
    if (Number.isFinite(patch.vz)) p.vz = patch.vz;

    if (patch.rocketStart) {
      this._sfx('boost');
      this.emitEvent('race_start', { rocketStart: true });
    } else if (patch.source === 'salt' || patch.source === 'pork') {
      this._sfx(patch.source === 'pork' ? 'porkDash' : 'boost');
    } else if (patch.source === 'bream') {
      this._sfx('star');
    } else if (patch.source === 'milk' && !patch.spinTimer) {
      this._sfx('giant');
    } else if (patch.source === 'yamakasa' && !patch.spinTimer) {
      this._sfx('yamakasa');
    } else if (patch.source === 'vege') {
      this._sfx('vegeCrunch');
    } else if (patch.source === 'squid') {
      this._sfx('squidInk');
    } else if (patch.spinTimer > 0) {
      this._sfx('hit');
    }
  }
}
