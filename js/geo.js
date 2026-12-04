// 糸島の地理モデル（純粋な数学。DOM/Three非依存）
// 座標: x=東, z=南 (北は -z)。1unit=1m。実在の位置関係を約1/10に圧縮。
// 海は西(玄界灘)と北。二見ヶ浦=西海岸、芥屋の大門=北西端、前原=東の市街、白糸の滝=南東の山麓。

export const SIZE = 2400, SEG = 300, X0 = -1100, Z0 = -1200, STEP = SIZE / SEG;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function h2(x, y) {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(h2(xi, yi), h2(xi + 1, yi), u), lerp(h2(xi, yi + 1), h2(xi + 1, yi + 1), u), v);
}
export function fbm(x, y, o = 3) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}

// ---- 海岸線 ----
export const coastX = z => -800 - z * 0.3 + 60 * Math.sin(z * 0.01);
export const zN = x => -1120 + 40 * Math.sin(x * 0.008);
export const landD = (x, z) => Math.min(x - coastX(z), z - zN(x));

// ---- 山 ----
const PEAKS = [
  [480, 1060, 240, 130],   // 立石山
  [1000, 1100, 300, 150],  // 雷山
  [1260, 420, 190, 140],
  [1200, -520, 170, 150],
  [-100, -1010, 115, 110], // 芥屋〜深江の丘
  [-330, -330, 70, 130],
  [230, -330, 85, 140],
];
export function mount(x, z) {
  let m = 0;
  for (const [px, pz, ph, s] of PEAKS) {
    const dx = x - px, dz = z - pz;
    m += ph * Math.exp(-(dx * dx + dz * dz) / (2 * s * s));
  }
  const rug = 0.8 + 0.4 * fbm(x * 0.008, z * 0.008);
  m += 150 * smooth(850, 1180, z) * rug;
  m += 170 * smooth(1000, 1260, x) * rug;
  return 0.7 * m * (0.85 + 0.3 * vnoise(x * 0.02, z * 0.02)) * smooth(90, 300, landD(x, z));
}
export function baseH(x, z) {
  const d = landD(x, z);
  if (d < 0) return Math.max(d * 0.07, -7);
  const und = (fbm(x * 0.004 + 10, z * 0.004) - 0.28) * 5 * smooth(40, 200, d);
  return 0.5 * smooth(0, 50, d) + und;
}

// ---- 道路 ----
export function catmull(pts, step, loop = false) {
  // 簡易 Catmull-Rom(センリペタル近似)で step[m] ごとにサンプリング
  const out = [];
  const P = loop ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!loop) out.push(pts[pts.length - 1].slice());
  return out;
}

// スポット（実在の位置関係に基づく）
const cz = z => coastX(z);
export const SPOTS = [
  { id: 'futami', name: '二見ヶ浦 夫婦岩', x: cz(100) + 26, z: 100, color: 0xff7aa8,
    text: '海に浮かぶ夫婦岩と白い鳥居。夕日の名所！' },
  { id: 'keya', name: '芥屋の大門', x: cz(-1030) + 70, z: -1030, color: 0xffd23f,
    text: '玄界灘に迫る日本最大級の玄武岩の柱状節理。' },
  { id: 'shiraito', name: '白糸の滝', x: 940, z: 842, color: 0x4fd1ff,
    text: '山あいに白い糸のように落ちる清涼の滝。' },
  { id: 'palm', name: 'サンセットロード ヤシ並木', x: cz(-450) + 60, z: -450, color: 0xff9a3c,
    text: '海沿いのヤシ並木。夕日に染まる絶景ドライブ道。' },
  { id: 'itoasai', name: '伊都菜彩（直売所）', x: 250, z: 536, color: 0x7cd957,
    text: '新鮮な野菜・魚介が並ぶ、糸島の食の台所。' },
  { id: 'station', name: '筑前前原駅前', x: 700, z: 300, color: 0xb388ff,
    text: '糸島の玄関口。市街地の中心です。' },
];
export const KEYA_ROCK = { x: SPOTS[1].x - 32, z: SPOTS[1].z - 42 };
export const START = { x: 560, z: 392, heading: -Math.PI / 2 }; // 町の西端から西向き

