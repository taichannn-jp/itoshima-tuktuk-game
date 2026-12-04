// 糸島トゥクトゥク P2Pオンライン対戦モジュール（PeerJS 公開ブローカー + Google STUN・ホスト権威型）
// 相対パス運用（ローカル同梱 ./js/peerjs.min.js）・オフライン安全性（必要時のみ遅延ロード）

const PEERJS_LIB_PATH = './js/peerjs.min.js';

const PEER_PREFIX = 'itoshima-tt-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 6;
const SYNC_INTERVAL_MS = 70; // ~14.3Hz (12-15Hz仕様準拠)
const HEARTBEAT_TIMEOUT_MS = 6500;

export const ONLINE_STATUS = Object.freeze({
  IDLE: 'idle',
  LOADING_LIB: 'loading_lib',
  CONNECTING: 'connecting',
  LOBBY: 'lobby',
  RACING: 'racing',
  ERROR: 'error',
});

let peerLoadPromise = null;

export function loadPeerJS(timeoutMs = 8000) {
  if (typeof window !== 'undefined' && typeof window.Peer === 'function') {
    return Promise.resolve(window.Peer);
  }
  if (peerLoadPromise) return peerLoadPromise;

  const loadScript = (url) =>
    new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        s.remove();
        reject(new Error(`Script timeout: ${url}`));
      }, timeoutMs);
      s.onload = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (typeof window.Peer === 'function') resolve(window.Peer);
        else reject(new Error('Peer constructor missing'));
      };
      s.onerror = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        s.remove();
        reject(new Error(`Script load failed: ${url}`));
      };
      document.head.appendChild(s);
    });

  peerLoadPromise = loadScript(PEERJS_LIB_PATH).catch((err) => {
    peerLoadPromise = null;
    throw err || new Error('PeerJS library unavailable');
  });

  return peerLoadPromise;
}

