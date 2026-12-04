// 糸島トゥクトゥク レース実況モジュール（パターン実況エンジン・API不要）
// - 3モード切替: text（テキストのみ・初期値）／ voice（テキスト＋speechSynthesis音声）／ off（オフ）
// - 糸島カート commentary.js 参照実装のキュー・状況検知・音声合成を流用
import { SPOTS } from './geo.js';
import { fallbackEmotionForEvent, estimateDisplayMs } from './booth_logic.js';
import { PatternCommentaryEngine, SPEAKERS } from './commentaryPatterns.js';

export const COMMENTARY_MODES = Object.freeze({
  TEXT: 'text',
  VOICE: 'voice',
  OFF: 'off',
});

export const VALID_MODES = Object.freeze([
  COMMENTARY_MODES.TEXT,
  COMMENTARY_MODES.VOICE,
  COMMENTARY_MODES.OFF,
]);

export const STORAGE_KEY_COMMENTARY_MODE = 'itoshima_commentary_mode';
export const DEFAULT_MAX_SPEECH_QUEUE = 2;
export const DEFAULT_MAX_FEED_ITEMS = 6;

export const EVENT_PRIORITIES = Object.freeze({
  race_finish: 100,
  banter_reply: 95,
  crash: 88,
  final_lap: 86,
  best_lap: 85,
  big_rank_change: 84,
  lead_change: 84,
  spin: 80,
  lap_complete: 76,
  off_course: 72,
  rank_change: 70,
  mini_turbo: 62,
  race_start: 58,
  spot_enter: 45,
  banter: 35,
  periodic: 20,
});

export function getSpeedBand(speedMs) {
  const kmh = Math.round(Math.abs(Number(speedMs) || 0) * 3.6);
  let band = '停止';
  if (kmh >= 110) band = '超高速(ターボ)';
  else if (kmh >= 80) band = '高速';
  else if (kmh >= 40) band = '中速';
  else if (kmh >= 8) band = '低速';
  return { kmh, band };
}

export function findNearestSpot(x, z, spots = SPOTS, maxDist = 240) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Array.isArray(spots) || spots.length === 0) {
    return null;
  }
  let best = null;
  let bestDist = maxDist;
  for (const spot of spots) {
    const d = Math.hypot((spot.x || 0) - x, (spot.z || 0) - z);
    if (d < bestDist) {
      bestDist = d;
      best = { id: spot.id, name: spot.name, distM: Math.round(d) };
    }
  }
  return best;
}

export function buildRaceSnapshot(race, event = null, _recentItems = [], spots = SPOTS) {
  if (!race || !race.player || !Array.isArray(race.racers)) {
    return null;
  }

  const player = race.player;
  const totalLaps = Number(race.totalLaps) || 3;
  const currentLap = Math.min(totalLaps, (Number(player.lap) || 0) + 1);
  const elapsedSec = Math.round((Number(race.raceTime) || 0) * 10) / 10;

  const sorted = [...race.racers].sort((a, b) => (a.rank || 99) - (b.rank || 99));
  const leaderProg = sorted[0]?.totalProgress ?? 0;

  const standings = sorted.map((r) => ({
    r: r.rank,
    name: r.name,
    lap: Math.min(totalLaps, (r.lap || 0) + 1),
    gapM: Math.max(0, Math.round(leaderProg - (r.totalProgress || 0))),
    ...(r === player ? { you: true } : {}),
  }));

  const nearbyRivals = [];
  for (const r of sorted) {
    if (r === player) continue;
    const diffM = Math.round((r.totalProgress || 0) - (player.totalProgress || 0));
    if (Math.abs(diffM) <= 65) {
      nearbyRivals.push({
        name: r.name,
        r: r.rank,
        pos: diffM >= 0 ? '前' : '後',
        m: Math.abs(diffM),
      });
    }
  }
  nearbyRivals.sort((a, b) => a.m - b.m);

  const speed = getSpeedBand(player.speed);
  const spot = findNearestSpot(player.x, player.z, spots, 240);

  const flags = [];
  if (player.boostTimer > 0) flags.push('ターボ加速中');
  if (player.isOffCourse) flags.push('コース外');
  if (race.isWrongWay) flags.push('逆走中');

  const snapshot = {
    course: race.course?.name || race.currentCourseId || '糸島半島一周GP',
    t: elapsedSec,
    lap: `${currentLap}/${totalLaps}`,
    rank: player.rank,
    totalRacers: race.racers.length,
    speed: `${speed.kmh}km/h(${speed.band})`,
    standings,
    nearby: nearbyRivals.slice(0, 3),
    spot: spot ? spot.name : null,
    event: event
      ? {
          type: event.type,
          ...(event.detail ? { detail: event.detail } : {}),
        }
      : { type: 'periodic' },
  };
  if (flags.length > 0) snapshot.state = flags;
  return snapshot;
}