// 町のグリッド
export const TOWN = { x0: 520, x1: 880, z0: 120, z1: 480, n: 4 };
const gx = [], gz = [];
for (let i = 0; i <= TOWN.n; i++) { gx.push(TOWN.x0 + i * 90); gz.push(TOWN.z0 + i * 90); }
export const TOWN_X = gx, TOWN_Z = gz;
export const inTown = (x, z, m = 0) => x > TOWN.x0 - m && x < TOWN.x1 + m && z > TOWN.z0 - m && z < TOWN.z1 + m;

const coastPts = [];
for (let z = -1030; z <= 100; z += 100) coastPts.push([coastX(z) + 60, z]);

export const ROAD_DEFS = [
  // A: サンセットロード〜二見ヶ浦〜糸島中央〜前原
  { name: 'sunset', w: 12, pts: [...coastPts, [coastX(230) + 90, 260], [-330, 380], [-60, 450], [250, 520], [450, 440], [520, 390]] },
  // C: 山側の内陸ループ（前原〜芥屋）
  { name: 'inland', w: 11, pts: [[700, 120], [650, 0], [520, -250], [330, -520], [90, -740], [-180, -910], [SPOTS[1].x, SPOTS[1].z]] },
  // B: 白糸の滝への山側分岐
  { name: 'falls', w: 10, pts: [[880, 480], [900, 600], [925, 720], [940, 842], [945, 872]] },
  // 二見ヶ浦の浜への支線
  { name: 'beach', w: 8, pts: [[cz(100) + 60, 100], [SPOTS[0].x, SPOTS[0].z]] },
  // 伊都菜彩の駐車場
  { name: 'itoasai', w: 8, pts: [[250, 520], [250, 548]] },
  // 海岸コース用の内陸谷間連絡道（芥屋〜二見ヶ浦東側）
  { name: 'coast_valley', w: 10, pts: [[90, -740], [90, -700], [55, -500], [-10, -240], [-40, 20], [-110, 190], [-220, 320], [-330, 380]] },
  // 山道コース・一周コース用の白糸の滝〜伊都菜彩 山麓連絡道
  { name: 'shiraito_foothill', w: 10, pts: [[935, 815], [885, 845], [770, 815], [650, 760], [520, 690], [390, 610], [265, 525]] },
];
for (let i = 0; i <= TOWN.n; i++) {
  ROAD_DEFS.push({ name: 'tx' + i, w: 9, pts: [[gx[0], gz[i]], [gx[TOWN.n], gz[i]]], lin: true });
  ROAD_DEFS.push({ name: 'tz' + i, w: 9, pts: [[gx[i], gz[0]], [gx[i], gz[TOWN.n]]], lin: true });
}

export const ROADS = ROAD_DEFS.map(d => {
  const pts = d.lin ? d.pts : catmull(d.pts, 14);
  if (d.lin) {
    const [a, b] = d.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 14);
    pts.length = 0;
    for (let k = 0; k <= n; k++) pts.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  const samples = pts.map((p, idx) => {
    let h = baseH(p[0], p[1]);
    if (d.name === 'shiraito_foothill') {
      const t = pts.length > 1 ? idx / (pts.length - 1) : 0;
      const hill = Math.sin(Math.PI * t);
      h += hill * hill * 11.0; // 白糸〜伊都菜彩間のなだらかな山麓アップダウン
    } else if (d.name === 'coast_valley') {
      const t = pts.length > 1 ? idx / (pts.length - 1) : 0;
      h += Math.sin(Math.PI * t) * 4.5;
    }
    return { x: p[0], z: p[1], w: d.w, h };
  });
  let acc = 0;
  samples.forEach((s, i) => { if (i) acc += Math.hypot(s.x - samples[i - 1].x, s.z - samples[i - 1].z); s.s = acc; });
  return { name: d.name, w: d.w, samples };
});