export function generateRoomCode(len = 6) {
  let code = '';
  for (let i = 0; i < len; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export function normalizeRoomCode(raw) {
  let s = String(raw || '').trim().toUpperCase();
  if (s.startsWith(PEER_PREFIX.toUpperCase())) {
    s = s.slice(PEER_PREFIX.length);
  }
  return s.replace(/[^A-Z0-9]/g, '');
}

function makePeerOptions() {
  return {
    host: '0.peerjs.com',
    port: 443,
    path: '/',
    secure: true,
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    },
    debug: 1,
  };
}

function sanitizeName(raw, fallback) {
  const clean = String(raw || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 12);
  return clean || fallback;
}

export class OnlineManager {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.peer = null;
    this.role = null; // 'host' | 'guest' | null
    this.status = ONLINE_STATUS.IDLE;
    this.roomCode = '';
    this.myPeerId = '';
    this.mySlot = 0;
    this.myName = '';
    this.courseId = 'maebara';
    this.inRace = false;

    // Host state
    this.clients = new Map(); // peerId -> { peerId, conn, slot, name, lastSeenAt, disconnected }
    this.slots = []; // [{ slot, peerId, name, isHost, isAI }]

    // Guest state
    this.hostConn = null;
    this.lastHostSeenAt = 0;

    // Intervals
    this.syncTimer = null;
    this.watchdogTimer = null;
    this.seq = 0;
  }

  _emitStatus(status, message = '') {
    this.status = status;
    if (this.cb.onStatusChange) this.cb.onStatusChange(status, message);
  }

  _emitError(code, message) {
    if (this.cb.onError) this.cb.onError(code, message);
  }

  _emitLobby() {
    if (this.cb.onLobbyUpdate) {
      this.cb.onLobbyUpdate({
        role: this.role,
        roomCode: this.roomCode,
        mySlot: this.mySlot,
        courseId: this.courseId,
        players: this.slots.map((s) => ({ ...s })),
        inRace: this.inRace,
      });
    }
  }

  disconnect(reason = 'local_leave') {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }

    if (this.hostConn) {
      try { this.hostConn.close(); } catch {}
      this.hostConn = null;
    }
    for (const c of this.clients.values()) {
      try { c.conn.close(); } catch {}
    }
    this.clients.clear();

    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }

    const prevRole = this.role;
    this.role = null;
    this.roomCode = '';
    this.myPeerId = '';
    this.mySlot = 0;
    this.slots = [];
    this.inRace = false;
    this.seq = 0;
    this._emitStatus(ONLINE_STATUS.IDLE, reason);
    return prevRole;
  }

  async createRoom({ playerName = '', courseId = 'maebara' } = {}) {
    this.disconnect('reset');
    this._emitStatus(ONLINE_STATUS.LOADING_LIB, 'PeerJS ライブラリを読み込み中…');

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this._emitStatus(ONLINE_STATUS.ERROR, 'オフライン');
      this._emitError(
        'OFFLINE',
        '現在はオフラインです。オンライン対戦にはインターネット接続が必要です。オフライン対戦（AI戦）は通常どおり遊べます。'
      );
      return false;
    }

    let PeerCtor;
    try {
      PeerCtor = await loadPeerJS();
    } catch {
      this._emitStatus(ONLINE_STATUS.ERROR, 'ライブラリ読み込み失敗');
      this._emitError(
        'LIB_FAILED',
        'PeerJSライブラリの読み込みに失敗しました。オフライン対戦（AI戦）は通常どおり遊べます。'
      );
      return false;
    }

    this.role = 'host';
    this.courseId = courseId || 'maebara';
    this.myName = sanitizeName(playerName, 'プレイヤー1');
    this._emitStatus(ONLINE_STATUS.CONNECTING, 'ルームを作成中…');

    const tryCreate = (attempt = 0) =>
      new Promise((resolve, reject) => {
        if (attempt > 4) {
          reject(new Error('ROOM_ID_COLLISION'));
          return;
        }
        const code = generateRoomCode(6);
        const fullId = `${PEER_PREFIX}${code}`;
        const peer = new PeerCtor(fullId, makePeerOptions());
        let settled = false;

        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          try { peer.destroy(); } catch {}
          reject(new Error('BROKER_TIMEOUT'));
        }, 12000);

        peer.on('open', (id) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.peer = peer;
          this.roomCode = code;
          this.myPeerId = id;
          this.mySlot = 0;
          this.slots = [
            { slot: 0, peerId: id, name: this.myName, isHost: true, isAI: false },
          ];
          this._bindHostPeerEvents(peer);
          this._startWatchdog();
          this._emitStatus(ONLINE_STATUS.LOBBY, '待機中（参加受付中）');
          this._emitLobby();
          resolve(true);
        });

        peer.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            try { peer.destroy(); } catch {}
            if (err && err.type === 'unavailable-id') {
              tryCreate(attempt + 1).then(resolve, reject);
            } else {
              reject(err || new Error('PEER_ERROR'));
            }
          }
        });
      });

    try {
      await tryCreate(0);
      return true;
    } catch (err) {
      this.disconnect('create_failed');
      this._emitStatus(ONLINE_STATUS.ERROR, '作成失敗');
      this._emitError(
        'BROKER_ERROR',
        `ルーム作成に失敗しました（${err?.message || 'ブローカー接続エラー'}）。接続できない場合はネットワーク環境を変えてください。`
      );
      return false;
    }
  }

  _bindHostPeerEvents(peer) {
    peer.on('connection', (conn) => {
      this._handleIncomingGuest(conn);
    });
    peer.on('disconnected', () => {
      if (this.role === 'host' && this.peer && !this.peer.destroyed) {
        this._emitStatus(ONLINE_STATUS.CONNECTING, 'シグナリング再接続中…');
        try { this.peer.reconnect(); } catch {}
      }
    });
    peer.on('error', (err) => {
      if (this.role === 'host') {
        this._emitError('PEER_RUNTIME', `通信エラー: ${err?.type || err?.message || '不明'}`);
      }
    });
  }

  _findFreeSlot() {
    const used = new Set(this.slots.map((s) => s.slot));
    for (let i = 1; i < MAX_PLAYERS; i++) {
      if (!used.has(i)) return i;
    }
    return -1;
  }

  _handleIncomingGuest(conn) {
    if (!conn) return;
    const peerId = conn.peer;

    conn.on('open', () => {
      // 満員 or レース中の参加拒否
      if (this.inRace) {
        try {
          conn.send({ type: 'JOIN_REJECT', reason: 'RACE_IN_PROGRESS', message: 'このルームは現在レース中です。' });
        } catch {}
        setTimeout(() => { try { conn.close(); } catch {} }, 200);
        return;
      }
      const freeSlot = this._findFreeSlot();
      if (freeSlot < 0) {
        try {
          conn.send({ type: 'JOIN_REJECT', reason: 'ROOM_FULL', message: 'このルームは満員（最大6台）です。' });
        } catch {}
        setTimeout(() => { try { conn.close(); } catch {} }, 200);
        return;
      }

      const defaultName = `プレイヤー${freeSlot + 1}`;
      const client = {
        peerId,
        conn,
        slot: freeSlot,
        name: defaultName,
        lastSeenAt: Date.now(),
        disconnected: false,
      };
      this.clients.set(peerId, client);
      this.slots.push({
        slot: freeSlot,
        peerId,
        name: defaultName,
        isHost: false,
        isAI: false,
      });
      this.slots.sort((a, b) => a.slot - b.slot);

      try {
        conn.send({
          type: 'JOIN_ACCEPT',
          roomCode: this.roomCode,
          slot: freeSlot,
          courseId: this.courseId,
          players: this.slots.map((s) => ({ ...s })),
        });
      } catch {}
      this._broadcastLobbyState();
    });

    conn.on('data', (msg) => {
      const client = this.clients.get(peerId);
      if (!client || !msg || typeof msg !== 'object') return;
      client.lastSeenAt = Date.now();
      this._handleHostMessage(client, msg);
    });

    const onClose = () => {
      const client = this.clients.get(peerId);
      if (!client) return;
      this._handleGuestLeft(client);
    };
    conn.on('close', onClose);
    conn.on('error', onClose);
  }

  _handleGuestLeft(client) {
    if (!client || client.disconnected) return;
    client.disconnected = true;
    this.clients.delete(client.peerId);

    if (this.inRace) {
      // レース中の途中切断：AI操作へ引き継ぎ
      const slotEntry = this.slots.find((s) => s.slot === client.slot);
      if (slotEntry) {
        slotEntry.isAI = true;
        slotEntry.disconnected = true;
      }
      if (this.cb.onPlayerDisconnectedInRace) {
        this.cb.onPlayerDisconnectedInRace(client.slot, client.name);
      }
      this.broadcast({
        type: 'PLAYER_LEFT_AI',
        slot: client.slot,
        name: client.name,
      });
    } else {
      this.slots = this.slots.filter((s) => s.slot !== client.slot);
      this._broadcastLobbyState();
    }
  }

  _handleHostMessage(client, msg) {
    if (msg.type === 'HELLO') {
      const fallback = `プレイヤー${client.slot + 1}`;
      const nextName = sanitizeName(msg.name, fallback);
      client.name = nextName;
      const entry = this.slots.find((s) => s.slot === client.slot);
      if (entry) entry.name = nextName;
      this._broadcastLobbyState();
    } else if (msg.type === 'PLAYER_NAME') {
      const fallback = `プレイヤー${client.slot + 1}`;
      const nextName = sanitizeName(msg.name, fallback);
      client.name = nextName;
      const entry = this.slots.find((s) => s.slot === client.slot);
      if (entry) entry.name = nextName;
      this._broadcastLobbyState();
    } else if (msg.type === 'CLIENT_STATE') {
      if (this.cb.onClientState) this.cb.onClientState(client.slot, msg);
    } else if (msg.type === 'USE_ITEM') {
      if (this.cb.onClientUseItem) this.cb.onClientUseItem(client.slot, Boolean(msg.backwards));
    } else if (msg.type === 'HORN') {
      this.broadcast({ type: 'GAME_EVENT', kind: 'horn', slot: client.slot }, client.peerId);
    } else if (msg.type === 'PING') {
      try { client.conn.send({ type: 'PONG', t: msg.t }); } catch {}
    }
  }

  _broadcastLobbyState() {
    this._emitLobby();
    this.broadcast({
      type: 'LOBBY_STATE',
      roomCode: this.roomCode,
      courseId: this.courseId,
      players: this.slots.map((s) => ({ ...s })),
    });
  }

  async joinRoom(rawCode, { playerName = '' } = {}) {
    const code = normalizeRoomCode(rawCode);
    if (!/^[A-Z0-9]{5,6}$/.test(code)) {
      this._emitError('INVALID_CODE', 'ルームコード（英数字 5〜6 文字）を入力してください。');
      return false;
    }

    this.disconnect('reset');
    this._emitStatus(ONLINE_STATUS.LOADING_LIB, 'PeerJS ライブラリを読み込み中…');

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this._emitStatus(ONLINE_STATUS.ERROR, 'オフライン');
      this._emitError(
        'OFFLINE',
        '現在はオフラインです。オンライン対戦にはインターネット接続が必要です。オフライン対戦（AI戦）は通常どおり遊べます。'
      );
      return false;
    }

    let PeerCtor;
    try {
      PeerCtor = await loadPeerJS();
    } catch {
      this._emitStatus(ONLINE_STATUS.ERROR, 'ライブラリ読み込み失敗');
      this._emitError(
        'LIB_FAILED',
        'PeerJSライブラリの読み込みに失敗しました。オフライン対戦（AI戦）は通常どおり遊べます。'
      );
      return false;
    }

    this.role = 'guest';
    this.roomCode = code;
    this.myName = sanitizeName(playerName, '');
    this._emitStatus(ONLINE_STATUS.CONNECTING, `ルーム ${code} へ接続中…`);

    const hostPeerId = `${PEER_PREFIX}${code}`;

    return new Promise((resolve) => {
      const peer = new PeerCtor(undefined, makePeerOptions());
      this.peer = peer;
      let settled = false;
      let conn = null;

      const fail = (errCode, msg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.disconnect('join_failed');
        this._emitStatus(ONLINE_STATUS.ERROR, '接続失敗');
        this._emitError(errCode, msg);
        resolve(false);
      };

      const timer = setTimeout(() => {
        fail(
          'TIMEOUT',
          `ルーム ${code} に接続できませんでした（コード間違い、ホスト不在、または NAT 制約）。接続できない場合はネットワーク環境を変えてください。`
        );
      }, 11000);

      peer.on('open', (id) => {
        if (settled) return;
        this.myPeerId = id;
        conn = peer.connect(hostPeerId, { reliable: false, serialization: 'json' });
        this.hostConn = conn;

        conn.on('open', () => {
          if (settled) return;
          this.lastHostSeenAt = Date.now();
          if (this.myName) {
            try { conn.send({ type: 'HELLO', name: this.myName }); } catch {}
          }
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          this.lastHostSeenAt = Date.now();

          if (!settled && msg.type === 'JOIN_REJECT') {
            fail(msg.reason || 'JOIN_REJECT', msg.message || '参加が拒否されました。');
            return;
          }

          if (!settled && msg.type === 'JOIN_ACCEPT') {
            settled = true;
            clearTimeout(timer);
            this.mySlot = msg.slot;
            this.courseId = msg.courseId || 'maebara';
            this.slots = Array.isArray(msg.players) ? msg.players : [];
            if (!this.myName) {
              const selfEntry = this.slots.find((s) => s.slot === this.mySlot);
              this.myName = selfEntry?.name || `プレイヤー${this.mySlot + 1}`;
            }
            this._startWatchdog();
            this._emitStatus(ONLINE_STATUS.LOBBY, '参加中（接続OK）');
            this._emitLobby();
            resolve(true);
            return;
          }

          this._handleGuestMessage(msg);
        });

        const onConnClose = () => {
          if (!settled) {
            fail(
              'HOST_CLOSED',
              `ルーム ${code} に接続できませんでした（ホストが切断しました）。`
            );
          } else if (this.role === 'guest') {
            this._handleHostDisconnected();
          }
        };
        conn.on('close', onConnClose);
        conn.on('error', onConnClose);
      });

      peer.on('error', (err) => {
        if (!settled) {
          if (err && err.type === 'peer-unavailable') {
            fail(
              'NOT_FOUND',
              `ルーム「${code}」が見つかりません（コード間違い、またはホスト不在）。接続できない場合はネットワーク環境を変えてください。`
            );
          } else {
            fail(
              'PEER_ERROR',
              `接続エラーが発生しました（${err?.type || err?.message || '不明'}）。接続できない場合はネットワーク環境を変えてください。`
            );
          }
        } else if (this.role === 'guest') {
          this._handleHostDisconnected();
        }
      });
    });
  }

  _handleGuestMessage(msg) {
    if (msg.type === 'LOBBY_STATE') {
      this.courseId = msg.courseId || this.courseId;
      this.slots = Array.isArray(msg.players) ? msg.players : this.slots;
      this._emitLobby();
    } else if (msg.type === 'RACE_START') {
      this.inRace = true;
      this.courseId = msg.courseId || this.courseId;
      this.slots = Array.isArray(msg.slots) ? msg.slots : this.slots;
      this._emitStatus(ONLINE_STATUS.RACING, 'レース中');
      if (this.cb.onRaceStart) this.cb.onRaceStart(msg);
    } else if (msg.type === 'STATE_SYNC') {
      if (this.cb.onStateSync) this.cb.onStateSync(msg);
    } else if (msg.type === 'GAME_EVENT') {
      if (this.cb.onGameEvent) this.cb.onGameEvent(msg);
    } else if (msg.type === 'EFFECT_APPLY') {
      if (this.cb.onEffectApply) this.cb.onEffectApply(msg);
    } else if (msg.type === 'PLAYER_LEFT_AI') {
      const entry = this.slots.find((s) => s.slot === msg.slot);
      if (entry) {
        entry.isAI = true;
        entry.disconnected = true;
      }
      if (this.cb.onPlayerDisconnectedInRace) {
        this.cb.onPlayerDisconnectedInRace(msg.slot, msg.name);
      }
    } else if (msg.type === 'RACE_OVER') {
      this.inRace = false;
      if (this.cb.onRaceOver) this.cb.onRaceOver(msg);
    } else if (msg.type === 'RETURN_TO_LOBBY') {
      this.inRace = false;
      this.courseId = msg.courseId || this.courseId;
      if (Array.isArray(msg.players)) this.slots = msg.players;
      this._emitStatus(ONLINE_STATUS.LOBBY, '待機中（接続OK）');
      this._emitLobby();
      if (this.cb.onReturnToLobby) this.cb.onReturnToLobby(msg);
    }
  }

  _handleHostDisconnected() {
    if (this.role !== 'guest') return;
    this.disconnect('host_disconnected');
    if (this.cb.onHostDisconnected) {
      this.cb.onHostDisconnected('ホストが切断したためロビーを解散しました。');
    }
  }

  _startWatchdog() {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      const now = Date.now();
      if (this.role === 'host') {
        for (const client of [...this.clients.values()]) {
          if (now - client.lastSeenAt > HEARTBEAT_TIMEOUT_MS) {
            this._handleGuestLeft(client);
          }
        }
      } else if (this.role === 'guest') {
        if (this.hostConn && this.hostConn.open) {
          if (now - this.lastHostSeenAt > HEARTBEAT_TIMEOUT_MS) {
            this._handleHostDisconnected();
          } else if (!this.inRace) {
            // ロビー待機中の生存確認 PING
            try { this.hostConn.send({ type: 'PING', t: now }); } catch {}
          }
        }
      }
    }, 1500);
  }

  setCourse(courseId) {
    if (this.role !== 'host') return;
    this.courseId = courseId;
    this._broadcastLobbyState();
  }

  setMyName(name) {
    const fallback = `プレイヤー${this.mySlot + 1}`;
    const next = sanitizeName(name, fallback);
    this.myName = next;
    const entry = this.slots.find((s) => s.slot === this.mySlot);
    if (entry) entry.name = next;
    if (this.role === 'host') {
      this._broadcastLobbyState();
    } else if (this.role === 'guest' && this.hostConn && this.hostConn.open) {
      try { this.hostConn.send({ type: 'PLAYER_NAME', name: next }); } catch {}
    }
    return next;
  }

  broadcast(payload, excludePeerId = null) {
    for (const c of this.clients.values()) {
      if (excludePeerId && c.peerId === excludePeerId) continue;
      if (c.conn && c.conn.open) {
        try { c.conn.send(payload); } catch {}
      }
    }
  }

  sendToHost(payload) {
    if (this.role === 'guest' && this.hostConn && this.hostConn.open) {
      try { this.hostConn.send(payload); } catch {}
    }
  }

  sendToSlot(slot, payload) {
    for (const c of this.clients.values()) {
      if (c.slot === slot && c.conn && c.conn.open) {
        try { c.conn.send(payload); } catch {}
        break;
      }
    }
  }

  hostStartRace(countdownTimer = 3.8) {
    if (this.role !== 'host') return false;
    this.inRace = true;
    // 切断スロットのクリーンアップ
    this.slots = this.slots.filter((s) => s.isHost || this.clients.has(s.peerId));
    this._emitStatus(ONLINE_STATUS.RACING, 'レース中');
    this.broadcast({
      type: 'RACE_START',
      courseId: this.courseId,
      slots: this.slots.map((s) => ({ ...s })),
      countdownTimer,
    });
    return true;
  }

  hostFinishRace(standings) {
    if (this.role !== 'host') return;
    this.inRace = false;
    this.broadcast({
      type: 'RACE_OVER',
      standings,
    });
  }

  hostReturnToLobby() {
    if (this.role !== 'host') return;
    this.inRace = false;
    this.slots = this.slots.filter((s) => s.isHost || this.clients.has(s.peerId));
    this._emitStatus(ONLINE_STATUS.LOBBY, '待機中（接続OK）');
    this._emitLobby();
    this.broadcast({
      type: 'RETURN_TO_LOBBY',
      courseId: this.courseId,
      players: this.slots.map((s) => ({ ...s })),
    });
  }

  startSyncLoop(producerFn) {
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = setInterval(() => {
      if (!this.role) return;
      const packet = producerFn();
      if (!packet) return;
      packet.seq = ++this.seq;
      if (this.role === 'host') {
        this.broadcast(packet);
      } else if (this.role === 'guest') {
        this.sendToHost(packet);
      }
    }, SYNC_INTERVAL_MS);
  }

  stopSyncLoop() {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
  }
}