export class SpeechQueue {
  constructor({
    synth = typeof globalThis !== 'undefined' && globalThis.speechSynthesis ? globalThis.speechSynthesis : null,
    UtteranceCtor = typeof globalThis !== 'undefined' && globalThis.SpeechSynthesisUtterance
      ? globalThis.SpeechSynthesisUtterance
      : null,
    maxQueue = DEFAULT_MAX_SPEECH_QUEUE,
  } = {}) {
    this.synth = synth;
    this.UtteranceCtor = UtteranceCtor;
    this.maxQueue = Math.max(1, maxQueue);
    this.queue = [];
    this.speaking = false;
    this.unlocked = false;
    this.spokenCount = 0;
    this.droppedCount = 0;
  }

  isSupported() {
    return Boolean(this.synth && typeof this.synth.speak === 'function' && this.UtteranceCtor);
  }

  unlock() {
    this.unlocked = true;
    if (!this.isSupported()) return false;
    try {
      if (typeof this.synth.getVoices === 'function') this.synth.getVoices();
      if (typeof this.synth.resume === 'function') this.synth.resume();
    } catch {
      // ignore autoplay restriction errors gracefully
    }
    return true;
  }

  pickJapaneseVoice() {
    if (!this.synth || typeof this.synth.getVoices !== 'function') return null;
    const voices = this.synth.getVoices() || [];
    if (!voices.length) return null;
    return (
      voices.find((v) => /^ja[-_]JP$/i.test(v?.lang || '')) ||
      voices.find((v) => /^ja\b/i.test(v?.lang || '')) ||
      null
    );
  }

  enqueue(text, { speaker = SPEAKERS.ANNOUNCER } = {}) {
    const clean = String(text || '').trim();
    if (!clean || !this.isSupported() || !this.unlocked) return false;

    this.queue.push({ text: clean, speaker });
    while (this.queue.length > this.maxQueue) {
      this.queue.shift();
      this.droppedCount += 1;
    }

    if (!this.speaking) this._speakNext();
    return true;
  }

  _speakNext() {
    if (!this.isSupported() || this.queue.length === 0) {
      this.speaking = false;
      return;
    }
    const nextItem = this.queue.shift();
    const nextText = typeof nextItem === 'string' ? nextItem : nextItem.text;
    const speaker = typeof nextItem === 'object' && nextItem ? nextItem.speaker : SPEAKERS.ANNOUNCER;
    this.speaking = true;

    try {
      const utter = new this.UtteranceCtor(nextText);
      utter.lang = 'ja-JP';
      if (speaker === SPEAKERS.COMMENTATOR) {
        utter.rate = 1.04;
        utter.pitch = 0.86;
      } else {
        utter.rate = 1.15;
        utter.pitch = 1.05;
      }
      const jaVoice = this.pickJapaneseVoice();
      if (jaVoice) utter.voice = jaVoice;

      const finish = () => {
        this.speaking = false;
        this._speakNext();
      };
      utter.onend = finish;
      utter.onerror = finish;
      this.spokenCount += 1;
      this.synth.speak(utter);
    } catch {
      this.speaking = false;
    }
  }

  clear() {
    this.queue = [];
    this.speaking = false;
    if (this.synth && typeof this.synth.cancel === 'function') {
      try {
        this.synth.cancel();
      } catch {
        // ignore
      }
    }
  }
}