// ---- 道路サンプル空間ハッシュ ----
const RC = 120, rhash = new Map();
for (const r of ROADS) for (const s of r.samples) {
  const k = Math.floor(s.x / RC) + ',' + Math.floor(s.z / RC);
  if (!rhash.has(k)) rhash.set(k, []);
  rhash.get(k).push(s);
}
export function nearestRoad(x, z) {
  const cx = Math.floor(x / RC), cy = Math.floor(z / RC);
  let best = null, bd = 1e9;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const a = rhash.get((cx + i) + ',' + (cy + j));
    if (!a) continue;
    for (const s of a) {
      const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
      if (d < bd) { bd = d; best = s; }
    }
  }
  return best ? { d: Math.sqrt(bd), s: best } : null;
}
export const roadDist = (x, z) => { const n = nearestRoad(x, z); return n ? n.d : 999; };

// ---- 田んぼ・畑のパッチワーク ----
export function fieldAt(x, z) {
  const d = landD(x, z);
  if (d < 110 || inTown(x, z, 70)) return -1;
  if (fbm(x * 0.0032 + 3, z * 0.0032 + 7, 2) < 0.4) return -1;
  const cw = 64, ch = 52;
  const ix = Math.floor(x / cw), iz = Math.floor(z / ch);
  const u = (x - ix * cw), v = (z - iz * ch);
  if (u < 3 || v < 3 || u > cw - 1 || v > ch - 1) return -2; // あぜ道
  const hh = h2(ix * 7 + 3, iz * 13 + 1);
  if (hh < 0.18) return -1;
  return Math.floor(h2(ix + 99, iz + 17) * 5) + (h2(ix, iz) > 0.5 ? 10 : 0); // type + 向き(10+)
}

// ---- 地形グリッド ----
export const H = new Float32Array((SEG + 1) * (SEG + 1));
export const hAtGrid = (i, j) => H[j * (SEG + 1) + i];
export function buildHeights() {
  for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) {
    const x = X0 + i * STEP, z = Z0 + j * STEP;
    const nr = nearestRoad(x, z);
    const roadMask = nr ? smooth(40, 180, nr.d) : 1;
    let nat = baseH(x, z) + mount(x, z) * roadMask;
    if (nr) {
      const s = smooth(nr.s.w / 2 + 6, nr.s.w / 2 + 45, nr.d);
      nat = lerp(nr.s.h, nat, s);
    }
    H[j * (SEG + 1) + i] = nat;
  }

  // 地形グリッド生成後に全コースのサンプル・チェックポイントの高さを同期
  for (const c of COURSE_LIST) {
    for (const s of c.samples) s.h = groundH(s.x, s.z);
    for (const cp of c.checkpoints) cp.h = groundH(cp.x, cp.z);
  }
}
// 速度バンプ（町の道路に設置）
export const HUMPS = [
  { x: 610, z: 165, dir: 'x', len: 9 }, { x: 790, z: 255, dir: 'x', len: 9 }, { x: 700, z: 435, dir: 'x', len: 9 },
  { x: 565, z: 210, dir: 'z', len: 9 }, { x: 745, z: 390, dir: 'z', len: 9 }, { x: 835, z: 120, dir: 'z', len: 9 },
];
const HR = 6, HH = 0.28, HC = Math.sqrt(HR * HR - (HR - HH) * (HR - HH));
export function humpH(x, z) {
  let h = 0;
  for (const p of HUMPS) {
    const along = p.dir === 'x' ? x - p.x : z - p.z;
    const perp = p.dir === 'x' ? z - p.z : x - p.x;
    if (Math.abs(along) < p.len / 2 + 1 && Math.abs(perp) < HC) h = Math.max(h, Math.sqrt(HR * HR - perp * perp) - (HR - HH));
  }
  return h;
}
export const HUMP_R = HR, HUMP_H = HH;
export function terrainH(x, z) {
  const fx = (x - X0) / STEP, fz = (z - Z0) / STEP;
  if (fx < 0 || fz < 0 || fx >= SEG || fz >= SEG) return -7;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, W = SEG + 1;
  const a = H[j * W + i], b = H[j * W + i + 1], c = H[(j + 1) * W + i], d = H[(j + 1) * W + i + 1];
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export const groundH = (x, z) => terrainH(x, z) + humpH(x, z);

// ==========================================
// 糸島トゥクトゥク 4大レースコース定義（COURSES）
// 既存の道路・スポット（二見ヶ浦・サンセットロード・芥屋の大門・筑前前原駅・白糸の滝・伊都菜彩）に沿わせた閉ループコース
// ==========================================
export const COURSE_WIDTH = 14;
export const OFFCOURSE_SPEED_RATIO = 0.55;

export function buildCourseData({ id, name, badge, subtitle, laps, desc, controlPoints, width = COURSE_WIDTH, step = 12, cpCount = 32, itemZones = [] }) {
  const rawPts = catmull(controlPoints, step, true);
  const samples = [];
  let acc = 0;
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    const prev = rawPts[(i - 1 + rawPts.length) % rawPts.length];
    const next = rawPts[(i + 1) % rawPts.length];
    if (i) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    let tx = next[0] - prev[0], tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    const nx = -tz, nz = tx;
    samples.push({
      x: p[0], z: p[1], h: baseH(p[0], p[1]),
      tx, tz, nx, nz, w: width, s: acc,
    });
  }
  const length = samples[samples.length - 1].s +
    Math.hypot(samples[samples.length - 1].x - samples[0].x, samples[samples.length - 1].z - samples[0].z);

  const checkpoints = [];
  for (let i = 0; i < cpCount; i++) {
    const idx = Math.floor(i * samples.length / cpCount);
    const s = samples[idx];
    checkpoints.push({
      idx: i, x: s.x, z: s.z, h: s.h,
      tx: s.tx, tz: s.tz, nx: s.nx, nz: s.nz,
      w: s.w, s: s.s,
    });
  }

  const startGrid = {
    x: samples[0].x,
    z: samples[0].z,
    heading: Math.atan2(samples[0].tx, samples[0].tz),
  };

  const resolvedItemZones = itemZones.map(z => ({
    s: length * z.ratio,
    count: z.count || 3,
    label: z.label || '',
  }));

  return {
    id, name, badge, subtitle, nameEn: subtitle, laps, desc,
    controlPoints, rawPts, samples, length, checkpoints, startGrid,
    itemZones: resolvedItemZones, width,
  };
}

