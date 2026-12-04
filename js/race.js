// 糸島トゥクトゥク レースエンジン：6台レース進行・AI対戦・物理・周回判定・順位判定
import * as THREE from 'three';
import * as G from './geo.js';
import * as X from './tex.js';
import { collide } from './world.js';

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

  // ブースト排気炎（ミニターボ・ロケットスタート用）
  const flameGeo = new THREE.ConeGeometry(0.22, 1.0, 6);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x40a9ff, transparent: true, opacity: 0 });
  const flameL = new THREE.Mesh(flameGeo, flameMat);
  flameL.position.set(-0.4, 0.5, -1.6);
  const flameR = new THREE.Mesh(flameGeo, flameMat);
  flameR.position.set(0.4, 0.5, -1.6);
  rig.add(flameL, flameR);

  return { carGroup: car, rig, wF, wL, wR, drv, boostFlames: { flameL, flameR, flameMat } };
}

export class RaceManager {
  constructor(scene, sound = null, courseId = 'maebara') {
    this.scene = scene;
    this.sound = sound;
    this.state = 'IDLE'; // IDLE, COUNTDOWN, RACING, FINISHED
    this.countdownTimer = 3.8;
    this.raceTime = 0;
    this.racers = [];
    this.onRaceEvent = null;
    this.isWrongWay = false;
    this.resultShown = false;
    this.playerBestLapTime = Infinity;
    this.lastCrashEmitAt = -10;
    this.visible = false;

    this.initRacers();
    this.loadCourse(courseId, null, false);
    this.setVisible(false);
  }

  emitEvent(type, detail = null) {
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
        boostTimer: 0,
        inputThr: 0, inputBrk: 0, inputStr: 0,
        lap: 0, nextCp: 1, passedCpCount: 0,
        s: 0, totalProgress: 0, rank: idx + 1,
        finished: false, finishTime: 0,
        lapTimes: [], currentLapTime: 0,
        laneOffset: (Math.random() - 0.5) * 4.4,
        aiAggression: (cfg.aggression || 1.0) * (0.97 + Math.random() * 0.06),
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
  }