export class CommentaryManager {
  constructor(options = {}) {
    this.storage =
      options.storage !== undefined
        ? options.storage
        : typeof globalThis !== 'undefined' && globalThis.localStorage
          ? globalThis.localStorage
          : null;
    this.nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => Date.now();
    this.rng = typeof options.rng === 'function' ? options.rng : Math.random;
    this.spots = options.spots || SPOTS;
    this.maxFeedItems = options.maxFeedItems ?? DEFAULT_MAX_FEED_ITEMS;
    this.speakDurationMs = options.speakDurationMs ?? null;
    this.staleEventMs = options.staleEventMs ?? 10000;

    this.onCommentary = typeof options.onCommentary === 'function' ? options.onCommentary : null;
    this.onStatusChange = typeof options.onStatusChange === 'function' ? options.onStatusChange : null;

    this.speech = options.speechQueue || new SpeechQueue({ maxQueue: DEFAULT_MAX_SPEECH_QUEUE });
    this.patternEngine =
      options.patternEngine ||
      new PatternCommentaryEngine({
        idCooldownMs: options.idCooldownMs,
        categoryCooldownMs: options.categoryCooldownMs,
        historySize: options.historySize,
        rng: this.rng,
        spots: this.spots,
      });

    const saved = this._readStorage(STORAGE_KEY_COMMENTARY_MODE);
    this.mode = VALID_MODES.includes(saved) ? saved : (options.defaultMode || COMMENTARY_MODES.TEXT);
    this.voiceEnabled = this.mode === COMMENTARY_MODES.VOICE;

    this.raceRef = null;
    this.active = false;
    this.paused = false;

    this.snapshotAccSec = 0;
    this.nextPeriodicIntervalSec = this.patternEngine.rollNextPeriodicSec();
    this.banterAccSec = 0;
    this.nextBanterIntervalSec = 15 + this.rng() * 6;
    this.speakingUntilMs = 0;
    this.emittedCountThisRace = 0;
    this.pendingQueue = [];
    this.feed = [];
    this.lastObservedRank = null;
    this.lastLeaderName = null;
    this.rankDebounceTimer = 0;
    this.pendingRankChange = null;
    this.lastVisitedSpotId = null;
    this.lastSpotEventAt = -Infinity;
    this.offCourseHoldSec = 0;
    this.lastOffCourseEventAt = -Infinity;
    this.wasDriftingHard = false;
    this.lastSpinEventAt = -Infinity;
    this.raceEpoch = 0;
  }