// 1. 前原市街スプリント（短距離の市街コース）
export const MAEBARA_CONTROL_POINTS = [
  [640, 300], [725, 300], [864, 300], [880, 300], [880, 316],
  [880, 390], [880, 464], [880, 480], [864, 480],
  [700, 480], [536, 480], [520, 480], [520, 464],
  [520, 300], [520, 136], [520, 120], [536, 120],
  [684, 120], [700, 120], [700, 136],
  [700, 194], [700, 210], [684, 210],
  [626, 210], [610, 210], [610, 226],
  [610, 284], [610, 300], [626, 300],
];

// 2. サンセット海岸GP（海岸コース）
export const COAST_CONTROL_POINTS = [
  [-720, 100], [-745, -17], [-759, -87], [-723, -217], [-632, -330],
  [-549, -444], [-532, -516], [-559, -659], [-572, -730], [-524, -863],
  [-450, -955], [-385, -1030], [-307, -988], [-180, -910], [20, -790],
  [90, -720], [55, -500], [-10, -240], [-40, 20], [-110, 190],
  [-220, 320], [-330, 380], [-550, 328], [-734, 260], [-759, 194], [-735, 130],
];

// 3. 白糸・雷山 山道GP（山道コース）
export const MOUNTAIN_CONTROL_POINTS = [
  [680, 480], [790, 480], [865, 480], [885, 510], [900, 600],
  [925, 720], [935, 815], [885, 845], [770, 815], [650, 760],
  [520, 690], [390, 610], [265, 525], [350, 492], [450, 440],
  [520, 395], [530, 470], [580, 480],
];

