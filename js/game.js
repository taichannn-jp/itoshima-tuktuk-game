// 糸島トゥクトゥク ゲーム本体：レース（4コース・AI5台・パターン実況）＋ フリードライブ（スタンプラリー）
import * as THREE from 'three';
import * as G from './geo.js';
import * as X from './tex.js';
import { buildWorld, collide } from './world.js';
import { RaceManager, createTukTukModel, angDiff, RACER_CONFIGS } from './race.js';
import { CommentaryManager, COMMENTARY_MODES } from './commentary.js';
import { SPEAKERS } from './commentaryPatterns.js';
import { OnlineManager, ONLINE_STATUS } from './online.js';

const $ = (id) => document.getElementById(id);
const { groundH, nearestRoad, landD, SPOTS, START, SIZE, X0, Z0, ROADS, clamp, lerp } = G;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const isMobileViewport = () => window.matchMedia('(max-width: 900px), (max-height: 520px), (pointer: coarse)').matches;
const isTouchDevice = () => ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
const targetPixelRatio = () => Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.0 : 1.75);
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

async function main() {
  const loadMsg = $('loadmsg');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(targetPixelRatio());
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 5200);
  addEventListener('resize', () => {
    renderer.setPixelRatio(targetPixelRatio());
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  });

  loadMsg.textContent = '糸島の地形を生成中…';
  await nextFrame();
  await nextFrame();
  const world = buildWorld(scene, renderer);

  // ---------- 音 ----------
  const audio = {};
  const audioProxy = {
    beep: (freq = 880, dur = 0.14) => playTone(freq, dur, 'sine', 0.2),
    beepGo: () => playTone(1320, 0.35, 'triangle', 0.28),
    boost: () => playBoostSound(),
    lap: (isFinal) => playLapSound(isFinal),
    cheer: () => chime(),
    thump: (v) => thump(v),
    itemBox: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => playTone(f, 0.16, 'sine', 0.16), i * 45)),
    itemGet: () => playTone(1320, 0.22, 'square', 0.16),
    throw: () => playTone(540, 0.14, 'sine', 0.18),
    cluck: () => playTone(660, 0.12, 'sawtooth', 0.14),
    hit: () => thump(10),
    star: () => [659, 784, 880, 1046].forEach((f, i) => setTimeout(() => playTone(f, 0.12, 'triangle', 0.16), i * 85)),
    giant: () => [130.8, 196, 261.6, 392].forEach((f, i) => setTimeout(() => playTone(f, 0.32, 'sawtooth', 0.16), i * 50)),
    yamakasa: () => [880, 1046, 1175, 1318, 1568].forEach((f, i) => setTimeout(() => playTone(f, 0.12, 'sine', 0.18), i * 60)),
    amaouSlip: () => playTone(720, 0.28, 'sine', 0.18),
    squidInk: () => thump(7),
    porkDash: () => playBoostSound(),
    charcoalSizzle: () => thump(5),
    rockThud: () => playTone(95, 0.28, 'sine', 0.26),
    vegeCrunch: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => playTone(f, 0.18, 'triangle', 0.16), i * 50)),
    horn: () => playHorn(),
  };

  function silenceEngine() {
    if (audio.g && audio.ac) {
      audio.g.gain.setTargetAtTime(0, audio.ac.currentTime, 0.04);
    }
  }

  function resumeAudio() {
    if (audio.ac && audio.ac.state === 'suspended') audio.ac.resume().catch(() => {});
  }

  function initAudio() {
    if (audio.ac) { resumeAudio(); return; }
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      audio.ac = ac;
      audio.master = ac.createGain();
      audio.master.gain.value = S.mute ? 0 : 0.5;
      audio.master.connect(ac.destination);
      const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0.05;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(audio.master);
      o.start(); o2.start();
      audio.o = o; audio.o2 = o2; audio.f = f; audio.g = g;
      const nb = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate), d = nb.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      audio.noise = nb;
    } catch { /* 音なしで続行 */ }
  }

  function playTone(freq, dur, type = 'sine', vol = 0.22) {
    if (!audio.ac) return;
    const t = audio.ac.currentTime;
    const o = audio.ac.createOscillator(), g = audio.ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(audio.master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  function playBoostSound() {
    if (!audio.ac) return;
    const t = audio.ac.currentTime;
    const o = audio.ac.createOscillator(), g = audio.ac.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(640, t + 0.35);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(g); g.connect(audio.master);
    o.start(t); o.stop(t + 0.48);
  }

  function playLapSound(isFinal) {
    if (!audio.ac) return;
    const notes = isFinal ? [659, 880, 1175, 1318] : [587, 880, 1175];
    const t = audio.ac.currentTime;
    notes.forEach((fr, i) => {
      const o = audio.ac.createOscillator(), g = audio.ac.createGain();
      o.frequency.value = fr; o.type = 'triangle';
      g.gain.setValueAtTime(0.0001, t + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.22, t + i * 0.08 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.08 + 0.35);
      o.connect(g); g.connect(audio.master);
      o.start(t + i * 0.08); o.stop(t + i * 0.08 + 0.38);
    });
  }

  function thump(v) {
    if (!audio.ac || !audio.noise) return;
    const s = audio.ac.createBufferSource(), g = audio.ac.createGain(), f = audio.ac.createBiquadFilter();
    s.buffer = audio.noise; f.type = 'lowpass'; f.frequency.value = 400;
    g.gain.value = clamp(v * 0.08, 0.05, 0.6);
    s.connect(f); f.connect(g); g.connect(audio.master);
    s.start();
  }

  function chime() {
    if (!audio.ac) return;
    const t = audio.ac.currentTime;
    [660, 880, 1320].forEach((fr, i) => {
      const o = audio.ac.createOscillator(), g = audio.ac.createGain();
      o.frequency.value = fr; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.5);
      o.connect(g); g.connect(audio.master);
      o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.55);
    });
  }

  let hornCount = 0;
  let hornAnimTimer = null;
  function playHorn(emitNet = true) {
    hornCount += 1;
    initAudio();
    if (audio.ac && !S.mute) {
      const t = audio.ac.currentTime;
      [0, 0.15].forEach((off, idx) => {
        const dur = idx === 0 ? 0.1 : 0.18;
        [440, 554.37].forEach((fr) => {
          const o = audio.ac.createOscillator(), g = audio.ac.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(fr, t + off);
          g.gain.setValueAtTime(0.0001, t + off);
          g.gain.exponentialRampToValueAtTime(0.18, t + off + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t + off + dur);
          o.connect(g); g.connect(audio.master);
          o.start(t + off); o.stop(t + off + dur + 0.03);
        });
      });
    }
    const hb = $('set-horn');
    if (hb) {
      hb.classList.add('horn-active');
      hb.textContent = '📣 プップー！';
      if (hornAnimTimer) clearTimeout(hornAnimTimer);
      hornAnimTimer = setTimeout(() => {
        hb.classList.remove('horn-active');
        hb.textContent = '📣 ホーン';
      }, 450);
    }
    if (emitNet && race.onlineMode === 'guest') {
      online.sendToHost({ type: 'HORN' });
    }
  }

  // ---------- フリードライブ用トゥクトゥクモデル ----------
  const freeCarModel = createTukTukModel({
    isAI: false, useDefaultTex: true, primary: '#ffd23f',
  });
  const car = freeCarModel.carGroup;
  const { rig, wF, wL, wR, drv } = freeCarModel;
  scene.add(car);

  // ---------- アイテムアイコン事前生成 ----------
  const itemIcons = {
    egg: X.eggIconTex().image.toDataURL(),
    oyster: X.oysterIconTex().image.toDataURL(),
    salt: X.saltIconTex().image.toDataURL(),
    bream: X.seaBreamIconTex().image.toDataURL(),
    milk: X.milkIconTex().image.toDataURL(),
    yamakasa: X.yamakasaIconTex().image.toDataURL(),
    amaou: X.amaouIconTex().image.toDataURL(),
    squid: X.squidIconTex().image.toDataURL(),
    pork: X.porkIconTex().image.toDataURL(),
    charcoal: X.charcoalIconTex().image.toDataURL(),
    meoto: X.meotoIconTex().image.toDataURL(),
    vege: X.vegeIconTex().image.toDataURL(),
  };

  // ---------- レースマネージャー & パターン実況 ----------
  const race = new RaceManager(scene, audioProxy, 'maebara');
  const commentary = new CommentaryManager({
    onCommentary: () => renderCommentaryFeed(),
    onFeedChange: () => renderCommentaryFeed(),
    onStatusChange: () => syncCommentaryUI(),
  });
  race.onRaceEvent = (type, detail) => {
    commentary.notifyEvent(type, detail, race);
  };

  // ---------- 状態 ----------
  const MODE_KEY = 'itoshima-ctrl-mode';
  const ONLINE_NAME_KEY = 'itoshima-online-name';
  const TOUR_CFG = {
    fullSteerPx: 80,
    maxAnchorOffsetPx: 105,
    deadzonePx: 6,
    steerExponent: 1.1,
    driftSteerThresh: 0.45,
    driftHoldSec: 0.24,
    driftEndThresh: 0.15,
    driftMinSpeed: 4.0,
  };
  let savedMode = null;
  try { savedMode = localStorage.getItem(MODE_KEY); } catch {}
  let ctrlMode = (savedMode === 'tour' || savedMode === 'button') ? savedMode : (isTouchDevice() ? 'tour' : 'button');

  let playMode = 'race'; // 'race' (初期表示) | 'freedrive'
  let screenState = 'title'; // 'title' | 'course_select' | 'online' | 'playing'
  let selectedCourseId = 'maebara';
  let onlineView = 'entry'; // 'entry' | 'lobby'
  let onlineBannerTimer = null;
  let onlineBusy = false;

  const S = {
    x: START.x, z: START.z, y: 0, vy: 0, h: START.heading, vx: 0, vz: 0,
    steer: 0, pitch: 0, roll: 0, spin: 0, speed: 0, shake: 0,
    camMode: 0, started: false, finished: false, time: 0, stamps: 0, drift: 0,
    driftActive: 0, driftTime: 0, miniTurboLevel: 0, boostTimer: 0, mute: false,
    ctrlMode, playMode,
  };
  S.y = groundH(S.x, S.z);
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let camH = S.h;
  const keys = {};
  const tourInput = { active: false, touchId: null, mouse: false, anchorX: 0, steer: 0, drift: false, driftDir: 0, holdTime: 0 };
  const camOrbit = {
    active: false,
    touchId: null,
    mouse: false,
    lastX: 0,
    lastY: 0,
    yawOffset: 0,
    pitchOffset: 0,
    returnDur: 0.8,
    returnTimer: 0,
    returnFromYaw: 0,
    returnFromPitch: 0,
  };

  const resetCamOrbit = () => {
    camOrbit.active = false;
    camOrbit.touchId = null;
    camOrbit.mouse = false;
    camOrbit.yawOffset = 0;
    camOrbit.pitchOffset = 0;
    camOrbit.returnTimer = 0;
    camOrbit.returnFromYaw = 0;
    camOrbit.returnFromPitch = 0;
    const pad = $('cam-pad');
    const knob = $('cam-pad-knob');
    if (pad) pad.classList.remove('active');
    if (knob) knob.style.transform = '';
  };

  const releaseCamOrbit = () => {
    if (!camOrbit.active && camOrbit.touchId === null && !camOrbit.mouse) return;
    camOrbit.active = false;
    camOrbit.touchId = null;
    camOrbit.mouse = false;
    camOrbit.yawOffset = Math.atan2(Math.sin(camOrbit.yawOffset), Math.cos(camOrbit.yawOffset));
    camOrbit.returnFromYaw = camOrbit.yawOffset;
    camOrbit.returnFromPitch = camOrbit.pitchOffset;
    camOrbit.returnTimer = (Math.abs(camOrbit.yawOffset) > 0.001 || Math.abs(camOrbit.pitchOffset) > 0.001) ? camOrbit.returnDur : 0;
    const pad = $('cam-pad');
    const knob = $('cam-pad-knob');
    if (pad) pad.classList.remove('active');
    if (knob) knob.style.transform = '';
  };

  const resetTourDrag = () => {
    tourInput.active = false;
    tourInput.touchId = null;
    tourInput.mouse = false;
    tourInput.steer = 0;
    tourInput.drift = false;
    tourInput.driftDir = 0;
    tourInput.holdTime = 0;
  };

  const respawn = (toStart) => {
    if (playMode === 'race') {
      race.respawnPlayer();
      camH = race.player.h;
      resetTourDrag();
      resetCamOrbit();
      return;
    }
    if (toStart) {
      S.x = START.x; S.z = START.z; S.h = START.heading;
    } else {
      let best = null, bd = 1e12;
      for (const r of ROADS) {
        r.samples.forEach((s, i) => {
          const d = (s.x - S.x) ** 2 + (s.z - S.z) ** 2;
          if (d < bd) { bd = d; best = [r, i]; }
        });
      }
      const [r, i] = best;
      const a = r.samples[Math.max(0, i - 1)], b = r.samples[Math.min(r.samples.length - 1, i + 1)], s = r.samples[i];
      let h = Math.atan2(b.x - a.x, b.z - a.z);
      if (Math.abs(angDiff(h, S.h)) > Math.PI / 2) h += Math.PI;
      S.x = s.x; S.z = s.z; S.h = h;
    }
    S.vx = S.vz = 0; S.steer = 0; S.vy = 0; S.speed = 0; S.drift = 0;
    S.driftActive = 0; S.driftTime = 0; S.miniTurboLevel = 0; S.boostTimer = 0;
    S.y = groundH(S.x, S.z); camH = S.h;
    resetTourDrag();
    resetCamOrbit();
  };
  respawn(true);

  // ---------- 入力（キーボード + マルチタッチ + ドラッグ操舵） ----------
  const CAM_NAMES = ['追従', 'ハンドル視点', '俯瞰'];
  const touchInput = { left: false, right: false, gas: false, brake: false, hb: false };
  let itemUsePending = false;
  let settingsOpen = false;
  const clearTouchFns = [];

  const syncSettingsUI = () => {
    if ($('set-cam')) $('set-cam').textContent = `📷 カメラ: ${CAM_NAMES[S.camMode]}`;
    if ($('set-mute')) $('set-mute').textContent = S.mute ? '🔇 サウンド: オフ' : '🔊 サウンド: オン';
    if ($('set-course-select')) {
      $('set-course-select').style.display = (playMode === 'race' && !race.onlineMode) ? '' : 'none';
    }
    if ($('set-title')) {
      $('set-title').textContent = race.onlineMode ? '🚪 オンライン退出' : '🏠 タイトルへ戻る';
    }
    const cMode = commentary.getMode();
    document.querySelectorAll('#set-comm-switch .set-seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.comm === cMode);
    });
    document.querySelectorAll('#set-mode-switch .set-seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === ctrlMode);
    });
  };

  const openSettings = () => {
    if (screenState !== 'playing' || (playMode === 'race' && race.state === 'OPENING')) return;
    settingsOpen = true;
    clearTouchInputs();
    syncSettingsUI();
    if ($('settings-modal')) $('settings-modal').style.display = 'flex';
  };

  const closeSettings = () => {
    settingsOpen = false;
    if ($('settings-modal')) $('settings-modal').style.display = 'none';
  };

  const cycleCam = () => {
    S.camMode = (S.camMode + 1) % 3;
    $('camname').textContent = CAM_NAMES[S.camMode];
    syncSettingsUI();
  };
  const toggleMute = () => {
    S.mute = !S.mute;
    if (audio.master) audio.master.gain.value = S.mute ? 0 : 0.5;
    syncSettingsUI();
  };
  const clearTouchInputs = () => {
    clearTouchFns.forEach((fn) => fn());
    itemUsePending = false;
    resetTourDrag();
    releaseCamOrbit();
  };
  const clearAllInputs = () => {
    for (const k in keys) keys[k] = false;
    clearTouchInputs();
  };

  function updateTourSteer(clientX) {
    let dx = clientX - tourInput.anchorX;
    if (Math.abs(dx) > TOUR_CFG.maxAnchorOffsetPx) {
      tourInput.anchorX = clientX - Math.sign(dx) * TOUR_CFG.maxAnchorOffsetPx;
      dx = clientX - tourInput.anchorX;
    }
    const adx = Math.abs(dx);
    if (adx <= TOUR_CFG.deadzonePx) {
      tourInput.steer = 0;
    } else {
      const t = clamp((adx - TOUR_CFG.deadzonePx) / (TOUR_CFG.fullSteerPx - TOUR_CFG.deadzonePx), 0, 1);
      tourInput.steer = Math.sign(dx) * Math.pow(t, TOUR_CFG.steerExponent);
    }
  }

  function updateControlTexts() {
    const desk = document.querySelector('#start .keys-desktop');
    const mob = document.querySelector('#start .keys-mobile');
    if (ctrlMode === 'tour') {
      if (desk) desk.innerHTML = '自動アクセル（<kbd>S</kbd>/▼でブレーキ・後退）<br>画面ドラッグ または <kbd>A</kbd><kbd>D</kbd>/◀▶：ハンドル　<kbd>Space</kbd>：ドリフト<br><kbd>Shift</kbd>/<kbd>L</kbd>：アイテム　<kbd>C</kbd>：視点　<kbd>R</kbd>：復帰　<kbd>H</kbd>：ホーン';
      if (mob) mob.innerHTML = '画面を左右にドラッグ：ハンドル（長めで自動ドリフト）<br>自動アクセルで前進　右下 ▼：ブレーキ／後退<br>左下 ITEM：アイテム使用　右上 ⚙：設定（カメラ・復帰・操作切替）';
    } else {
      if (desk) desk.innerHTML = '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 矢印：運転　<kbd>Space</kbd>：ドリフト（解放でミニターボ）<br><kbd>Shift</kbd>/<kbd>L</kbd>：アイテム　<kbd>C</kbd>：視点　<kbd>R</kbd>：復帰　<kbd>H</kbd>：ホーン　<kbd>M</kbd>：音';
      if (mob) mob.innerHTML = '左下 ◀ ▶：ハンドル　右下 ▲：アクセル　▼：ブレーキ<br>DRIFT：ドリフト　ITEM枠タップ：アイテム使用<br>右上 ⚙：設定（カメラ・復帰・ホーン・実況・操作切替）';
    }
    if ($('item-key')) {
      $('item-key').innerHTML = isTouchDevice() ? 'タップで使用' : '<kbd>Shift</kbd>/<kbd>L</kbd>';
    }
  }

  function applyPlayMode(mode) {
    playMode = mode === 'freedrive' ? 'freedrive' : 'race';
    S.playMode = playMode;
    document.body.classList.toggle('play-race', playMode === 'race');
    document.body.classList.toggle('play-freedrive', playMode === 'freedrive');
    updateControlTexts();
  }

  function applyCtrlMode(mode, save = true) {
    ctrlMode = mode === 'tour' ? 'tour' : 'button';
    S.ctrlMode = ctrlMode;
    if (save) {
      try { localStorage.setItem(MODE_KEY, ctrlMode); } catch {}
    }
    document.body.classList.toggle('mode-tour', ctrlMode === 'tour');
    clearTouchInputs();
    document.querySelectorAll('#mode-switch .mode-opt').forEach((btn) => {
      const on = btn.dataset.mode === ctrlMode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    syncSettingsUI();
    updateControlTexts();
  }

  function bindHoldButton(id, key) {
    const el = $(id);
    if (!el) return;
    const touches = new Set();
    let mouseDown = false;
    const sync = () => {
      const on = touches.size > 0 || mouseDown;
      touchInput[key] = on;
      el.classList.toggle('active', on);
    };
    el.addEventListener('touchstart', (e) => {
      e.preventDefault(); e.stopPropagation(); resumeAudio();
      for (const t of e.changedTouches) touches.add(t.identifier);
      sync();
    }, { passive: false });
    const endTouch = (e) => {
      e.preventDefault(); e.stopPropagation();
      for (const t of e.changedTouches) touches.delete(t.identifier);
      sync();
    };
    el.addEventListener('touchend', endTouch, { passive: false });
    el.addEventListener('touchcancel', endTouch, { passive: false });
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation(); resumeAudio();
      mouseDown = true; sync();
    });
    const endMouse = () => { if (mouseDown) { mouseDown = false; sync(); } };
    el.addEventListener('mouseup', endMouse);
    el.addEventListener('mouseleave', endMouse);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    clearTouchFns.push(() => { touches.clear(); mouseDown = false; sync(); });
  }

  function bindTap(el, fn, stopProp = false) {
    if (!el) return;
    let lastTouchAt = 0;
    el.addEventListener('touchstart', (e) => {
      e.preventDefault(); if (stopProp) e.stopPropagation(); resumeAudio();
    }, { passive: false });
    el.addEventListener('touchend', (e) => {
      e.preventDefault(); if (stopProp) e.stopPropagation();
      lastTouchAt = performance.now(); resumeAudio(); fn(e);
    }, { passive: false });
    el.addEventListener('click', (e) => {
      if (stopProp) e.stopPropagation();
      if (performance.now() - lastTouchAt < 400) return;
      resumeAudio(); fn(e);
    });
  }

  // ---------- 実況 UI 同期（最大2件・一定時間で自動消去・見切れなし） ----------
  function renderCommentaryFeed() {
    const wrapEl = $('commentary-feed-wrap');
    const linesEl = $('commentary-lines');
    if (!linesEl) return;
    linesEl.innerHTML = '';
    if (commentary.getMode() === COMMENTARY_MODES.OFF || playMode !== 'race') {
      if (wrapEl) wrapEl.classList.add('comm-empty');
      return;
    }

    const visible = commentary.getVisibleFeed().slice(-2);
    if (wrapEl) wrapEl.classList.toggle('comm-empty', visible.length === 0);
    const total = visible.length;
    visible.forEach((entry, idx) => {
      const age = Math.min(1, total - 1 - idx);
      const div = document.createElement('div');
      div.className = `comm-line age-${age} ex-${entry.excitement || 'normal'}`;
      const inner = document.createElement('div');
      inner.className = 'comm-text';
      const tag = document.createElement('span');
      tag.className = `comm-tag ${entry.speaker === SPEAKERS.COMMENTATOR ? 'commentator' : ''}`;
      tag.textContent = entry.speaker === SPEAKERS.COMMENTATOR ? '👓解説' : '🎙️実況';
      inner.appendChild(tag);
      inner.appendChild(document.createTextNode(entry.text));
      div.appendChild(inner);
      linesEl.appendChild(div);
    });

    // 画面高の25%を超えないよう、2件表示時のみ古い1件を外す（全文表示は絶対に切らない）
    if (wrapEl && linesEl.children.length > 1) {
      const maxH = window.innerHeight * 0.25;
      if (wrapEl.getBoundingClientRect().height > maxH && linesEl.firstElementChild) {
        linesEl.firstElementChild.remove();
      }
    }
  }

  function syncCommentaryUI() {
    const mode = commentary.getMode();
    const statusLabels = {
      [COMMENTARY_MODES.TEXT]: 'テキスト実況',
      [COMMENTARY_MODES.VOICE]: 'テキスト＋音声',
      [COMMENTARY_MODES.OFF]: 'オフ',
    };
    if ($('commentary-status-text')) {
      $('commentary-status-text').textContent = statusLabels[mode] || 'テキスト実況';
    }
    if ($('commentary-feed-wrap')) {
      $('commentary-feed-wrap').classList.toggle('comm-hidden', mode === COMMENTARY_MODES.OFF || playMode !== 'race');
    }
    document.querySelectorAll('#cs-comm-switch .comm-opt').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.comm === mode);
    });
    document.querySelectorAll('#ol-comm-switch .set-seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.comm === mode);
    });
    syncSettingsUI();
  }

  // ---------- オンライン対戦（P2P） ----------
  const racerLabelEls = [];
  const tmpLabelVec = new THREE.Vector3();
  if ($('racer-name-labels')) {
    for (let i = 0; i < RACER_CONFIGS.length; i++) {
      const el = document.createElement('div');
      el.className = 'racer-name-tag';
      el.innerHTML = `<span class="racer-name-dot"></span><span class="racer-name-text"></span>`;
      $('racer-name-labels').appendChild(el);
      racerLabelEls.push(el);
    }
  }

  function hideRacerNameLabels() {
    for (const el of racerLabelEls) el.style.display = 'none';
  }

  function updateRacerNameLabels() {
    if (
      playMode !== 'race' ||
      screenState !== 'playing' ||
      !race.onlineMode ||
      (race.state !== 'COUNTDOWN' && race.state !== 'RACING' && race.state !== 'FINISHED')
    ) {
      hideRacerNameLabels();
      return;
    }
    const vw = innerWidth, vh = innerHeight;
    race.racers.forEach((r, idx) => {
      const el = racerLabelEls[idx];
      if (!el) return;
      const show = (!r.isAI || r.disconnected) && r !== race.player;
      if (!show) {
        el.style.display = 'none';
        return;
      }
      tmpLabelVec.set(r.x, r.y + 2.95, r.z);
      const dist = camera.position.distanceTo(tmpLabelVec);
      tmpLabelVec.project(camera);
      if (tmpLabelVec.z < -1 || tmpLabelVec.z > 1 || dist > 165) {
        el.style.display = 'none';
        return;
      }
      const sx = (tmpLabelVec.x * 0.5 + 0.5) * vw;
      const sy = (-tmpLabelVec.y * 0.5 + 0.5) * vh;
      if (sx < -40 || sx > vw + 40 || sy < 10 || sy > vh + 20) {
        el.style.display = 'none';
        return;
      }
      const dot = el.querySelector('.racer-name-dot');
      const txt = el.querySelector('.racer-name-text');
      if (dot) dot.style.backgroundColor = r.primary || '#4fd1ff';
      if (txt) txt.textContent = r.name;
      el.style.left = `${sx.toFixed(1)}px`;
      el.style.top = `${sy.toFixed(1)}px`;
      el.style.display = 'inline-flex';
    });
  }

  function showOnlineRaceBanner(msg, autoClearMs = 4500) {
    const el = $('online-race-banner');
    if (!el) return;
    if (onlineBannerTimer) {
      clearTimeout(onlineBannerTimer);
      onlineBannerTimer = null;
    }
    if (!msg) {
      el.style.display = 'none';
      return;
    }
    el.textContent = msg;
    el.style.display = 'block';
    if (autoClearMs > 0) {
      onlineBannerTimer = setTimeout(() => {
        el.style.display = 'none';
      }, autoClearMs);
    }
  }

  function setOnlineBanner(statusMsg = '', errorMsg = '') {
    const stEl = $('online-status-banner');
    const erEl = $('online-error-banner');
    if (stEl) {
      stEl.textContent = statusMsg;
      stEl.style.display = statusMsg ? 'block' : 'none';
    }
    if (erEl) {
      erEl.textContent = errorMsg;
      erEl.style.display = errorMsg ? 'block' : 'none';
    }
  }

  function setOnlineButtonsBusy(busy) {
    onlineBusy = busy;
    if ($('btn-create-room')) $('btn-create-room').disabled = busy;
    if ($('btn-join-room')) $('btn-join-room').disabled = busy;
  }

  function renderOnlineLobby(lobby) {
    if (!lobby) return;
    onlineView = 'lobby';
    if ($('online-entry-view')) $('online-entry-view').style.display = 'none';
    if ($('online-lobby-view')) $('online-lobby-view').style.display = 'block';
    if ($('ol-title')) $('ol-title').textContent = lobby.role === 'host' ? '🌐 ロビー（ホスト）' : '🌐 ロビー（参加中）';
    if ($('btn-online-back')) $('btn-online-back').textContent = '🚪 ルーム退出';
    if ($('lobby-room-code')) $('lobby-room-code').textContent = lobby.roomCode || '------';

    const badge = $('lobby-conn-badge');
    if (badge) {
      const count = (lobby.players || []).length;
      badge.textContent = `🟢 接続OK (${count}/6人)`;
      badge.classList.remove('warn');
    }

    const myEntry = (lobby.players || []).find((p) => p.slot === lobby.mySlot);
    if ($('lobby-name-input') && document.activeElement !== $('lobby-name-input') && myEntry) {
      $('lobby-name-input').value = myEntry.name;
    }

    const listEl = $('lobby-players');
    if (listEl) {
      const bySlot = new Map((lobby.players || []).map((p) => [p.slot, p]));
      listEl.innerHTML = '';
      for (let i = 0; i < RACER_CONFIGS.length; i++) {
        const cfg = RACER_CONFIGS[i];
        const p = bySlot.get(i);
        const row = document.createElement('div');
        const isMe = p && p.slot === lobby.mySlot;
        row.className = `ol-player-row ${isMe ? 'is-me' : ''} ${!p ? 'is-ai' : ''}`;
        const tags = [];
        if (p?.isHost) tags.push('<span class="ol-tag host">👑 ホスト</span>');
        if (isMe) tags.push('<span class="ol-tag">あなた</span>');
        if (!p) tags.push('<span class="ol-tag">AI補充</span>');
        row.innerHTML = `
          <span class="ol-color-dot" style="background:${cfg.primary}"></span>
          <span class="ol-player-name">${i + 1}. ${p ? p.name : cfg.name}</span>
          ${tags.join('')}
        `;
        listEl.appendChild(row);
      }
    }

    const isHost = lobby.role === 'host';
    selectedCourseId = G.getCourse(lobby.courseId || selectedCourseId).id;
    const cObj = G.getCourse(selectedCourseId);
    if ($('lobby-course-host')) {
      $('lobby-course-host').style.display = isHost ? 'grid' : 'none';
      if (isHost) {
        $('lobby-course-host').innerHTML = '';
        G.COURSE_LIST.forEach((c) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `ol-course-btn ${c.id === selectedCourseId ? 'active' : ''}`;
          b.dataset.olCourse = c.id;
          b.innerHTML = `<span class="oc-n">${c.name}</span><span class="oc-m">${(c.length / 1000).toFixed(1)}km • ${c.laps}周</span>`;
          bindTap(b, () => online.setCourse(c.id), true);
          $('lobby-course-host').appendChild(b);
        });
      }
    }
    if ($('lobby-course-guest')) {
      $('lobby-course-guest').style.display = isHost ? 'none' : 'block';
      $('lobby-course-guest').textContent = `${cObj.name}（${(cObj.length / 1000).toFixed(1)}km • ${cObj.laps}周）`;
    }
    if ($('btn-online-start-race')) $('btn-online-start-race').style.display = isHost ? '' : 'none';
    if ($('lobby-guest-wait')) $('lobby-guest-wait').style.display = isHost ? 'none' : 'block';
  }

  function handleOnlineGameEvent(msg) {
    if (!msg || !race.onlineMode) return;
    const mySlot = online.mySlot;
    const isMine = msg.slot === mySlot;
    const kind = msg.kind;
    if (kind === 'item_box') {
      if (isMine) audioProxy.itemBox();
    } else if (kind === 'item_get') {
      if (isMine) audioProxy.itemGet();
    } else if (kind === 'horn') {
      playHorn(false);
    } else if (kind === 'race_start') {
      commentary.notifyEvent('race_start', { rocketStart: Boolean(msg.rocketStart) }, race);
    } else if (kind === 'item_use') {
      const it = msg.item;
      if (it === 'salt') audioProxy.boost();
      else if (it === 'bream') audioProxy.star();
      else if (it === 'milk') audioProxy.giant();
      else if (it === 'yamakasa') audioProxy.yamakasa();
      else if (it === 'squid') audioProxy.squidInk();
      else if (it === 'pork') audioProxy.porkDash();
      else if (it === 'charcoal') audioProxy.charcoalSizzle();
      else if (it === 'meoto') audioProxy.rockThud();
      else if (it === 'vege') audioProxy.vegeCrunch();
      else audioProxy.throw();
      commentary.notifyEvent('item_use', { ...msg, isPlayer: isMine }, race);
    } else if (kind === 'item_hit') {
      audioProxy.hit();
      commentary.notifyEvent(
        'item_hit',
        {
          ...msg,
          targetIsPlayer: msg.targetId === race.player?.id,
          attackerIsPlayer: msg.attackerId === race.player?.id,
        },
        race
      );
    } else if (kind === 'item_miss') {
      commentary.notifyEvent('item_miss', { ...msg, isPlayer: msg.racerId === race.player?.id }, race);
    } else if (kind === 'crash') {
      audioProxy.thump(8);
      if (msg.targetId === race.player?.id) {
        commentary.notifyEvent('crash', { ...msg, targetIsPlayer: true }, race);
      }
    } else if (kind === 'lap_complete') {
      if (isMine) {
        audioProxy.lap(Boolean(msg.isFinalLap));
        commentary.notifyEvent('lap_complete', { ...msg, isPlayer: true }, race);
      }
    } else if (kind === 'race_finish') {
      if (isMine) {
        audioProxy.cheer();
        commentary.notifyEvent('race_finish', { ...msg, isPlayer: true }, race);
      }
    }
  }

  function showOnlineResultScreen(standings) {
    const rows = Array.isArray(standings) ? standings : [];
    const course = race.course || G.getCourse(selectedCourseId);
    const myRow = rows.find((r) => r.slot === online.mySlot) || rows[0];
    const headline = myRow?.rank === 1 ? '🏆 優勝！ 1位フィニッシュ！' : `🏁 FINISH! ${myRow?.rank || '-'}位`;

    const rowsHtml = rows.map((r) => {
      let timeText;
      if (r.isEstimated) {
        timeText = `約${fmt(r.finishTime)}`;
      } else {
        const diff = r.rank === 1 ? '' : ` (+${Number(r.diff || 0).toFixed(1)}s)`;
        timeText = `${fmt(r.finishTime)}${diff}`;
      }
      const aiBadge = r.isAI ? ' [AI]' : '';
      return `
        <div class="res-row ${r.slot === online.mySlot ? 'player-row' : ''}">
          <span class="res-rank">${r.rank}位</span>
          <span class="res-name">${r.name}${aiBadge}</span>
          <span class="res-time">${timeText}</span>
        </div>
      `;
    }).join('');

    const isHost = online.role === 'host';
    $('clear').innerHTML = `
      <h1>${headline}</h1>
      <p class="sub-res">🌐 オンライン対戦 • ${course.name}（${course.laps}周）</p>
      <p class="big">タイム ${fmt(myRow?.finishTime || race.raceTime)}</p>
      <div class="res-table">${rowsHtml}</div>
      <div class="clear-actions">
        ${isHost
          ? '<button id="btn-online-rematch" class="retry-btn" type="button">🔄 もう一度対戦（再戦）</button><button id="btn-online-back-lobby" class="course-btn" type="button">🏠 ロビーに戻る</button>'
          : '<button id="btn-online-back-lobby" class="retry-btn" type="button">🏠 ロビーに戻る</button><button id="btn-online-leave-res" class="course-btn" type="button">🚪 退出する</button>'}
      </div>
      ${!isHost ? '<p class="sub-res" style="margin-top:8px;opacity:.8">ホストが再戦を選ぶと自動で開始します</p>' : ''}
    `;
    if (isHost) {
      bindTap($('btn-online-rematch'), () => hostStartOnlineRace(), true);
      bindTap($('btn-online-back-lobby'), () => { online.hostReturnToLobby(); returnToOnlineLobby(); }, true);
    } else {
      bindTap($('btn-online-back-lobby'), () => returnToOnlineLobby(), true);
      bindTap($('btn-online-leave-res'), () => leaveOnlineToTitle(), true);
    }
    $('clear').style.display = 'flex';
    syncCamPadUI();
  }

  function beginOnlineRaceRun(courseId, slots, mySlot, mode, countdownTimer = 3.8) {
    applyPlayMode('race');
    selectedCourseId = G.getCourse(courseId).id;
    screenState = 'playing';
    S.started = true;
    S.finished = false;
    closeSettings();
    clearAllInputs();
    showOnlineRaceBanner('');
    $('start').style.display = 'none';
    $('course-select').style.display = 'none';
    $('online-screen').style.display = 'none';
    $('online-dc-modal').style.display = 'none';
    $('opening-overlay').style.display = 'none';
    $('clear').style.display = 'none';
    $('hud').style.display = 'block';
    car.visible = false;
    race.setVisible(true);
    race.loadCourse(selectedCourseId, world, 'countdown');
    race.configureOnlineRacers(slots, mySlot, mode);
    if (Number.isFinite(countdownTimer)) race.countdownTimer = countdownTimer;
    race.syncGateLights(world, race.countdownTimer);
    camH = race.player.h;
    const pose = getChaseCameraPose({ x: race.player.x, y: race.player.y, z: race.player.z, h: race.player.h, speed: 0, pitch: 0 }, innerHeight > innerWidth);
    camPos.copy(pose.desired);
    camLook.copy(pose.look);
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
    initAudio();
    commentary.startRace(race, { fromUserGesture: true });
    renderCommentaryFeed();
    syncCommentaryUI();
    updateHud();
    syncCamPadUI();

    online.startSyncLoop(() => {
      if (online.role === 'host') return race.buildHostSyncSnapshot(world);
      if (online.role === 'guest') return race.buildLocalClientPacket();
      return null;
    });
  }

  function hostStartOnlineRace() {
    if (online.role !== 'host') return;
    const cd = 3.8;
    online.hostStartRace(cd);
    beginOnlineRaceRun(online.courseId, online.slots, 0, 'host', cd);
  }

  function returnToOnlineLobby() {
    online.stopSyncLoop();
    race.clearOnlineMode();
    showOnlineRaceBanner('');
    hideRacerNameLabels();
    silenceEngine();
    clearAllInputs();
    S.started = false;
    S.finished = false;
    screenState = 'online';
    $('hud').style.display = 'none';
    $('clear').style.display = 'none';
    $('opening-overlay').style.display = 'none';
    $('online-screen').style.display = 'flex';
    startAttractMode();
    renderOnlineLobby({
      role: online.role,
      roomCode: online.roomCode,
      mySlot: online.mySlot,
      courseId: online.courseId,
      players: online.slots,
    });
  }

  const online = new OnlineManager({
    onStatusChange: (st, msg) => {
      if (st === ONLINE_STATUS.LOADING_LIB || st === ONLINE_STATUS.CONNECTING) {
        setOnlineBanner(msg || '接続中…', '');
      } else if (st === ONLINE_STATUS.LOBBY) {
        setOnlineBanner('', '');
        setOnlineButtonsBusy(false);
      } else if (st === ONLINE_STATUS.ERROR) {
        setOnlineBanner('', '');
        setOnlineButtonsBusy(false);
      } else if (st === ONLINE_STATUS.IDLE) {
        setOnlineButtonsBusy(false);
      }
      if ($('lobby-conn-badge') && st === ONLINE_STATUS.CONNECTING) {
        $('lobby-conn-badge').textContent = `🟡 ${msg || '再接続中…'}`;
        $('lobby-conn-badge').classList.add('warn');
      }
    },
    onError: (_code, msg) => {
      setOnlineBanner('', msg);
      setOnlineButtonsBusy(false);
    },
    onLobbyUpdate: (lobby) => {
      renderOnlineLobby(lobby);
    },
    onRaceStart: (msg) => {
      beginOnlineRaceRun(msg.courseId, msg.slots, online.mySlot, 'guest', msg.countdownTimer);
    },
    onClientState: (slot, msg) => {
      race.applyClientState(slot, msg);
    },
    onClientUseItem: (slot, backwards) => {
      const r = race.racers[slot];
      if (r && !r.isAI) race.useItem(r, backwards);
    },
    onStateSync: (snap) => {
      race.applyHostSyncSnapshot(snap, world);
      if (race.player?.finished && race.state === 'RACING') {
        showOnlineRaceBanner('🏁 FINISH! 他のプレイヤーを待っています…', 0);
      }
    },
    onGameEvent: (msg) => {
      handleOnlineGameEvent(msg);
    },
    onEffectApply: (msg) => {
      race.applyOnlineEffect(msg);
    },
    onPlayerDisconnectedInRace: (slot, name) => {
      race.convertRacerToAI(slot, name);
      showOnlineRaceBanner(`⚠ ${name} が切断したため AI 操作に切り替わりました`, 4500);
    },
    onRaceOver: (msg) => {
      race.state = 'FINISHED';
      race.finalStandings = msg.standings;
      race.resultShown = true;
      S.finished = true;
      showOnlineRaceBanner('');
      setTimeout(() => {
        if (playMode === 'race' && screenState === 'playing' && race.state === 'FINISHED') {
          showOnlineResultScreen(msg.standings);
        }
      }, 900);
    },
    onReturnToLobby: () => {
      returnToOnlineLobby();
    },
    onHostDisconnected: (msg) => {
      online.stopSyncLoop();
      race.clearOnlineMode();
      hideRacerNameLabels();
      showOnlineRaceBanner('');
      silenceEngine();
      clearAllInputs();
      S.started = false;
      $('hud').style.display = 'none';
      $('clear').style.display = 'none';
      $('online-screen').style.display = 'none';
      if ($('online-dc-msg')) $('online-dc-msg').textContent = msg || 'ホストが切断したためロビーを解散しました。';
      if ($('online-dc-modal')) $('online-dc-modal').style.display = 'flex';
    },
  });

  race.setOnlineCallbacks({
    onBroadcastEvent: (kind, detail) => {
      online.broadcast({ type: 'GAME_EVENT', kind, ...(detail || {}) });
    },
    onEffectApply: (slot, patch) => {
      online.sendToSlot(slot, { type: 'EFFECT_APPLY', ...(patch || {}) });
    },
    onGuestRequestUseItem: (backwards) => {
      online.sendToHost({ type: 'USE_ITEM', backwards: Boolean(backwards) });
    },
    onHostRaceOver: (standings) => {
      online.hostFinishRace(standings);
      race.resultShown = true;
      S.finished = true;
      showOnlineRaceBanner('');
      setTimeout(() => {
        if (playMode === 'race' && screenState === 'playing' && race.state === 'FINISHED') {
          showOnlineResultScreen(standings);
        }
      }, 900);
    },
  });

  function openOnlineScreen() {
    applyPlayMode('race');
    screenState = 'online';
    onlineView = 'entry';
    S.started = false;
    S.finished = false;
    closeSettings();
    silenceEngine();
    clearAllInputs();
    setOnlineBanner('', '');
    setOnlineButtonsBusy(false);
    $('start').style.display = 'none';
    $('course-select').style.display = 'none';
    $('opening-overlay').style.display = 'none';
    $('hud').style.display = 'none';
    $('clear').style.display = 'none';
    $('online-dc-modal').style.display = 'none';
    $('online-entry-view').style.display = 'block';
    $('online-lobby-view').style.display = 'none';
    $('ol-title').textContent = '🌐 オンライン対戦';
    $('btn-online-back').textContent = '← タイトルへ';
    try {
      const savedName = localStorage.getItem(ONLINE_NAME_KEY);
      if (savedName && $('online-name-input') && !$('online-name-input').value) {
        $('online-name-input').value = savedName;
      }
    } catch {}
    $('online-screen').style.display = 'flex';
    syncCommentaryUI();
    syncCamPadUI();
  }

  function leaveOnlineToTitle() {
    online.stopSyncLoop();
    online.disconnect('leave');
    race.clearOnlineMode();
    hideRacerNameLabels();
    showOnlineRaceBanner('');
    if ($('online-dc-modal')) $('online-dc-modal').style.display = 'none';
    backToTitle();
  }

  // ---------- コース選択UI構築 ----------
  function renderCourseCards() {
    const container = $('course-cards');
    if (!container) return;
    container.innerHTML = '';
    G.COURSE_LIST.forEach((c, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `course-card ${c.id === selectedCourseId ? 'active' : ''}`;
      btn.dataset.course = c.id;
      let bestStr = '';
      try {
        const b = parseFloat(localStorage.getItem(`itoshima-race-best-${c.id}`) || '0');
        if (b > 0 && Number.isFinite(b)) bestStr = `ベスト: ${fmt(b)}`;
      } catch {}
      btn.innerHTML = `
        <span class="cc-badge">${c.badge}</span>
        <div class="cc-name">${idx + 1}. ${c.name}</div>
        <div class="cc-info">${(c.length / 1000).toFixed(1)}km • ${c.laps}周</div>
        <div class="cc-desc">${c.desc}</div>
        ${bestStr ? `<div class="cc-best">${bestStr}</div>` : ''}
      `;
      bindTap(btn, () => selectCourse(c.id), true);
      container.appendChild(btn);
    });
    updateCourseSummary();
  }

  function updateCourseSummary() {
    const c = G.getCourse(selectedCourseId);
    if ($('course-summary') && c) {
      $('course-summary').textContent = `${c.name}（${(c.length / 1000).toFixed(1)}km × ${c.laps}周）— ${c.desc}`;
    }
  }

  function selectCourse(courseId) {
    const c = G.getCourse(courseId);
    if (!c) return;
    selectedCourseId = c.id;
    document.querySelectorAll('#course-cards .course-card').forEach((el) => {
      el.classList.toggle('active', el.dataset.course === selectedCourseId);
    });
    updateCourseSummary();
    if (screenState === 'course_select') {
      race.loadCourse(selectedCourseId, world, false);
      race.setVisible(true);
      car.visible = false;
      camH = race.player.h;
    }
  }

  function cycleCourse(delta) {
    const list = G.COURSE_LIST.map((c) => c.id);
    const idx = list.indexOf(selectedCourseId);
    selectCourse(list[(idx + delta + list.length) % list.length]);
  }

  function startAttractMode() {
    car.visible = false;
    race.startAttract(selectedCourseId, world);
    camH = race.player.h;
    const fx = Math.sin(race.player.h), fz = Math.cos(race.player.h);
    camPos.set(race.player.x - fx * 10.5, race.player.y + 4.8, race.player.z - fz * 10.5);
    camLook.set(race.player.x + fx * 6, race.player.y + 1.4, race.player.z + fz * 6);
  }

  function openCourseSelect() {
    applyPlayMode('race');
    screenState = 'course_select';
    S.started = false;
    S.finished = false;
    closeSettings();
    silenceEngine();
    clearAllInputs();
    $('start').style.display = 'none';
    if ($('online-screen')) $('online-screen').style.display = 'none';
    $('opening-overlay').style.display = 'none';
    $('hud').style.display = 'none';
    $('clear').style.display = 'none';
    $('course-select').style.display = 'flex';
    renderCourseCards();
    selectCourse(selectedCourseId);
    syncCommentaryUI();
    syncCamPadUI();
  }

  function backToTitle() {
    online.stopSyncLoop();
    if (online.role) online.disconnect('back_title');
    race.clearOnlineMode();
    hideRacerNameLabels();
    showOnlineRaceBanner('');
    screenState = 'title';
    S.started = false;
    S.finished = false;
    closeSettings();
    silenceEngine();
    clearAllInputs();
    $('course-select').style.display = 'none';
    if ($('online-screen')) $('online-screen').style.display = 'none';
    if ($('online-dc-modal')) $('online-dc-modal').style.display = 'none';
    $('opening-overlay').style.display = 'none';
    $('hud').style.display = 'none';
    $('clear').style.display = 'none';
    $('start').style.display = 'flex';
    startAttractMode();
    updateControlTexts();
    syncCamPadUI();
  }

  function finishOpeningToCountdown() {
    $('opening-overlay').style.display = 'none';
    $('hud').style.display = 'block';
    const active = getActiveCarState();
    camH = active.h;
    const pose = getChaseCameraPose(active, innerHeight > innerWidth);
    camPos.copy(pose.desired);
    camLook.copy(pose.look);
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
    updateHud();
    syncCamPadUI();
  }

  function skipOpening() {
    if (screenState !== 'playing' || playMode !== 'race' || race.state !== 'OPENING') return false;
    race.skipOpening(world);
    finishOpeningToCountdown();
    return true;
  }

  function startRace(courseId = selectedCourseId) {
    applyPlayMode('race');
    selectedCourseId = G.getCourse(courseId).id;
    screenState = 'playing';
    S.started = true;
    S.finished = false;
    closeSettings();
    clearAllInputs();
    $('start').style.display = 'none';
    $('course-select').style.display = 'none';
    $('clear').style.display = 'none';
    $('hud').style.display = 'none';
    const c = G.getCourse(selectedCourseId);
    if ($('opening-badge')) $('opening-badge').textContent = c.badge;
    if ($('opening-title')) $('opening-title').textContent = c.name;
    if ($('opening-sub')) $('opening-sub').textContent = `${(c.length / 1000).toFixed(1)}km • ${c.laps}周 — まもなくスタート！`;
    $('opening-overlay').style.display = 'flex';
    car.visible = false;
    race.setVisible(true);
    race.loadCourse(selectedCourseId, world, 'opening');
    camH = race.player.h;
    const op0 = getOpeningPose(0);
    camPos.copy(op0.pos);
    camLook.copy(op0.look);
    initAudio();
    commentary.startRace(race, { fromUserGesture: true });
    renderCommentaryFeed();
    syncCommentaryUI();
    syncCamPadUI();
  }

  function startFreeDrive() {
    applyPlayMode('freedrive');
    screenState = 'playing';
    S.started = true;
    S.finished = false;
    S.stamps = 0;
    S.time = 0;
    closeSettings();
    clearAllInputs();
    world.spots.forEach((s, i) => {
      s.collected = false;
      if ($('st' + i)) $('st' + i).classList.remove('got');
    });
    race.state = 'IDLE';
    race.setVisible(false);
    world.setCourseMode(null);
    car.visible = true;
    respawn(true);
    $('start').style.display = 'none';
    $('course-select').style.display = 'none';
    $('opening-overlay').style.display = 'none';
    $('clear').style.display = 'none';
    $('hud').style.display = 'block';
    initAudio();
    syncCommentaryUI();
    syncCamPadUI();
  }

  // ---------- ボタンバインド ----------
  bindHoldButton('btn-left', 'left');
  bindHoldButton('btn-right', 'right');
  bindHoldButton('btn-gas', 'gas');
  bindHoldButton('btn-brake', 'brake');
  bindHoldButton('btn-hb', 'hb');
  bindTap($('btn-settings'), () => {
    if (settingsOpen) closeSettings();
    else openSettings();
  }, true);
  bindTap($('settings-close'), () => closeSettings(), true);
  bindTap($('settings-modal'), (e) => {
    if (e && e.target === $('settings-modal')) closeSettings();
  }, true);
  bindTap($('set-respawn'), () => { respawn(false); closeSettings(); }, true);
  bindTap($('set-cam'), () => cycleCam(), true);
  bindTap($('set-horn'), () => playHorn(), true);
  bindTap($('set-mute'), () => toggleMute(), true);
  document.querySelectorAll('#set-comm-switch .set-seg-btn').forEach((btn) => {
    bindTap(btn, () => {
      commentary.setMode(btn.dataset.comm, { fromUserGesture: true });
      syncCommentaryUI();
      renderCommentaryFeed();
    }, true);
  });
  document.querySelectorAll('#set-mode-switch .set-seg-btn').forEach((btn) => {
    bindTap(btn, () => applyCtrlMode(btn.dataset.mode), true);
  });
  bindTap($('set-course-select'), () => openCourseSelect(), true);
  bindTap($('set-title'), () => leaveOnlineToTitle(), true);

  bindTap($('item-slot'), () => {
    if (S.started && playMode === 'race' && race.state === 'RACING') {
      itemUsePending = true;
    }
  }, true);
  bindTap($('opening-overlay'), () => skipOpening(), true);
  bindTap($('btn-skip-opening'), () => skipOpening(), true);
  bindTap($('btn-back-title'), () => backToTitle(), true);
  bindTap($('btn-start-race'), () => startRace(selectedCourseId), true);
  bindTap($('btn-start-primary'), () => openCourseSelect(), true);
  bindTap($('btn-start-online'), () => openOnlineScreen(), true);
  bindTap($('btn-start-freedrive'), () => startFreeDrive(), true);

  bindTap($('btn-online-back'), () => leaveOnlineToTitle(), true);
  bindTap($('btn-dc-title'), () => leaveOnlineToTitle(), true);
  bindTap($('btn-create-room'), () => {
    if (onlineBusy) return;
    setOnlineBanner('', '');
    setOnlineButtonsBusy(true);
    const name = $('online-name-input')?.value || '';
    try { if (name.trim()) localStorage.setItem(ONLINE_NAME_KEY, name.trim()); } catch {}
    online.createRoom({ playerName: name, courseId: selectedCourseId });
  }, true);
  bindTap($('btn-join-room'), () => {
    if (onlineBusy) return;
    setOnlineBanner('', '');
    const code = $('online-code-input')?.value || '';
    const name = $('online-name-input')?.value || '';
    try { if (name.trim()) localStorage.setItem(ONLINE_NAME_KEY, name.trim()); } catch {}
    setOnlineButtonsBusy(true);
    online.joinRoom(code, { playerName: name });
  }, true);
  if ($('online-code-input')) {
    $('online-code-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('btn-join-room')?.click();
    });
  }
  bindTap($('btn-copy-code'), () => {
    const code = online.roomCode;
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    const btn = $('btn-copy-code');
    if (btn) {
      btn.textContent = '✓ コピー済';
      setTimeout(() => { btn.textContent = '📋 コピー'; }, 1400);
    }
  }, true);
  bindTap($('btn-lobby-rename'), () => {
    const val = $('lobby-name-input')?.value || '';
    const next = online.setMyName(val);
    if ($('lobby-name-input')) $('lobby-name-input').value = next;
    try { localStorage.setItem(ONLINE_NAME_KEY, next); } catch {}
  }, true);
  bindTap($('btn-online-start-race'), () => hostStartOnlineRace(), true);
  document.querySelectorAll('#ol-comm-switch .set-seg-btn').forEach((btn) => {
    bindTap(btn, () => {
      commentary.setMode(btn.dataset.comm, { fromUserGesture: true });
      syncCommentaryUI();
    }, true);
  });

  document.querySelectorAll('#mode-switch .mode-opt').forEach((btn) => {
    bindTap(btn, () => applyCtrlMode(btn.dataset.mode), true);
  });
  document.querySelectorAll('#cs-comm-switch .comm-opt').forEach((btn) => {
    bindTap(btn, () => {
      commentary.setMode(btn.dataset.comm, { fromUserGesture: true });
      syncCommentaryUI();
    }, true);
  });

  applyPlayMode('race');
  applyCtrlMode(ctrlMode, false);
  syncCommentaryUI();

  // 視点ドラッグパッド操作（マルチタッチ・マウス両対応、tour操舵と独立）
  function isCamPadPlayable() {
    if (screenState !== 'playing' || !S.started || S.finished) return false;
    if (playMode === 'race') return race.state === 'COUNTDOWN' || race.state === 'RACING';
    return true;
  }

  function syncCamPadUI() {
    const playable = isCamPadPlayable();
    document.body.classList.toggle('play-active', playable);
    if (!playable && (camOrbit.active || camOrbit.yawOffset !== 0 || camOrbit.pitchOffset !== 0 || camOrbit.returnTimer > 0)) {
      resetCamOrbit();
    }
  }

  function updateCamPadKnob(clientX, clientY) {
    const pad = $('cam-pad');
    const knob = $('cam-pad-knob');
    if (!pad || !knob) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let kx = clientX - cx;
    let ky = clientY - cy;
    const kr = Math.hypot(kx, ky);
    if (kr > 12) {
      kx = (kx / kr) * 12;
      ky = (ky / kr) * 12;
    }
    knob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
  }

  function applyCamOrbitDelta(dx, dy) {
    camOrbit.yawOffset -= dx * 0.014;
    camOrbit.pitchOffset = clamp(camOrbit.pitchOffset + dy * 0.008, -0.35, 0.72);
  }

  const camPadEl = $('cam-pad');
  if (camPadEl) {
    camPadEl.addEventListener('touchstart', (e) => {
      if (!isCamPadPlayable() || settingsOpen) return;
      e.preventDefault();
      e.stopPropagation();
      resumeAudio();
      if (camOrbit.touchId === null) {
        for (const t of e.changedTouches) {
          if (t.identifier === tourInput.touchId) continue;
          camOrbit.touchId = t.identifier;
          camOrbit.active = true;
          camOrbit.mouse = false;
          camOrbit.returnTimer = 0;
          camOrbit.lastX = t.clientX;
          camOrbit.lastY = t.clientY;
          camPadEl.classList.add('active');
          updateCamPadKnob(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });
    camPadEl.addEventListener('touchmove', (e) => {
      e.preventDefault();
    }, { passive: false });
    camPadEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !isCamPadPlayable() || settingsOpen) return;
      e.preventDefault();
      e.stopPropagation();
      resumeAudio();
      camOrbit.mouse = true;
      camOrbit.touchId = null;
      camOrbit.active = true;
      camOrbit.returnTimer = 0;
      camOrbit.lastX = e.clientX;
      camOrbit.lastY = e.clientY;
      camPadEl.classList.add('active');
      updateCamPadKnob(e.clientX, e.clientY);
    });
    camPadEl.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  addEventListener('touchmove', (e) => {
    if (!isCamPadPlayable() || settingsOpen || camOrbit.touchId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === camOrbit.touchId) {
        const dx = t.clientX - camOrbit.lastX;
        const dy = t.clientY - camOrbit.lastY;
        camOrbit.lastX = t.clientX;
        camOrbit.lastY = t.clientY;
        applyCamOrbitDelta(dx, dy);
        updateCamPadKnob(t.clientX, t.clientY);
        break;
      }
    }
  }, { passive: false });
  const endCamTouch = (e) => {
    if (camOrbit.touchId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === camOrbit.touchId) {
        releaseCamOrbit();
        break;
      }
    }
  };
  addEventListener('touchend', endCamTouch, { passive: false });
  addEventListener('touchcancel', endCamTouch, { passive: false });
  addEventListener('mousemove', (e) => {
    if (!camOrbit.mouse || !camOrbit.active || !isCamPadPlayable() || settingsOpen) return;
    const dx = e.clientX - camOrbit.lastX;
    const dy = e.clientY - camOrbit.lastY;
    camOrbit.lastX = e.clientX;
    camOrbit.lastY = e.clientY;
    applyCamOrbitDelta(dx, dy);
    updateCamPadKnob(e.clientX, e.clientY);
  });
  addEventListener('mouseup', () => { if (camOrbit.mouse) releaseCamOrbit(); });

  // ドラッグ操作（フリードライブ・レース共通）
  renderer.domElement.addEventListener('touchstart', (e) => {
    if (!S.started || settingsOpen || ctrlMode !== 'tour') return;
    if (playMode === 'race' && race.state === 'OPENING') return;
    if (e.target && e.target.closest && e.target.closest('#cam-pad')) return;
    e.preventDefault();
    resumeAudio();
    if (tourInput.touchId === null && e.changedTouches.length > 0) {
      for (const t of e.changedTouches) {
        if (t.identifier === camOrbit.touchId) continue;
        tourInput.touchId = t.identifier;
        tourInput.active = true;
        tourInput.anchorX = t.clientX;
        tourInput.steer = 0;
        break;
      }
    }
  }, { passive: false });
  addEventListener('touchmove', (e) => {
    if (!S.started || settingsOpen || ctrlMode !== 'tour' || tourInput.touchId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === tourInput.touchId) {
        updateTourSteer(t.clientX);
        break;
      }
    }
  }, { passive: false });
  const endTourTouch = (e) => {
    if (tourInput.touchId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === tourInput.touchId) {
        resetTourDrag();
        break;
      }
    }
  };
  addEventListener('touchend', endTourTouch, { passive: false });
  addEventListener('touchcancel', endTourTouch, { passive: false });

  renderer.domElement.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !S.started || settingsOpen || ctrlMode !== 'tour') return;
    if (playMode === 'race' && race.state === 'OPENING') return;
    e.preventDefault();
    resumeAudio();
    tourInput.mouse = true;
    tourInput.active = true;
    tourInput.anchorX = e.clientX;
    tourInput.steer = 0;
  });
  addEventListener('mousemove', (e) => {
    if (!tourInput.mouse || !S.started || settingsOpen || ctrlMode !== 'tour') return;
    updateTourSteer(e.clientX);
  });
  addEventListener('mouseup', () => { if (tourInput.mouse) resetTourDrag(); });

  addEventListener('keydown', (e) => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      if (e.code === 'Escape') document.activeElement.blur();
      return;
    }
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (screenState === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') openCourseSelect();
      return;
    }
    if (screenState === 'online') {
      if (e.code === 'Escape') leaveOnlineToTitle();
      return;
    }
    if (screenState === 'course_select') {
      if (e.code === 'ArrowLeft') cycleCourse(-1);
      else if (e.code === 'ArrowRight') cycleCourse(1);
      else if (e.code === 'Digit1' || e.code === 'Numpad1') selectCourse('maebara');
      else if (e.code === 'Digit2' || e.code === 'Numpad2') selectCourse('coast');
      else if (e.code === 'Digit3' || e.code === 'Numpad3') selectCourse('mountain');
      else if (e.code === 'Digit4' || e.code === 'Numpad4') selectCourse('peninsula');
      else if (e.code === 'Escape') backToTitle();
      else if (e.code === 'Enter' || e.code === 'Space') startRace(selectedCourseId);
      return;
    }
    if (!S.started || e.repeat) return;
    if (playMode === 'race' && race.state === 'OPENING') {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') skipOpening();
      return;
    }
    if (e.code === 'Escape') {
      if (settingsOpen) closeSettings();
      else openSettings();
      return;
    }
    if (e.code === 'KeyC') cycleCam();
    if (e.code === 'KeyR') respawn(false);
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'KeyH') playHorn();
    if (e.code === 'KeyF') $('perf').style.display = $('perf').style.display === 'none' ? 'block' : 'none';
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyL') {
      if (playMode === 'race' && race.state === 'RACING') itemUsePending = true;
    }
    if (e.code === 'Enter' && S.finished && !race.onlineMode) {
      if (playMode === 'race') startRace(selectedCourseId);
      else restartFreeDrive();
    }
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });
  addEventListener('blur', clearAllInputs);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearAllInputs(); });
  document.addEventListener('touchmove', (e) => {
    if (e.target && e.target.closest && e.target.closest('.ol-wrap, #settings-panel')) return;
    e.preventDefault();
  }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  }

  bindTap($('start'), (e) => {
    if (e && e.target && (e.target.closest('#mode-switch') || e.target.closest('#btn-start-primary') || e.target.closest('#btn-start-online') || e.target.closest('#btn-start-freedrive'))) return;
    if (screenState === 'title') openCourseSelect();
  });

  // ---------- パーティクル ----------
  const PN = 160, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pSize = new Float32Array(PN), pAlpha = new Float32Array(PN);
  const pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN);
  let pHead = 0;
  const puffMax = new Float32Array(PN);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pg.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  pg.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
  pg.setAttribute('alpha', new THREE.BufferAttribute(pAlpha, 1));
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tex: { value: X.glowTex() }, scale: { value: innerHeight / 2 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; uniform float scale;
      void main(){ vA=alpha; vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*scale/(-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D tex; varying float vA; varying vec3 vC; void main(){ vec4 t=texture2D(tex,gl_PointCoord); gl_FragColor=vec4(vC,t.a*vA*1.6); }`,
  });
  const pts = new THREE.Points(pg, pm);
  pts.frustumCulled = false;
  scene.add(pts);
  addEventListener('resize', () => { pm.uniforms.scale.value = innerHeight / 2; });
  for (let i = 0; i < PN; i++) pPos[i * 3 + 1] = -999;

  function puff(x, y, z, vx, vy, vz, col, size, life) {
    const i = pHead++ % PN;
    pPos.set([x, y, z], i * 3); pVel.set([vx, vy, vz], i * 3);
    pCol.set(col, i * 3); pSize[i] = size; pLife[i] = life;
    pAlpha[i] = 0.5; puffMax[i] = life;
  }

  function stepParticles(dt) {
    for (let i = 0; i < PN; i++) {
      if (pLife[i] <= 0) { pAlpha[i] = 0; continue; }
      pLife[i] -= dt;
      const k = 1 - pLife[i] / puffMax[i];
      pPos[i * 3] += pVel[i * 3] * dt;
      pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
      pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      pSize[i] += dt * 2.2;
      pAlpha[i] = (1 - k) * 0.5;
    }
    pg.attributes.position.needsUpdate = pg.attributes.alpha.needsUpdate = pg.attributes.size.needsUpdate = true;
    pg.attributes.color.needsUpdate = true;
  }

  // ---------- ミニマップ ----------
  const mmBg = document.createElement('canvas');
  mmBg.width = mmBg.height = 200;
  {
    const c = mmBg.getContext('2d'), im = c.createImageData(200, 200);
    for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) {
      const x = X0 + (i + 0.5) * SIZE / 200, z = Z0 + (j + 0.5) * SIZE / 200;
      const ld = landD(x, z), h = G.terrainH(x, z), k = (j * 200 + i) * 4;
      let r, g, b;
      if (ld < 0) { r = 40; g = 110; b = 150; }
      else if (ld < 8) { r = 225; g = 205; b = 160; }
      else { const t = clamp(h / 120, 0, 1); r = lerp(120, 70, t); g = lerp(160, 105, t); b = lerp(80, 60, t); }
      im.data[k] = r; im.data[k + 1] = g; im.data[k + 2] = b; im.data[k + 3] = 255;
    }
    c.putImageData(im, 0, 0);
    c.strokeStyle = '#f4f0e4'; c.lineWidth = 1.5;
    for (const r of ROADS) {
      c.beginPath();
      r.samples.forEach((s, i) => {
        const px = (s.x - X0) / SIZE * 200, py = (s.z - Z0) / SIZE * 200;
        i ? c.lineTo(px, py) : c.moveTo(px, py);
      });
      c.stroke();
    }
  }
  const mm = $('minimap').getContext('2d');
  const mp = (x, z) => [(x - X0) / SIZE * 200, (z - Z0) / SIZE * 200];

  // ---------- スピードメーター & スタンプ ----------
  const sp = $('spd').getContext('2d');
  const stampEl = $('stamps');
  SPOTS.forEach((s, i) => {
    const d = document.createElement('div');
    d.className = 'stamp';
    d.style.setProperty('--c', '#' + s.color.toString(16).padStart(6, '0'));
    d.title = s.name;
    d.textContent = s.name.slice(0, 2);
    d.id = 'st' + i;
    stampEl.appendChild(d);
  });

  function drawSpeedo(kmh, miniTurboLevel = 0) {
    sp.clearRect(0, 0, 220, 140);
    const cx = 110, cy = 120, R = 92, a0 = Math.PI * 0.85, a1 = Math.PI * 2.15, t = clamp(kmh / 130, 0, 1);
    sp.lineWidth = 12; sp.lineCap = 'round';
    sp.strokeStyle = 'rgba(255,255,255,0.18)';
    sp.beginPath(); sp.arc(cx, cy, R, a0, a1); sp.stroke();
    const g = sp.createLinearGradient(0, 0, 220, 0);
    g.addColorStop(0, '#4fd1ff'); g.addColorStop(0.6, '#ffd23f'); g.addColorStop(1, '#ff4f6d');
    sp.strokeStyle = g;
    sp.beginPath(); sp.arc(cx, cy, R, a0, lerp(a0, a1, t)); sp.stroke();
    if (miniTurboLevel > 0) {
      sp.lineWidth = 5;
      sp.strokeStyle = miniTurboLevel === 2 ? '#ff4f8b' : '#40a9ff';
      sp.beginPath(); sp.arc(cx, cy, R + 10, a0, a1); sp.stroke();
    }
    sp.fillStyle = '#fff'; sp.font = 'bold 44px sans-serif'; sp.textAlign = 'center';
    sp.fillText(Math.round(kmh), cx, cy - 6);
    sp.font = '14px sans-serif'; sp.fillText('km/h', cx, cy + 14);
  }

  // ---------- 共通入力計算（ボタン / ドラッグ / キーボード） ----------
  function gatherControlInput(curSpeed, dt) {
    const brk = (keys.KeyS || keys.ArrowDown || touchInput.brake) ? 1 : 0;
    const manualThr = (keys.KeyW || keys.ArrowUp || touchInput.gas) ? 1 : 0;
    const thr = ctrlMode === 'tour' ? (brk ? 0 : 1) : manualThr;
    const keyStr = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
    const btnStr = ctrlMode === 'button' ? ((touchInput.right ? 1 : 0) - (touchInput.left ? 1 : 0)) : 0;
    const tourStr = ctrlMode === 'tour' && tourInput.active ? tourInput.steer : 0;
    const str = clamp(keyStr + btnStr + tourStr, -1, 1);

    if (
      ctrlMode === 'tour' &&
      tourInput.active &&
      !brk &&
      curSpeed > TOUR_CFG.driftMinSpeed &&
      Math.abs(tourStr) >= TOUR_CFG.driftSteerThresh
    ) {
      const dir = Math.sign(tourStr);
      if (tourInput.driftDir !== dir) {
        tourInput.driftDir = dir;
        tourInput.holdTime = 0;
        tourInput.drift = false;
      }
      tourInput.holdTime += dt;
      if (tourInput.holdTime >= TOUR_CFG.driftHoldSec) tourInput.drift = true;
    } else if (
      ctrlMode !== 'tour' || !tourInput.active || brk || curSpeed <= 2.0 ||
      Math.abs(tourStr) < TOUR_CFG.driftEndThresh ||
      (tourInput.driftDir !== 0 && Math.sign(tourStr) !== tourInput.driftDir)
    ) {
      tourInput.drift = false;
      tourInput.driftDir = 0;
      tourInput.holdTime = 0;
    }

    const hb = (keys.Space || (ctrlMode === 'button' && touchInput.hb) || (ctrlMode === 'tour' && tourInput.drift)) ? 1 : 0;
    const useItem = Boolean(keys.ShiftLeft || keys.ShiftRight || keys.KeyL || itemUsePending);
    return { thr, brk, str, hb, useItem };
  }

  // ---------- フリードライブ：スタンプ収集＆クリア ----------
  let cardT = 0;
  function collect(spot, idx) {
    spot.collected = true; S.stamps++; chime();
    $('st' + idx).classList.add('got');
    const fl = $('flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    $('card').innerHTML = `<div class="ct">📸 スタンプ ${S.stamps}/${SPOTS.length}</div><div class="cn">${spot.name}</div><div class="cx">${spot.text}</div>`;
    $('card').classList.add('show'); cardT = 4;
    if (S.stamps === SPOTS.length) {
      S.finished = true;
      const best = parseFloat(localStorage.getItem('itoshima-best') || '1e9');
      const nb = S.time < best;
      if (nb) localStorage.setItem('itoshima-best', S.time.toFixed(2));
      setTimeout(() => {
        if (playMode !== 'freedrive' || !S.finished) return;
        $('clear').innerHTML = `
          <h1>🎉 糸島コンプリート！</h1>
          <p>6スポットのスタンプを集めました</p>
          <p class="big">タイム ${fmt(S.time)}</p>
          <p class="sub-res">${nb ? '🏆 ベストタイム更新！' : 'ベスト ' + fmt(best)}</p>
          <div class="clear-actions">
            <button id="btn-free-retry" class="retry-btn" type="button">もう一度走る</button>
            <button id="btn-free-title" class="course-btn" type="button">タイトルへ</button>
          </div>
        `;
        bindTap($('btn-free-retry'), () => restartFreeDrive(), true);
        bindTap($('btn-free-title'), () => backToTitle(), true);
        $('clear').style.display = 'flex';
      }, 2000);
    }
  }

  function restartFreeDrive() {
    S.finished = false; S.stamps = 0; S.time = 0;
    respawn(true);
    world.spots.forEach((s, i) => {
      s.collected = false;
      if ($('st' + i)) $('st' + i).classList.remove('got');
    });
    $('clear').style.display = 'none';
    syncCamPadUI();
  }

  // ---------- レース結果画面 ----------
  function showRaceResultScreen() {
    const p = race.player;
    const course = race.course;
    const key = `itoshima-race-best-${course.id}`;
    let prevBest = 1e9;
    try { prevBest = parseFloat(localStorage.getItem(key) || '1e9'); } catch {}
    const isNewBest = p.finishTime > 0 && p.finishTime < prevBest;
    if (isNewBest) {
      try { localStorage.setItem(key, p.finishTime.toFixed(2)); } catch {}
    }
    const bestVal = isNewBest ? p.finishTime : prevBest;
    const sorted = [...race.racers].sort((a, b) => a.rank - b.rank);
    const leaderTime = sorted[0]?.finishTime || race.raceTime;

    const rowsHtml = sorted.map((r, idx) => {
      let timeText;
      if (r.finished && r.finishTime > 0) {
        const diff = idx === 0 ? '' : ` (+${Math.max(0, r.finishTime - leaderTime).toFixed(1)}s)`;
        timeText = `${fmt(r.finishTime)}${diff}`;
      } else {
        const remDist = Math.max(5, race.totalLaps * race.circuitLength - r.totalProgress);
        const estTime = race.raceTime + remDist / 24.0;
        timeText = `約${fmt(estTime)}`;
      }
      return `
        <div class="res-row ${r === p ? 'player-row' : ''}">
          <span class="res-rank">${r.rank}位</span>
          <span class="res-name">${r.name}</span>
          <span class="res-time">${timeText}</span>
        </div>
      `;
    }).join('');

    const headline = p.rank === 1 ? '🏆 優勝！ 1位フィニッシュ！' : `🏁 FINISH! ${p.rank}位`;
    const bestLabel = bestVal < 1e8 ? (isNewBest ? `🏆 ベスト更新！ (${fmt(bestVal)})` : `ベスト: ${fmt(bestVal)}`) : '';

    $('clear').innerHTML = `
      <h1>${headline}</h1>
      <p class="sub-res">${course.name}（${course.laps}周）</p>
      <p class="big">タイム ${fmt(p.finishTime || race.raceTime)}</p>
      ${bestLabel ? `<p class="sub-res" style="color:#7cd957;font-weight:bold">${bestLabel}</p>` : ''}
      <div class="res-table">${rowsHtml}</div>
      <div class="clear-actions">
        <button id="btn-race-retry" class="retry-btn" type="button">🔄 もう一度走る</button>
        <button id="btn-race-courses" class="course-btn" type="button">🗺️ コース選択へ</button>
      </div>
    `;
    bindTap($('btn-race-retry'), () => startRace(selectedCourseId), true);
    bindTap($('btn-race-courses'), () => openCourseSelect(), true);
    $('clear').style.display = 'flex';
    syncCamPadUI();
  }

  // ---------- フリードライブ物理 ----------
  function physics(dt) {
    if (S.boostTimer > 0) S.boostTimer = Math.max(0, S.boostTimer - dt);
    const groundSpd = Math.max(Math.abs(S.speed), Math.hypot(S.vx, S.vz));
    const { thr, brk, str, hb } = gatherControlInput(groundSpd, dt);

    const minDriftSpd = S.driftActive ? 5.5 : 8.0;
    if (hb && groundSpd > minDriftSpd && Math.abs(str) > 0.15) {
      if (!S.driftActive) {
        S.driftActive = 1;
        S.driftTime = 0;
      }
      S.driftTime += dt;
      if (S.driftTime > 1.65) S.miniTurboLevel = 2;
      else if (S.driftTime > 0.75) S.miniTurboLevel = 1;
    } else {
      if (S.driftActive && S.miniTurboLevel > 0) {
        const dur = S.miniTurboLevel === 2 ? 1.8 : 1.0;
        S.boostTimer = Math.max(S.boostTimer, dur);
        playBoostSound();
      }
      S.driftActive = 0;
      S.driftTime = 0;
      S.miniTurboLevel = 0;
    }

    const fx = Math.sin(S.h), fz = Math.cos(S.h), rx = -Math.cos(S.h), rz = Math.sin(S.h);
    let vf = S.vx * fx + S.vz * fz, vl = S.vx * rx + S.vz * rz;
    const nr = nearestRoad(S.x, S.z), onRoad = nr && nr.d < nr.s.w / 2 + 1.2, ld = landD(S.x, S.z);
    const isBoosting = S.boostTimer > 0;
    const surf = isBoosting ? 1 : (onRoad ? 1 : (ld < 12 ? 0.62 : 0.55));
    const rough = (!isBoosting && !onRoad) ? 1 : 0;
    const maxV = isBoosting ? 39 : 27 * surf;
    if (isBoosting && vf < maxV) {
      vf += 22 * dt;
    } else if (thr) {
      if (vf < -0.5) vf += 22 * dt;
      else if (vf < maxV) vf += 11.5 * (1 - Math.max(0, vf) / maxV) * dt + 1.2 * dt;
    }
    if (brk) { if (vf > 0.4) vf = Math.max(0, vf - 24 * dt); else if (vf > -7) vf -= 6 * dt; }
    vf -= vf * (0.05 + rough * 0.55) * dt + vf * Math.abs(vf) * 0.0013 * dt;
    if (!thr && !brk && !isBoosting && Math.abs(vf) < 0.4) vf *= Math.max(0, 1 - 6 * dt);
    if (vf > maxV) vf -= (vf - maxV) * 1.4 * dt;
    const sl = (groundH(S.x + fx * 1.6, S.z + fz * 1.6) - groundH(S.x - fx * 1.6, S.z - fz * 1.6)) / 3.2;
    vf -= clamp(sl, -1, 1) * 9.8 * 0.8 * dt;
    if (hb) vf *= Math.exp(-0.22 * dt);
    const grip = hb ? 2.2 : (6.5 + (rough ? -1.5 : 0));
    vl *= Math.exp(-grip * dt);
    S.steer += (str - S.steer) * Math.min(1, dt * (str ? 6 : 9));
    const delta = S.steer * 0.5 / (1 + vf * vf * 0.012);
    let yaw = -vf * Math.tan(delta) / 1.9;
    if (hb && Math.abs(vf) > 4) yaw *= 1.28;
    S.h += yaw * dt;
    const fx2 = Math.sin(S.h), fz2 = Math.cos(S.h), rx2 = -Math.cos(S.h), rz2 = Math.sin(S.h);
    let vx = fx * vf + rx * vl, vz = fz * vf + rz * vl;
    S.drift = Math.abs(vx * rx2 + vz * rz2);
    let nx = S.x + vx * dt, nz = S.z + vz * dt;
    const g = groundH(nx, nz);
    if (g < -1.5 || nx < X0 + 40 || nx > X0 + SIZE - 40 || nz < Z0 + 40 || nz > Z0 + SIZE - 40) {
      vx *= -0.2; vz *= -0.2; nx = S.x; nz = S.z; S.shake = Math.max(S.shake, 0.3);
    } else if (g < -0.35) {
      vx *= 1 - 2.2 * dt; vz *= 1 - 2.2 * dt;
    }
    for (let it = 0; it < 3; it++) {
      const hs = collide(nx, nz, 1.3);
      if (!hs.length) break;
      for (const h of hs) {
        nx += h.nx * h.pen; nz += h.nz * h.pen;
        const vn = vx * h.nx + vz * h.nz;
        if (vn < 0) {
          vx -= 1.15 * vn * h.nx; vz -= 1.15 * vn * h.nz;
          const f = Math.max(0.55, 1 - -vn * 0.035); vx *= f; vz *= f;
          if (-vn > 2) { S.shake = Math.max(S.shake, Math.min(0.9, -vn * 0.05)); thump(-vn); }
        }
      }
    }
    S.x = nx; S.z = nz; S.vx = vx; S.vz = vz;
    S.speed = vx * fx2 + vz * fz2;
    const a = groundH(S.x + fx2 * 1.2, S.z + fz2 * 1.2);
    const b = groundH(S.x - fx2 * 0.9 + rx2 * 0.88, S.z - fz2 * 0.9 + rz2 * 0.88);
    const c = groundH(S.x - fx2 * 0.9 - rx2 * 0.88, S.z - fz2 * 0.9 - rz2 * 0.88);
    const gy = (a + (b + c) / 2) / 2;
    S.vy -= 20 * dt;
    const ny = S.y + S.vy * dt;
    if (ny <= gy) {
      const vv = (gy - S.y) / dt;
      if (S.vy < -6) S.shake = Math.max(S.shake, 0.25);
      S.vy = clamp(vv, -3, 9); S.y = gy; S.grounded = true;
    } else {
      S.y = ny; S.grounded = false;
    }
    const tp = Math.atan2((a - (b + c) / 2), 2.1), tr = Math.atan2(c - b, 1.76);
    S.pitch += (tp - S.pitch) * Math.min(1, dt * 10);
    S.roll += ((tr * 0.6 + S.steer * vf * 0.004) - S.roll) * Math.min(1, dt * 8);
    S.spin += S.speed * dt / 0.34;
    S.shake = Math.max(0, S.shake - dt * 1.8);
    S.throttle = thr;
    if ((S.driftActive || S.drift > 3.2 || (hb && Math.abs(S.speed) > 6)) && S.grounded) {
      const smokeCol = S.miniTurboLevel === 2 ? [1.0, 0.35, 0.65] : (S.miniTurboLevel === 1 ? [0.3, 0.75, 1.0] : [0.85, 0.85, 0.85]);
      for (let k = 0; k < 2; k++) {
        puff(
          S.x - fx2 * 1.0 + (Math.random() - 0.5) * 1.6, S.y + 0.2, S.z - fz2 * 1.0 + (Math.random() - 0.5) * 1.6,
          -vx * 0.1 + (Math.random() - 0.5), 0.6, -vz * 0.1 + (Math.random() - 0.5),
          smokeCol, 1.4, 1.0
        );
      }
    } else if (isBoosting && S.grounded) {
      puff(S.x - fx2 * 1.3, S.y + 0.35, S.z - fz2 * 1.3, -vx * 0.15, 0.6, -vz * 0.15, [0.3, 0.8, 1.0], 1.5, 0.8);
    } else if (!onRoad && Math.abs(S.speed) > 5 && S.grounded && Math.random() < 0.6) {
      puff(S.x - fx2 * 1.2, S.y + 0.2, S.z - fz2 * 1.2, Math.random() - 0.5, 0.8, Math.random() - 0.5, [0.7, 0.58, 0.42], 1.0, 0.9);
    }
  }

  function updateCar() {
    car.position.set(S.x, S.y, S.z);
    car.rotation.y = S.h;
    rig.rotation.set(-S.pitch, 0, S.roll, 'ZXY');
    wF.steer.rotation.y = -S.steer * 0.5;
    wF.spin.rotation.x = wL.spin.rotation.x = wR.spin.rotation.x = S.spin;
    drv.rotation.z = -S.steer * 0.12;
  }

  function getActiveCarState() {
    if (screenState === 'title' || (playMode === 'race' && (screenState === 'course_select' || screenState === 'online' || S.started))) {
      const p = race.player;
      return {
        x: p.x, y: p.y, z: p.z, h: p.h, speed: p.speed, steer: p.steer,
        pitch: p.pitch, roll: p.roll, shake: p.shake || 0,
        carObj: p.carGroup, drvObj: p.drv, pos: p.carGroup.position,
      };
    }
    return {
      x: S.x, y: S.y, z: S.z, h: S.h, speed: S.speed, steer: S.steer,
      pitch: S.pitch, roll: S.roll, shake: S.shake,
      carObj: car, drvObj: drv, pos: car.position,
    };
  }

  function getChaseCameraPose(active, isPortrait) {
    const sp = Math.abs(active.speed || 0);
    const fx = Math.sin(active.h), fz = Math.cos(active.h);
    const orbitYaw = camOrbit.yawOffset;
    const orbitPitch = camOrbit.pitchOffset;
    const orbitH = camH + orbitYaw;
    const cfx = Math.sin(orbitH), cfz = Math.cos(orbitH);
    const baseFov = isPortrait ? 76 : 62;
    let fov = baseFov + Math.min(sp, 32) * (isPortrait ? 0.4 : 0.5);
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (S.camMode === 0) {
      const dist = isPortrait ? 11.4 : 8.8;
      const height = isPortrait ? 5.5 : 3.6;
      const lookAhead = isPortrait ? 13.0 : 4.0;
      const lookY = isPortrait ? 1.1 : 1.4;
      const basePitch = Math.atan2(height, dist);
      const radius = Math.hypot(dist, height);
      const effPitch = clamp(basePitch + orbitPitch, 0.08, 1.28);
      const hDist = Math.cos(effPitch) * radius;
      const vHeight = Math.sin(effPitch) * radius;
      const orbitBlend = Math.min(1, Math.hypot(orbitYaw, orbitPitch) / 0.35);
      const effLookAhead = lerp(lookAhead, 0, orbitBlend);
      const effLookY = lerp(lookY, 1.3, orbitBlend);
      desired.set(active.x - cfx * hDist, active.y + vHeight + sp * 0.02, active.z - cfz * hDist);
      look.set(active.x + fx * effLookAhead, active.y + effLookY, active.z + fz * effLookAhead);
    } else if (S.camMode === 1) {
      const lookH = active.h + orbitYaw;
      const lfx = Math.sin(lookH), lfz = Math.cos(lookH);
      desired.set(active.x + fx * 0.15, active.y + 1.55, active.z + fz * 0.15);
      look.set(
        active.x + lfx * 14,
        active.y + 1.3 + Math.sin(active.pitch || 0) * -6 - Math.sin(orbitPitch) * 8,
        active.z + lfz * 14
      );
      fov += 8;
    } else {
      const vHeight = clamp(62 - orbitPitch * 32, 24, 90);
      desired.set(active.x - cfx * 14, active.y + vHeight, active.z - cfz * 14);
      look.set(active.x + fx * 4, active.y, active.z + fz * 4);
      fov = 58;
    }
    return { desired, look, fov };
  }

  function getOpeningPose(tRaw) {
    const t = clamp(tRaw, 0, 1);
    const s0 = race.circuitSamples && race.circuitSamples[0] ? race.circuitSamples[0] : { x: 0, z: 0, tx: 0, tz: 1, nx: -1, nz: 0 };
    const th = Math.atan2(s0.tx, s0.tz);
    const fx = Math.sin(th), fz = Math.cos(th);
    const nx = s0.nx, nz = s0.nz;
    const p = race.player;
    const s0y = groundH(s0.x, s0.z);
    const posA = new THREE.Vector3(s0.x + fx * 48 + nx * 5, groundH(s0.x + fx * 48, s0.z + fz * 48) + 22, s0.z + fz * 48 + nz * 5);
    const lookA = new THREE.Vector3(s0.x - fx * 6, s0y + 2.0, s0.z - fz * 6);
    const posB = new THREE.Vector3(s0.x + fx * 17 + nx * 7, s0y + 5.2, s0.z + fz * 17 + nz * 7);
    const lookB = new THREE.Vector3(p.x + fx * 3, p.y + 1.5, p.z + fz * 3);
    const smoothK = (u) => u * u * (3 - 2 * u);

    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 64;
    if (t < 0.5) {
      const k = smoothK(t / 0.5);
      pos.lerpVectors(posA, posB, k);
      look.lerpVectors(lookA, lookB, k);
      fov = lerp(68, 60, k);
    } else {
      const k = smoothK((t - 0.5) / 0.5);
      const chase = getChaseCameraPose({ x: p.x, y: p.y, z: p.z, h: p.h, speed: 0, pitch: 0 }, innerHeight > innerWidth);
      const midCtrl = new THREE.Vector3(p.x + nx * 16 - fx * 2, p.y + 6.5, p.z + nz * 16 - fz * 2);
      const oneMinus = 1 - k;
      pos.copy(posB).multiplyScalar(oneMinus * oneMinus)
        .addScaledVector(midCtrl, 2 * oneMinus * k)
        .addScaledVector(chase.desired, k * k);
      look.lerpVectors(lookB, chase.look, k);
      fov = lerp(60, chase.fov, k);
    }
    const gmin = groundH(pos.x, pos.z) + 1.2;
    if (pos.y < gmin) pos.y = gmin;
    return { pos, look, fov };
  }

  function updateCamera(dt) {
    const active = getActiveCarState();
    const fx = Math.sin(active.h), fz = Math.cos(active.h);

    if (screenState === 'title') {
      const isPortrait = innerHeight > innerWidth;
      const sweep = Math.sin(tAll * 0.4) * 0.55;
      const ang = active.h + Math.PI + sweep;
      const dist = isPortrait ? 12.2 : 9.8;
      const height = isPortrait ? 5.4 : 4.1;
      const desired = new THREE.Vector3(active.x + Math.sin(ang) * dist, active.y + height, active.z + Math.cos(ang) * dist);
      const look = new THREE.Vector3(active.x + fx * 6.5, active.y + 1.4, active.z + fz * 6.5);
      const k = 1 - Math.exp(-dt * 4.5);
      camPos.lerp(desired, k);
      camLook.lerp(look, 1 - Math.exp(-dt * 6.5));
      const gmin = groundH(camPos.x, camPos.z) + 1.2;
      if (camPos.y < gmin) camPos.y = gmin;
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      camera.fov += ((isPortrait ? 72 : 62) - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
      active.carObj.visible = true;
      active.drvObj.visible = true;
      return;
    }

    if (playMode === 'race' && screenState === 'course_select') {
      const ang = performance.now() * 0.00025;
      camPos.set(active.x + Math.sin(ang) * 14, active.y + 6.5, active.z + Math.cos(ang) * 14);
      camLook.set(active.x, active.y + 1.4, active.z);
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      return;
    }

    if (playMode === 'race' && screenState === 'playing' && race.state === 'OPENING') {
      const op = getOpeningPose(race.openingTimer / Math.max(0.1, race.openingDuration));
      camPos.copy(op.pos);
      camLook.copy(op.look);
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      camera.fov = op.fov;
      camera.updateProjectionMatrix();
      active.carObj.visible = true;
      active.drvObj.visible = true;
      return;
    }

    if (playMode === 'race' && race.state === 'FINISHED') {
      const ang = race.raceTime * 0.8;
      camPos.set(active.x + Math.sin(ang) * 9.5, active.y + 4.2, active.z + Math.cos(ang) * 9.5);
      camLook.set(active.x, active.y + 1.2, active.z);
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      return;
    }

    if (!camOrbit.active && camOrbit.returnTimer > 0) {
      camOrbit.returnTimer = Math.max(0, camOrbit.returnTimer - dt);
      const u = 1 - camOrbit.returnTimer / camOrbit.returnDur;
      const ease = 1 - Math.pow(1 - u, 3);
      camOrbit.yawOffset = camOrbit.returnFromYaw * (1 - ease);
      camOrbit.pitchOffset = camOrbit.returnFromPitch * (1 - ease);
    }
    const isPortrait = innerHeight > innerWidth;
    camH += angDiff(camH, active.h) * (1 - Math.exp(-dt * (S.camMode === 1 ? 14 : 3.5)));
    const { desired, look, fov } = getChaseCameraPose(active, isPortrait);
    const k = S.camMode === 1 ? 1 : 1 - Math.exp(-dt * (camOrbit.active ? 18 : 9));
    camPos.lerp(desired, k);
    camLook.lerp(look, S.camMode === 1 ? 1 : 1 - Math.exp(-dt * (camOrbit.active ? 18 : 12)));
    const gmin = groundH(camPos.x, camPos.z) + 1.0;
    if (camPos.y < gmin) camPos.y = gmin;
    camera.position.copy(camPos);
    if (active.shake > 0) {
      camera.position.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(active.shake * 0.6));
    }
    camera.lookAt(camLook);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
    active.carObj.visible = true;
    active.drvObj.visible = S.camMode !== 1;
  }

  camPos.set(S.x - Math.sin(S.h) * 8.8, S.y + 3.6, S.z - Math.cos(S.h) * 8.8);
  camLook.set(S.x, S.y + 1.4, S.z);

  const suffixes = ['', 'st', 'nd', 'rd', 'th', 'th', 'th'];

  function updateHud() {
    if (playMode === 'race') {
      const p = race.player;
      $('rank-num').textContent = p.rank;
      $('rank-suf').textContent = suffixes[p.rank] || 'th';
      $('prog').textContent = `LAP ${Math.min(race.totalLaps, p.lap + 1)}/${race.totalLaps}`;
      $('time').textContent = fmt(race.raceTime);
      drawSpeedo(Math.abs(p.speed) * 3.6, p.miniTurboLevel);

      const cmsg = $('center-msg');
      if (race.state === 'COUNTDOWN') {
        const cd = race.countdownTimer;
        if (cd > 2.5) { cmsg.textContent = '3'; cmsg.className = 'cd-3'; }
        else if (cd > 1.5) { cmsg.textContent = '2'; cmsg.className = 'cd-2'; }
        else if (cd > 0.5) { cmsg.textContent = '1'; cmsg.className = 'cd-1'; }
        else { cmsg.textContent = 'GO!'; cmsg.className = 'cd-go'; }
      } else if (race.state === 'RACING' && race.raceTime < 1.2) {
        cmsg.textContent = 'GO!'; cmsg.className = 'cd-go';
      } else if (race.state === 'RACING' && !p.finished && p.lap === race.totalLaps - 1 && p.currentLapTime < 2.5 && race.totalLaps > 1) {
        cmsg.textContent = 'FINAL LAP!'; cmsg.className = 'cd-1';
      } else {
        cmsg.textContent = ''; cmsg.className = '';
      }

      $('wrong-way').style.display = race.isWrongWay ? 'block' : 'none';
      $('offcourse-overlay').style.opacity = (p.isOffCourse && Math.abs(p.speed) > 2.0) ? '1' : '0';

      // アイテムスロット同期
      const slot = $('item-slot');
      const icon = $('item-icon');
      const emptyLabel = $('item-empty-label');
      if (slot && icon) {
        if (p.itemRolling) {
          slot.classList.add('rolling');
          slot.classList.remove('has-item');
          icon.style.display = 'block';
          if (emptyLabel) emptyLabel.style.display = 'none';
          if (p.itemRollDisplay && itemIcons[p.itemRollDisplay]) icon.src = itemIcons[p.itemRollDisplay];
        } else if (p.item) {
          slot.classList.remove('rolling');
          slot.classList.add('has-item');
          icon.style.display = 'block';
          if (emptyLabel) emptyLabel.style.display = 'none';
          if (itemIcons[p.item]) icon.src = itemIcons[p.item];
        } else {
          slot.classList.remove('rolling', 'has-item');
          icon.style.display = 'none';
          if (emptyLabel) emptyLabel.style.display = '';
        }
      }

      // イカ墨スクリーンエフェクト同期
      const inkEl = $('ink-overlay');
      if (inkEl) {
        if (race.playerInkTimer > 0) {
          inkEl.style.display = 'block';
          inkEl.style.opacity = Math.min(1.0, race.playerInkTimer / 1.5).toFixed(2);
        } else {
          inkEl.style.display = 'none';
        }
      }

      // ミニマップ（コース線＋アイテムボックス＋全6台）
      mm.drawImage(mmBg, 0, 0);
      if (race.circuitSamples && race.circuitSamples.length > 0) {
        mm.strokeStyle = '#ffffff'; mm.lineWidth = 7; mm.lineCap = 'round'; mm.lineJoin = 'round';
        mm.beginPath();
        race.circuitSamples.forEach((s, i) => {
          const [px, py] = mp(s.x, s.z);
          i ? mm.lineTo(px, py) : mm.moveTo(px, py);
        });
        mm.closePath(); mm.stroke();
        mm.strokeStyle = '#22242a'; mm.lineWidth = 4.2; mm.stroke();
        const s0 = race.circuitSamples[0], [sx, sy] = mp(s0.x, s0.z);
        mm.fillStyle = '#fffa65'; mm.fillRect(sx - 3, sy - 3, 6, 6);
      }
      if (world.itemBoxes) {
        mm.fillStyle = '#fffa65';
        for (const b of world.itemBoxes) {
          if (!b.active) continue;
          const [bx, by] = mp(b.x, b.z);
          mm.fillRect(bx - 1.5, by - 1.5, 3, 3);
        }
      }
      for (const r of race.racers) {
        const [px, py] = mp(r.x, r.z);
        mm.save(); mm.translate(px, py); mm.rotate(-r.h + Math.PI);
        if (r === p) {
          mm.fillStyle = '#fff'; mm.strokeStyle = '#ff1744'; mm.lineWidth = 2;
          mm.beginPath(); mm.moveTo(0, -6.5); mm.lineTo(4.5, 5.5); mm.lineTo(-4.5, 5.5); mm.closePath();
          mm.fill(); mm.stroke();
        } else {
          mm.fillStyle = r.primary; mm.strokeStyle = '#111'; mm.lineWidth = 1.2;
          mm.beginPath(); mm.arc(0, 0, 4, 0, Math.PI * 2); mm.fill(); mm.stroke();
        }
        mm.restore();
      }

      if (ctrlMode === 'tour' && $('tour-steer-ui')) {
        const ui = $('tour-steer-ui');
        ui.classList.toggle('active', tourInput.active || Math.abs(p.steer) > 0.05);
        ui.classList.toggle('drifting', tourInput.drift || p.drift > 0);
        $('tour-steer-thumb').style.transform = `translateX(${(p.steer * 52).toFixed(1)}px)`;
      }

      if (audio.o) {
        const t = audio.ac.currentTime, r = Math.abs(p.speed) / 27;
        audio.o.frequency.setTargetAtTime(48 + r * 115 + (p.inputThr ? 14 : 0), t, 0.05);
        audio.o2.frequency.setTargetAtTime(24 + r * 58, t, 0.05);
        audio.f.frequency.setTargetAtTime(380 + r * 920 + (p.inputThr ? 240 : 0), t, 0.08);
        audio.g.gain.setTargetAtTime(0.045 + (p.inputThr ? 0.04 : 0), t, 0.1);
      }

      if (!race.onlineMode && race.state === 'FINISHED' && !race.resultShown) {
        race.resultShown = true;
        S.finished = true;
        setTimeout(() => {
          if (playMode === 'race' && race.state === 'FINISHED') showRaceResultScreen();
        }, 2000);
      }
      updateRacerNameLabels();
      return;
    }

    // フリードライブ HUD
    drawSpeedo(Math.abs(S.speed) * 3.6, S.miniTurboLevel);
    $('time').textContent = fmt(S.time);
    $('prog').textContent = `${S.stamps} / ${SPOTS.length}`;
    let tgt = null, bd = 1e12;
    world.spots.forEach((s) => {
      if (!s.collected) {
        const d = (s.x - S.x) ** 2 + (s.z - S.z) ** 2;
        if (d < bd) { bd = d; tgt = s; }
      }
    });
    const arrow = $('arrow');
    if (tgt) {
      const dx = tgt.x - S.x, dz = tgt.z - S.z, d = Math.sqrt(bd);
      const fx = Math.sin(S.h), fz = Math.cos(S.h), rx = -Math.cos(S.h), rz = Math.sin(S.h);
      const rel = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
      arrow.style.transform = `rotate(${rel}rad)`;
      arrow.style.opacity = 1;
      $('dist').textContent = d > 1000 ? (d / 1000).toFixed(2) + ' km' : Math.round(d) + ' m';
      $('tname').textContent = tgt.name;
    } else {
      arrow.style.opacity = 0;
      $('dist').textContent = '全スポット制覇！';
      $('tname').textContent = '';
    }

    mm.drawImage(mmBg, 0, 0);
    for (const s of world.spots) {
      const [px, py] = mp(s.x, s.z);
      mm.fillStyle = s.collected ? '#888' : '#' + s.color.toString(16).padStart(6, '0');
      mm.beginPath(); mm.arc(px, py, 4, 0, 7); mm.fill();
      mm.strokeStyle = '#000'; mm.lineWidth = 1; mm.stroke();
    }
    const [cx, cy] = mp(S.x, S.z);
    mm.save(); mm.translate(cx, cy); mm.rotate(-S.h + Math.PI);
    mm.fillStyle = '#fff'; mm.strokeStyle = '#d00'; mm.lineWidth = 1.5;
    mm.beginPath(); mm.moveTo(0, -6); mm.lineTo(4, 5); mm.lineTo(-4, 5); mm.closePath();
    mm.fill(); mm.stroke(); mm.restore();

    if (ctrlMode === 'tour' && $('tour-steer-ui')) {
      const ui = $('tour-steer-ui');
      ui.classList.toggle('active', tourInput.active || Math.abs(S.steer) > 0.05);
      ui.classList.toggle('drifting', tourInput.drift || S.driftActive > 0);
      $('tour-steer-thumb').style.transform = `translateX(${(S.steer * 52).toFixed(1)}px)`;
    }

    if (audio.o) {
      const t = audio.ac.currentTime, r = Math.abs(S.speed) / 27;
      audio.o.frequency.setTargetAtTime(48 + r * 110 + (S.throttle ? 14 : 0), t, 0.05);
      audio.o2.frequency.setTargetAtTime(24 + r * 55, t, 0.05);
      audio.f.frequency.setTargetAtTime(380 + r * 900 + (S.throttle ? 250 : 0), t, 0.08);
      audio.g.gain.setTargetAtTime(0.05 + (S.throttle ? 0.04 : 0), t, 0.1);
    }
  }

  // ---------- メインループ ----------
  loadMsg.textContent = '準備完了！';
  $('loading').style.display = 'none';
  $('start').style.display = 'flex';
  startAttractMode();
  const clock = new THREE.Clock();
  let fpsAcc = 0, fpsN = 0, tAll = 0;

  function frame() {
    requestAnimationFrame(frame);
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    tAll += dt;

    if ((screenState === 'title' || screenState === 'online') && race.state === 'ATTRACT') {
      race.update(dt, null, world);
    } else if (S.started) {
      if (playMode === 'race') {
        if (race.state === 'OPENING') {
          const oDt = race.openingTimer === 0 ? Math.min(rawDt, 0.04) : Math.min(rawDt, 0.35);
          race.update(dt, {}, world, oDt);
          if (race.state === 'COUNTDOWN') {
            finishOpeningToCountdown();
          }
        } else if (race.state === 'COUNTDOWN') {
          const curSpd = Math.max(Math.abs(race.player.speed), Math.hypot(race.player.vx, race.player.vz));
          const inp = gatherControlInput(curSpd, dt);
          race.update(dt, inp, world, Math.min(rawDt, 1.0));
        } else {
          const sub = 2;
          for (let i = 0; i < sub; i++) {
            const curSpd = Math.max(Math.abs(race.player.speed), Math.hypot(race.player.vx, race.player.vz));
            const inp = gatherControlInput(curSpd, dt / sub);
            race.update(dt / sub, inp, world);
            itemUsePending = false;
          }
        }
        commentary.update(Math.min(rawDt, 0.25), race);
        const p = race.player;
        if (p.drift && p.grounded) {
          const col = p.miniTurboLevel === 2 ? [1.0, 0.35, 0.65] : [0.3, 0.75, 1.0];
          puff(
            p.x - Math.sin(p.h) * 1.1 + (Math.random() - 0.5) * 1.4, p.y + 0.25, p.z - Math.cos(p.h) * 1.1 + (Math.random() - 0.5) * 1.4,
            -p.vx * 0.1, 0.7, -p.vz * 0.1, col, 1.3, 0.8
          );
        } else if (p.boostTimer > 0 && p.grounded) {
          puff(p.x - Math.sin(p.h) * 1.3, p.y + 0.35, p.z - Math.cos(p.h) * 1.3, -p.vx * 0.15, 0.6, -p.vz * 0.15, [0.3, 0.8, 1.0], 1.5, 0.8);
        } else if (p.isOffCourse && Math.abs(p.speed) > 5 && p.grounded && Math.random() < 0.5) {
          puff(p.x - Math.sin(p.h) * 1.2, p.y + 0.2, p.z - Math.cos(p.h) * 1.2, Math.random() - 0.5, 0.8, Math.random() - 0.5, [0.7, 0.58, 0.42], 1.0, 0.8);
        }
      } else {
        if (!S.finished) S.time += dt;
        const sub = 2;
        for (let i = 0; i < sub; i++) physics(dt / sub);
        for (const [i, s] of world.spots.entries()) {
          if (!s.collected && Math.hypot(s.x - S.x, s.z - S.z) < 19) collect(s, i);
        }
        if (cardT > 0) { cardT -= dt; if (cardT <= 0) $('card').classList.remove('show'); }
      }
      if (playMode !== 'race' || race.state !== 'OPENING') {
        updateHud();
      }
    }

    syncCamPadUI();
    stepParticles(dt);
    if (playMode === 'freedrive' && screenState === 'playing') updateCar();
    updateCamera(dt);
    const active = getActiveCarState();
    world.update(dt, tAll, camera, active.pos);
    renderer.render(scene, camera);

    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      $('perf').textContent = `${Math.round(fpsN / fpsAcc)} FPS / ${renderer.info.render.calls} draw / ${(renderer.info.render.triangles / 1000).toFixed(0)}k tri`;
      fpsAcc = 0; fpsN = 0;
    }
  }

  frame();
  window.__game = {
    S, race, commentary, online, world, scene, renderer, camera,
    keys, touchInput, tourInput, TOUR_CFG, camOrbit, resetCamOrbit, releaseCamOrbit, isCamPadPlayable,
    get playMode() { return playMode; },
    get screenState() { return screenState; },
    get selectedCourseId() { return selectedCourseId; },
    get settingsOpen() { return settingsOpen; },
    get hornCount() { return hornCount; },
    applyPlayMode, applyCtrlMode, selectCourse, openCourseSelect,
    openOnlineScreen, leaveOnlineToTitle, hostStartOnlineRace, returnToOnlineLobby,
    backToTitle, startRace, startFreeDrive, respawn,
    openSettings, closeSettings, playHorn, skipOpening,
  };
}

main().catch((e) => {
  console.error(e);
  const m = document.getElementById('loadmsg');
  if (m) m.textContent = 'エラー: ' + e.message;
});