  _readStorage(key) {
    try {
      return this.storage && typeof this.storage.getItem === 'function' ? this.storage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  _writeStorage(key, value) {
    try {
      if (this.storage && typeof this.storage.setItem === 'function') this.storage.setItem(key, String(value));
    } catch {
      // ignore
    }
  }

  getMode() {
    return this.mode;
  }

  isVoiceEnabled() {
    return this.mode === COMMENTARY_MODES.VOICE;
  }

  setMode(nextMode, { fromUserGesture = false } = {}) {
    if (!VALID_MODES.includes(nextMode)) return this.mode;
    this.mode = nextMode;
    this.voiceEnabled = nextMode === COMMENTARY_MODES.VOICE;
    this._writeStorage(STORAGE_KEY_COMMENTARY_MODE, this.mode);

    if (nextMode === COMMENTARY_MODES.OFF) {
      this.pendingQueue = [];
      this.speakingUntilMs = 0;
      this.speech.clear();
    } else if (nextMode === COMMENTARY_MODES.VOICE) {
      if (fromUserGesture) this.speech.unlock();
    } else {
      this.speech.clear();
    }

    if (this.onStatusChange) this.onStatusChange(this.getStatusInfo());
    return this.mode;
  }

  cycleMode(options = { fromUserGesture: true }) {
    const idx = VALID_MODES.indexOf(this.mode);
    const next = VALID_MODES[(idx + 1) % VALID_MODES.length];
    return this.setMode(next, options);
  }

  getStatusInfo() {
    const labels = {
      [COMMENTARY_MODES.TEXT]: 'テキスト実況',
      [COMMENTARY_MODES.VOICE]: 'テキスト＋音声',
      [COMMENTARY_MODES.OFF]: '実況オフ',
    };
    return {
      mode: this.mode,
      voiceEnabled: this.voiceEnabled,
      label: labels[this.mode] || 'テキスト実況',
      feedCount: this.feed.length,
      emittedCount: this.emittedCountThisRace,
    };
  }

  getFeed() {
    return [...this.feed];
  }

  startRace(race, { fromUserGesture = false } = {}) {
    this.raceRef = race || null;
    this.raceEpoch += 1;
    this.active = Boolean(race);
    this.paused = false;
    this.snapshotAccSec = 0;
    this.patternEngine.reset();
    this.nextPeriodicIntervalSec = this.patternEngine.rollNextPeriodicSec();
    this.banterAccSec = 0;
    this.nextBanterIntervalSec = 15 + this.rng() * 6;
    this.speakingUntilMs = 0;
    this.emittedCountThisRace = 0;
    this.pendingQueue = [];
    this.feed = [];
    this.lastObservedRank = race?.player?.rank ?? null;
    const sorted = Array.isArray(race?.racers)
      ? [...race.racers].sort((a, b) => (a.rank || 99) - (b.rank || 99))
      : [];
    this.lastLeaderName = sorted[0]?.name || null;
    this.rankDebounceTimer = 0;
    this.pendingRankChange = null;
    const initialSpot = race?.player ? findNearestSpot(race.player.x, race.player.z, this.spots, 200) : null;
    this.lastVisitedSpotId = initialSpot?.id || null;
    this.lastSpotEventAt = -Infinity;
    this.offCourseHoldSec = 0;
    this.lastOffCourseEventAt = -Infinity;
    this.wasDriftingHard = false;
    this.lastSpinEventAt = -Infinity;
    this.speech.clear();

    if (fromUserGesture && this.mode === COMMENTARY_MODES.VOICE) {
      this.speech.unlock();
    }
    if (this.onStatusChange) this.onStatusChange(this.getStatusInfo());
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) this.speech.clear();
  }

  isCurrentlySpeaking(now = this.nowFn()) {
    if (now < this.speakingUntilMs) return true;
    if (this.voiceEnabled && this.speech.isSupported() && this.speech.unlocked && this.speech.speaking) {
      return true;
    }
    return false;
  }

  notifyEvent(type, detail = null, race = this.raceRef) {
    if (race) this.raceRef = race;
    if (this.mode === COMMENTARY_MODES.OFF || !this.raceRef) return false;

    const now = this.nowFn();
    let priority = EVENT_PRIORITIES[type] ?? EVENT_PRIORITIES.periodic;
    let summary = '';

    if (type === 'race_start') {
      summary = detail?.rocketStart ? 'ロケットスタート成功！' : 'レーススタート！';
    } else if (type === 'crash') {
      summary = `${detail?.targetName || 'プレイヤー'}が障害物に接触！`;
      if (detail?.targetIsPlayer) priority += 6;
      this.lastSpinEventAt = now;
    } else if (type === 'spin') {
      summary = `${detail?.targetName || 'プレイヤー'}が大きくスライド！`;
    } else if (type === 'off_course') {
      summary = `${detail?.targetName || 'プレイヤー'}がコース外へ膨らんだ！`;
    } else if (type === 'mini_turbo') {
      summary = `${detail?.racerName || 'プレイヤー'}がミニターボ発動！`;
    } else if (type === 'lap_complete') {
      if (detail?.isFinalLap) {
        priority = EVENT_PRIORITIES.final_lap;
        summary = 'ファイナルラップ突入！';
      } else if (detail?.isBestLap) {
        priority = EVENT_PRIORITIES.best_lap;
        summary = '自己ベストラップ更新！';
      } else {
        summary = `${detail?.lap || ''}周目完了`;
      }
    } else if (type === 'rank_change' || type === 'lead_change') {
      const fromR = detail?.fromRank;
      const toR = detail?.toRank;
      const diff = (fromR || 0) - (toR || 0);
      if (type === 'lead_change' || toR === 1 || fromR === 1 || Math.abs(diff) >= 2) {
        priority = EVENT_PRIORITIES.big_rank_change;
      }
      summary = type === 'lead_change' ? '首位交代！' : diff > 0 ? `${fromR}位→${toR}位浮上！` : `${fromR}位→${toR}位後退`;
    } else if (type === 'spot_enter') {
      summary = `${detail?.spotName || ''}付近`;
    } else if (type === 'banter') {
      summary = 'ブース掛け合い';
    } else if (type === 'race_finish') {
      summary = `${detail?.rank || ''}位ゴール！`;
    } else {
      summary = '定期状況';
    }

    this._enqueueEvent({
      type,
      detail: summary,
      rawDetail: detail ? { ...detail } : null,
      priority,
      createdAt: now,
      emotionFallback: fallbackEmotionForEvent(type, detail),
    });
    return true;
  }

  _enqueueEvent(evt) {
    const existingIdx = this.pendingQueue.findIndex((e) => e.type === evt.type);
    if (existingIdx >= 0) {
      if (evt.priority >= this.pendingQueue[existingIdx].priority) {
        this.pendingQueue[existingIdx] = evt;
      }
    } else {
      this.pendingQueue.push(evt);
    }
    this.pendingQueue.sort((a, b) => b.priority - a.priority || b.createdAt - a.createdAt);
    if (this.pendingQueue.length > 8) this.pendingQueue.length = 8;
  }

  update(dt, race = this.raceRef) {
    if (race) this.raceRef = race;
    if (this.mode === COMMENTARY_MODES.OFF || !this.active || this.paused || !this.raceRef) return;

    const r = this.raceRef;
    const isRacing = r.state === 'RACING';
    const isFinished = r.state === 'FINISHED';

    if (isRacing) {
      // 1. 順位変動検知（0.45秒デバウンス）
      const curRank = r.player?.rank;
      if (typeof curRank === 'number') {
        if (this.lastObservedRank === null) {
          this.lastObservedRank = curRank;
        } else if (curRank !== this.lastObservedRank) {
          const prevRank = this.lastObservedRank;
          const swappedRival = Array.isArray(r.racers)
            ? r.racers.find((x) => x !== r.player && x.rank === prevRank)
            : null;
          this.pendingRankChange = {
            fromRank: prevRank,
            toRank: curRank,
            rivalName: swappedRival?.name || null,
            leadChanged: curRank === 1 || prevRank === 1,
          };
          this.rankDebounceTimer = 0.45;
          this.lastObservedRank = curRank;
        }
      }
      if (this.pendingRankChange) {
        this.rankDebounceTimer -= dt;
        if (this.rankDebounceTimer <= 0) {
          const rc = this.pendingRankChange;
          this.pendingRankChange = null;
          this.notifyEvent('rank_change', rc, r);
        }
      }

      const now = this.nowFn();
      const p = r.player;

      // 2. 先頭交代（AI同士含む）
      if (Array.isArray(r.racers) && r.racers.length >= 2) {
        const leader = [...r.racers].sort((a, b) => (a.rank || 99) - (b.rank || 99))[0];
        if (leader?.name) {
          if (
            this.lastLeaderName &&
            leader.name !== this.lastLeaderName &&
            !this.pendingRankChange &&
            p?.rank !== 1
          ) {
            this.notifyEvent('lead_change', { leaderName: leader.name, leadChanged: true }, r);
          }
          this.lastLeaderName = leader.name;
        }
      }

      // 3. コース外継続検知（1.4秒以上、クールダウン18秒）
      if (p?.isOffCourse && Math.abs(Number(p.speed) || 0) > 3.0) {
        this.offCourseHoldSec += dt;
        if (this.offCourseHoldSec >= 1.4 && now - this.lastOffCourseEventAt >= 18000) {
          this.lastOffCourseEventAt = now;
          this.offCourseHoldSec = 0;
          this.notifyEvent('off_course', { targetName: p.name, targetIsPlayer: true, kind: 'off_course' }, r);
        }
      } else {
        this.offCourseHoldSec = Math.max(0, this.offCourseHoldSec - dt * 2);
      }

      // 4. 強スライド検知
      const hardSlide = (Number(p?.driftMag) || 0) > 7.5 && Math.abs(Number(p?.speed) || 0) > 8.0;
      if (hardSlide && !this.wasDriftingHard && now - this.lastSpinEventAt >= 12000) {
        this.lastSpinEventAt = now;
        this.notifyEvent('spin', { targetName: p?.name, targetIsPlayer: true, kind: 'spin' }, r);
      }
      this.wasDriftingHard = hardSlide;

      // 5. 実在名所スポット進入検知
      if ((Number(r.raceTime) || 0) > 3.0 && p) {
        const spot = findNearestSpot(p.x, p.z, this.spots, 195);
        if (spot && spot.id !== this.lastVisitedSpotId) {
          this.lastVisitedSpotId = spot.id;
          if (now - this.lastSpotEventAt >= 14000) {
            this.lastSpotEventAt = now;
            this.notifyEvent('spot_enter', { spotId: spot.id, spotName: spot.name }, r);
          }
        }
      }

      // 6. ブース掛け合い定期評価
      this.banterAccSec += dt;
      if (this.banterAccSec >= this.nextBanterIntervalSec) {
        this.banterAccSec = 0;
        this.nextBanterIntervalSec = 16 + this.rng() * 6;
        this.notifyEvent('banter', null, r);
      }

      // 7. 定期状況読み（5.0〜10.0秒間隔）
      this.snapshotAccSec += dt;
      if (this.snapshotAccSec >= this.nextPeriodicIntervalSec) {
        this.snapshotAccSec = 0;
        this.nextPeriodicIntervalSec = this.patternEngine.rollNextPeriodicSec();
        this.notifyEvent('periodic', null, r);
      }
    }

    if (isRacing || isFinished) {
      this.flushQueue();
    }
  }

  _emitCommentaryEntry(entry, now = this.nowFn()) {
    this.emittedCountThisRace += 1;
    const speakMs = this.speakDurationMs !== null ? this.speakDurationMs : estimateDisplayMs(entry.text);
    this.speakingUntilMs = now + Math.max(0, speakMs);

    this.feed.push(entry);
    if (this.feed.length > this.maxFeedItems) this.feed.shift();

    if (this.onCommentary) this.onCommentary(entry, this.getFeed());
    if (this.voiceEnabled && !this.paused) {
      this.speech.enqueue(entry.text, { speaker: entry.speaker || SPEAKERS.ANNOUNCER });
    }
    return entry;
  }

  flushQueue() {
    if (this.mode === COMMENTARY_MODES.OFF || !this.raceRef || this.paused) return null;
    const now = this.nowFn();
    if (this.isCurrentlySpeaking(now)) return null;

    this.pendingQueue = this.pendingQueue.filter(
      (e) =>
        e.type === 'race_finish' ||
        e.type === 'banter_reply' ||
        now - e.createdAt <= this.staleEventMs
    );
    if (this.pendingQueue.length === 0) return null;

    const nextEvent = this.pendingQueue.shift();
    const snapshot = buildRaceSnapshot(this.raceRef, nextEvent, [], this.spots);
    if (!snapshot) return null;

    const selected = this.patternEngine.selectForEvent({
      event: nextEvent,
      snapshot,
      race: this.raceRef,
      recentItems: [],
      nowMs: now,
    });
    if (!selected) return null;

    if (selected.followUpId) {
      this._enqueueEvent({
        type: 'banter_reply',
        detail: '掛け合い返答',
        rawDetail: { ...(nextEvent.rawDetail || {}), replyId: selected.followUpId },
        priority: EVENT_PRIORITIES.banter_reply,
        createdAt: now,
        emotionFallback: 'neutral',
      });
    }

    const entry = {
      id: `${this.raceEpoch}-pat-${this.emittedCountThisRace + 1}`,
      patternId: selected.patternId,
      category: selected.category,
      subCategory: selected.subCategory,
      text: selected.text,
      excitement: selected.excitement,
      eventType: nextEvent.type,
      emotion: selected.emotion,
      speaker: selected.speaker,
      source: 'pattern',
      elapsedSec: snapshot.t,
      createdAt: now,
    };
    return this._emitCommentaryEntry(entry, now);
  }
}