// 4. 糸島半島一周GP（全6スポットを巡る長距離コース）
export const PENINSULA_CONTROL_POINTS = [
  [-720, 100], [-745, -17], [-759, -87], [-723, -217], [-632, -330],
  [-549, -444], [-532, -516], [-559, -659], [-572, -730], [-524, -863],
  [-450, -955], [-385, -1030], [-307, -988], [-180, -910], [90, -740],
  [330, -520], [520, -250], [650, 0], [700, 120], [700, 210],
  [700, 300], [700, 390], [700, 466], [700, 480], [714, 480],
  [864, 480], [880, 480], [884, 496], [900, 600], [925, 720],
  [935, 815], [885, 845], [770, 815], [650, 760], [520, 690],
  [390, 610], [265, 525], [149, 507], [-60, 450], [-330, 380],
  [-550, 328], [-734, 260], [-759, 194], [-735, 130],
];

export const COURSES = {
  maebara: buildCourseData({
    id: 'maebara',
    name: '前原市街スプリント',
    badge: '市街地・短距離',
    subtitle: '筑前前原駅前 1.6km • 3周',
    laps: 3,
    desc: '筑前前原駅前の通りと商店街グリッドをテンポよく駆け抜ける高速市街地コース',
    controlPoints: MAEBARA_CONTROL_POINTS,
    width: COURSE_WIDTH,
    step: 8,
    cpCount: 28,
    itemZones: [
      { ratio: 0.10, count: 3, label: '駅前通り入口' },
      { ratio: 0.35, count: 3, label: '南側バイパス' },
      { ratio: 0.62, count: 3, label: '商店街ストレート' },
      { ratio: 0.86, count: 3, label: '踏切アプローチ' },
    ],
  }),
  coast: buildCourseData({
    id: 'coast',
    name: 'サンセット海岸GP',
    badge: '海沿い・爽快',
    subtitle: '二見ヶ浦〜芥屋 3.7km • 3周',
    laps: 3,
    desc: '二見ヶ浦からヤシ並木と芥屋の大門を抜け、田園の谷間から海へ戻る絶景海岸コース',
    controlPoints: COAST_CONTROL_POINTS,
    width: COURSE_WIDTH,
    step: 12,
    cpCount: 36,
    itemZones: [
      { ratio: 0.12, count: 3, label: 'ヤシ並木ストレート' },
      { ratio: 0.36, count: 3, label: '桜井〜野北海岸' },
      { ratio: 0.62, count: 3, label: '田園バレー' },
      { ratio: 0.86, count: 3, label: '加布里〜サンセット' },
    ],
  }),
  mountain: buildCourseData({
    id: 'mountain',
    name: '白糸・雷山 山道GP',
    badge: '山麓・アップダウン',
    subtitle: '白糸の滝〜伊都菜彩 1.8km • 3周',
    laps: 3,
    desc: '白糸の滝へ登り、雷山山麓のワインディングを下って伊都菜彩へ抜けるテクニカル山道',
    controlPoints: MOUNTAIN_CONTROL_POINTS,
    width: COURSE_WIDTH,
    step: 10,
    cpCount: 28,
    itemZones: [
      { ratio: 0.12, count: 3, label: '前原南〜登坂入口' },
      { ratio: 0.38, count: 3, label: '白糸〜雷山ヘアピン' },
      { ratio: 0.65, count: 3, label: '山麓ダウンヒル' },
      { ratio: 0.88, count: 3, label: '伊都菜彩ストレート' },
    ],
  }),
  peninsula: buildCourseData({
    id: 'peninsula',
    name: '糸島半島一周GP',
    badge: '全名所・長距離',
    subtitle: '全6スポット周回 5.8km • 2周',
    laps: 2,
    desc: '二見ヶ浦・芥屋・前原駅・白糸の滝・伊都菜彩の全6スポットを制覇する王道グランプリ',
    controlPoints: PENINSULA_CONTROL_POINTS,
    width: COURSE_WIDTH,
    step: 12,
    cpCount: 48,
    itemZones: [
      { ratio: 0.12, count: 3, label: 'サンセットロード' },
      { ratio: 0.38, count: 3, label: '前原〜白糸アプローチ' },
      { ratio: 0.64, count: 3, label: '雷山山麓〜伊都菜彩' },
      { ratio: 0.86, count: 3, label: '加布里シーサイド' },
    ],
  }),
};