  loadCourse(courseId = 'maebara', world = null, startCountdown = true) {
    this.currentCourseId = courseId || 'maebara';
    this.course = G.getCourse(this.currentCourseId);
    this.circuitSamples = this.course.samples;
    this.circuitLength = this.course.length;
    this.checkpoints = this.course.checkpoints;
    this.totalLaps = this.course.laps || 3;
    this.countdownTimer = 3.8;
    this.raceTime = 0;
    this.state = startCountdown ? 'COUNTDOWN' : 'IDLE';
    this.resultShown = false;
    this.isWrongWay = false;
    this.playerBestLapTime = Infinity;
    this.lastCrashEmitAt = -10;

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
      r.vx = r.vz = r.vy = r.speed = 0;
      r.steer = r.pitch = r.roll = r.spin = r.shake = 0;
      r.grounded = true;
      r.drift = 0; r.driftDir = 0; r.driftTime = 0; r.miniTurboLevel = 0; r.driftMag = 0;
      r.boostTimer = 0;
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

      if (r.carGroup) {
        r.carGroup.position.set(gx, gy, gz);
        r.carGroup.rotation.y = th;
      }
      if (r.boostFlames) r.boostFlames.flameMat.opacity = 0;
    });

    if (world && world.setCourseMode) {
      world.setCourseMode(this.currentCourseId);
      this.syncGateLights(world, 3.8);
    }
  }

  syncGateLights(world, cd) {
    if (!world || !world.startGate || !world.startGate.lights) return;
    const lights = world.startGate.lights;
    const go = this.state !== 'COUNTDOWN';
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

    if (this.state === 'COUNTDOWN') {
      this.updateCountdown(countdownDt, playerInput, world);
      for (const r of this.racers) this.updateRacerVisuals(r, dt);
      return;
    }

    if (this.state === 'RACING') {
      this.raceTime += dt;
      this.updateRacers(dt, playerInput);
      this.updateRanks();
    } else if (this.state === 'FINISHED') {
      this.raceTime += dt;
      this.updateRacers(dt, { thr: 0, brk: 0, str: 0, hb: 0, finishedCruise: true });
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
      this.emitEvent('race_start', { rocketStart });
    }
    this.syncGateLights(world, this.countdownTimer);
  }

  updateRacers(dt, playerInput) {
    for (const r of this.racers) {
      if (r.isAI) {
        this.updateAIRacer(r, dt);
      } else if (playerInput && playerInput.finishedCruise) {
        this.updateAIRacer(r, dt);
      } else {
        this.updatePlayerRacer(r, dt, playerInput || {});
      }
      this.updateRacerPhysics(r, dt);
      this.updateRacerVisuals(r, dt);
      this.updateProgressAndCheckpoints(r, dt);
    }

    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        this.resolveRacerCollision(this.racers[i], this.racers[j]);
      }
    }
  }

  updatePlayerRacer(r, dt, input) {
    const thr = input.thr ? 1 : 0;
    const brk = input.brk ? 1 : 0;
    const str = clamp(Number(input.str) || 0, -1, 1);
    const hb = input.hb ? 1 : 0;

    if (hb && Math.abs(r.speed) > 9 && Math.abs(str) > 0.15) {
      if (!r.drift) {
        r.drift = 1;
        r.driftDir = Math.sign(str);
        r.driftTime = 0;
      }
      r.driftTime += dt;
      if (r.driftTime > 1.9) r.miniTurboLevel = 2;
      else if (r.driftTime > 0.9) r.miniTurboLevel = 1;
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

    // ライバル追い抜き回避
    let dodgeBias = 0;
    let inSlipstream = false;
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

    strDiff += clamp(dodgeBias * 0.85 * (r.avoidSkill || 1.0), -1.1, 1.1);
    r.inputStr = -clamp(strDiff * (2.6 * (r.cornerSkill || 1.0)), -1, 1);
    r.inputHb = 0;

    // 速度と軽いラバーバンド
    const lead = r.totalProgress - this.player.totalProgress;
    let targetSpeed = 25.8 * (r.speedMult || 1.0) * (r.aiAggression || 1.0);
    if (r.isOffCourse) targetSpeed *= G.OFFCOURSE_SPEED_RATIO;
    if (inSlipstream) targetSpeed *= 1.05;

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
  }

  updateRacerPhysics(r, dt) {
    if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);

    const proj = G.getCoursePathProjection(r.x, r.z, this.course, r.h);
    r.courseDist = proj.dist;
    const isOffCourse = proj.dist > (G.COURSE_WIDTH / 2 + 0.35);
    r.isOffCourse = isOffCourse;

    const isBoosting = r.boostTimer > 0;
    const applyOff = isOffCourse && !isBoosting;
    const surf = applyOff ? G.OFFCOURSE_SPEED_RATIO : 1.0;
    const maxV = isBoosting ? 35.0 : 27.0 * surf;
    const accelScale = isBoosting ? 2.0 : surf;

    const fx = Math.sin(r.h), fz = Math.cos(r.h);
    const rx = -Math.cos(r.h), rz = Math.sin(r.h);
    let vf = r.vx * fx + r.vz * fz;
    let vl = r.vx * rx + r.vz * rz;

    const thr = r.inputThr || 0;
    const brk = r.inputBrk || 0;
    const str = r.inputStr || 0;
    const hb = r.inputHb || 0;

    if (isBoosting && vf < maxV) {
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

    if (hb) vf *= Math.exp(-0.85 * dt);
    const grip = hb ? 1.7 : (6.5 + (rough ? -1.5 : 0));
    vl *= Math.exp(-grip * dt);

    r.steer += (str - r.steer) * Math.min(1, dt * (str ? 6.5 : 9.0));
    const delta = r.steer * 0.5 / (1 + vf * vf * 0.012);
    let yaw = -vf * Math.tan(delta) / 1.9;
    if (hb && Math.abs(vf) > 4) yaw *= 1.42;
    r.h += yaw * dt;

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

    if (r.boostFlames) {
      if (r.boostTimer > 0 || r.miniTurboLevel > 0) {
        r.boostFlames.flameMat.opacity = 0.85;
        r.boostFlames.flameMat.color.setHex(r.miniTurboLevel === 2 ? 0xff4f8b : 0x40a9ff);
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

            if (r === this.player) {
              const completedLapTime = r.lapTimes[r.lap - 1] || 0;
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
            }

            if (r.lap >= this.totalLaps) {
              r.finished = true;
              r.finishTime = this.raceTime;
              r.totalProgress = this.totalLaps * this.circuitLength + Math.max(0, 1000 - r.finishTime);
              if (r === this.player) {
                this.updateRanks();
                this.state = 'FINISHED';
                if (this.sound && this.sound.cheer) this.sound.cheer();
                this.emitEvent('race_finish', {
                  racerId: r.id,
                  racerName: r.name,
                  isPlayer: true,
                  rank: r.rank,
                  finishTime: r.finishTime,
                });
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
    const minD = 2.3;
    if (d < minD && d > 1e-4) {
      const pen = (minD - d) * 0.5;
      const nx = dx / d, nz = dz / d;
      r1.x -= nx * pen; r1.z -= nz * pen;
      r2.x += nx * pen; r2.z += nz * pen;

      const vrel = (r1.vx - r2.vx) * nx + (r1.vz - r2.vz) * nz;
      if (vrel > 0) {
        r1.vx -= vrel * 0.7 * nx; r1.vz -= vrel * 0.7 * nz;
        r2.vx += vrel * 0.7 * nx; r2.vz += vrel * 0.7 * nz;
      }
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
}