export const COURSE_LIST = [
  COURSES.maebara,
  COURSES.coast,
  COURSES.mountain,
  COURSES.peninsula,
];

export function getCourse(id) {
  return COURSES[id] || COURSES.maebara;
}

export function getCoursePathProjection(x, z, course = 'maebara', racerHeading = null) {
  let c = course;
  if (typeof c === 'string') c = getCourse(c);
  if (!c) c = COURSES.maebara;
  const samples = c.samples || (Array.isArray(c) ? c : COURSES.maebara.samples);
  if (!samples || samples.length === 0) {
    return { dist: 9999, s: 0, tx: 0, tz: 1, nx: -1, nz: 0, projX: x, projZ: z, index: 0 };
  }

  const hasHeading = typeof racerHeading === 'number' && !isNaN(racerHeading);
  const hx = hasHeading ? Math.sin(racerHeading) : 0;
  const hz = hasHeading ? Math.cos(racerHeading) : 0;

  const count = samples.length;
  let bestScore = Infinity;
  let bestIdx = 0;
  for (let i = 0; i < count; i++) {
    const s = samples[i];
    const dx = s.x - x, dz = s.z - z;
    let score = dx * dx + dz * dz;
    if (hasHeading) {
      const align = s.tx * hx + s.tz * hz;
      if (align < -0.1) score += 250.0 * (1.0 - align);
    }
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  let minSegmentDist = Infinity;
  let bestProjScore = Infinity;
  let bestProjX = samples[bestIdx].x;
  let bestProjZ = samples[bestIdx].z;
  let bestS = samples[bestIdx].s;
  let bestTx = samples[bestIdx].tx;
  let bestTz = samples[bestIdx].tz;
  let bestNx = samples[bestIdx].nx;
  let bestNz = samples[bestIdx].nz;
  let bestSegIdx = bestIdx;

  const win = 4;
  for (let k = -win; k <= win; k++) {
    const i0 = (bestIdx + k + count) % count;
    const i1 = (i0 + 1) % count;
    const p0 = samples[i0];
    const p1 = samples[i1];

    const segX = p1.x - p0.x;
    const segZ = p1.z - p0.z;
    const segLenSq = segX * segX + segZ * segZ;
    if (segLenSq > 1e-6) {
      const segLen = Math.sqrt(segLenSq);
      const t = Math.max(0, Math.min(1, ((x - p0.x) * segX + (z - p0.z) * segZ) / segLenSq));
      const projX = p0.x + t * segX;
      const projZ = p0.z + t * segZ;
      const d = Math.hypot(x - projX, z - projZ);
      const curTx = segX / segLen;
      const curTz = segZ / segLen;
      let score = d;
      if (hasHeading) {
        const align = curTx * hx + curTz * hz;
        if (align < -0.1) score += 20.0 * (1.0 - align);
      }
      if (score < bestProjScore) {
        bestProjScore = score;
        minSegmentDist = d;
        bestProjX = projX;
        bestProjZ = projZ;
        bestS = p0.s + t * segLen;
        bestTx = curTx;
        bestTz = curTz;
        bestNx = -bestTz;
        bestNz = bestTx;
        bestSegIdx = i0;
      }
    }
  }

  if (minSegmentDist === Infinity) {
    minSegmentDist = Math.hypot(samples[bestIdx].x - x, samples[bestIdx].z - z);
  }

  return {
    dist: minSegmentDist,
    s: bestS,
    tx: bestTx,
    tz: bestTz,
    nx: bestNx,
    nz: bestNz,
    projX: bestProjX,
    projZ: bestProjZ,
    index: bestSegIdx,
  };
}

export function courseDistance(x, z, course = 'maebara') {
  return getCoursePathProjection(x, z, course).dist;
}

export function isOffCourse(x, z, course = 'maebara', courseWidth = COURSE_WIDTH) {
  return courseDistance(x, z, course) > (courseWidth / 2 + 0.35);
}
