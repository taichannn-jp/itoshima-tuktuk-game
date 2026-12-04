// 糸島トゥクトゥク レース プログラム実況（パターンエンジン）
// DOM/THREE/API 非依存の純粋ロジック（糸島カート参照実装から移植・トゥクトゥク向けに調整）
import { SPOTS, landD, inTown, nearestRoad } from './geo.js';

export const PATTERN_CATEGORIES = Object.freeze({
  RACE_START: 'race_start',
  RANK_CHANGE: 'rank_change',
  ITEM: 'item',
  CRASH: 'crash',
  LAP: 'lap',
  RACE_FINISH: 'race_finish',
  PERIODIC_STATUS: 'periodic_status',
  SPOT: 'spot',
  BANTER: 'banter',
  ENVIRONMENT: 'environment',
});

export const SPEAKERS = Object.freeze({
  ANNOUNCER: 'announcer',
  COMMENTATOR: 'commentator',
});

export const ITEM_SHORT_NAMES_JA = Object.freeze({
  egg: 'つまんでごらんの卵',
  oyster: '糸島牡蠣の殻',
  salt: 'またいちの塩',
  bream: '糸島天然真鯛',
  milk: '糸島物語の牛乳',
  yamakasa: '前原の山笠',
  amaou: '糸島あまおう',
  squid: '玄界灘のイカ',
  pork: '糸島豚',
  charcoal: '牡蠣小屋の炭火',
  meoto: '夫婦岩ブロック',
  vege: '伊都菜彩の野菜',
  turbo: 'ドリフトターボ',
});

export const ALL_ITEM_KEYS = Object.freeze(Object.keys(ITEM_SHORT_NAMES_JA));

export const DEFAULT_ID_COOLDOWN_MS = 60000;
export const DEFAULT_CATEGORY_COOLDOWN_MS = 15000;
export const DEFAULT_HISTORY_SIZE = 10;
export const DEFAULT_PERIODIC_BASE_SEC = 7.5;
export const DEFAULT_PERIODIC_JITTER_SEC = 2.5; // 5.0〜10.0秒

function extractPlaceholders(text) {
  const found = [];
  const re = /\{([a-zA-Z0-9_]+)\}/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    if (!found.includes(m[1])) found.push(m[1]);
  }
  return found;
}

function defPattern({
  id,
  category,
  subCategory = 'general',
  emotion = 'neutral',
  speaker = SPEAKERS.ANNOUNCER,
  excitement = null,
  text,
  slots = null,
  itemKey = null,
  spotId = null,
  replyId = null,
  replyOnly = false,
  rocketStart = null,
}) {
  const autoSlots = extractPlaceholders(text);
  const mergedSlots = Array.isArray(slots) ? [...new Set([...slots, ...autoSlots])] : autoSlots;
  const resolvedExcitement =
    excitement || (emotion === 'excited' ? 'high' : emotion === 'surprised' ? 'high' : 'normal');
  return Object.freeze({
    id,
    category,
    subCategory,
    emotion,
    speaker,
    excitement: resolvedExcitement,
    text,
    slots: Object.freeze(mergedSlots),
    itemKey,
    spotId,
    replyId,
    replyOnly,
    rocketStart,
  });
}

// ============================================================================
// 糸島弁 実況パターン定義（全カテゴリ・100パターン以上）
// ============================================================================
export const COMMENTARY_PATTERNS = Object.freeze([
  // --------------------------------------------------------------------------
  // 1. レース開始（8パターン）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'start_rocket_01',
    category: PATTERN_CATEGORIES.RACE_START,
    subCategory: 'rocket',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    rocketStart: true,
    text: 'きたばい！{player}が抜群のロケットスタートたい！{course}、勢いよく飛び出したばい！',
  }),
  defPattern({
    id: 'start_rocket_02',
    category: PATTERN_CATEGORIES.RACE_START,
    subCategory: 'rocket',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    rocketStart: true,
    text: 'すごかー！シグナルと同時に{player}がロケットダッシュ成功ばい！いきなり主導権を握ったたい！',
  }),
  defPattern({
    id: 'start_rocket_03',
    category: PATTERN_CATEGORIES.RACE_START,
    subCategory: 'rocket',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    rocketStart: true,
    text: 'よかスタート決めたばい！{place}の風を切って{player}が一気に前へ出たたい！',
  }),
  defPattern({
    id: 'start_normal_01',
    category: PATTERN_CATEGORIES.RACE_START,
    subCategory: 'normal',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    rocketStart: false,
    text: 'さあグリーンシグナル点灯！{course}がいよいよ開幕したばい！トゥクトゥク6台一斉にフルスロットルたい！',
  }),
  defPattern({
    id: 'start_normal_02',
    category: PATTERN_CATEGORIES.RACE_START,
    subCategory: 'normal',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'スタートしたばい！{player}は{rank}番手からの立ち上がり、第1コーナーの入りが勝負たい！',
  }),
  defPattern({
    id: 'start_normal_03',
    category: PATTERN_CATEGORIES.RACE_START,
    subCategory: 'normal',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: '3輪エンジン全開で飛び出したたい！先頭は{leader}、{player}も離されず食らいついとるばい！',
  }),
  defPattern({
    id: 'start_normal_04',
    category: PATTERN_CATEGORIES.RACE_START,
    subCategory: 'normal',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{place}付近のスタートグリッドから全車発進ばい！熱い糸島グランプリの幕開けたい！',
  }),
  defPattern({
    id: 'start_normal_05',
    category: PATTERN_CATEGORIES.RACE_START,
    subCategory: 'normal',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'いっせいにスタート切ったばい！全{totalLaps}周の勝負、{player}がどこまで伸ばすか注目たい！',
  }),

  // --------------------------------------------------------------------------
  // 2. 順位変動（抜いた7／抜かれた6／首位交代5）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'rank_overtake_01',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtake',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'きたばい！{player}が{prevRank}位から{rank}位へ浮上たい！よかライン取りで抜いていったばい！',
  }),
  defPattern({
    id: 'rank_overtake_02',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtake',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'お見事たい！{player}が{rival}をかわして{rank}位に上がったばい！勢いが止まらんね！',
  }),
  defPattern({
    id: 'rank_overtake_03',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtake',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'インを突いたばい！{player}が鮮やかなオーバーテイクで{rank}位浮上たい！',
  }),
  defPattern({
    id: 'rank_overtake_04',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtake',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'よかよか！{place}の区間で{player}が{prevRank}位から{rank}位へジャンプアップばい！',
  }),
  defPattern({
    id: 'rank_overtake_05',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtake',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ドリフト立ち上がりから一気に抜いたたい！{player}、これで堂々の{rank}位ばい！',
  }),
  defPattern({
    id: 'rank_overtake_06',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtake',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'すごかー！混戦を抜け出して{player}が{rank}位まで追い上げてきたばい！',
  }),
  defPattern({
    id: 'rank_overtake_07',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtake',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '勝負強かばい！{player}がアクセル緩めず{prevRank}位から{rank}位へポジションアップたい！',
  }),

  defPattern({
    id: 'rank_overtaken_01',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtaken',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'うわーっ！{player}が{prevRank}位から{rank}位に後退ばい！ここからの巻き返しに期待たい！',
  }),
  defPattern({
    id: 'rank_overtaken_02',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtaken',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'きつかー！後ろから来た{rival}に差されて{player}は{rank}位になったばい！',
  }),
  defPattern({
    id: 'rank_overtaken_03',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtaken',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'あっと{player}、隙を突かれて{rank}位へドロップたい！まだ届く距離やけん粘りたかばい！',
  }),
  defPattern({
    id: 'rank_overtaken_04',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtaken',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{place}の近くで順位が入れ替わったばい！{player}は{prevRank}位から{rank}位、すぐ取り返せるか！？',
  }),
  defPattern({
    id: 'rank_overtaken_05',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtaken',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'おっと外から被せられたたい！{player}、{rank}位に下がったばってん勝負はこれからばい！',
  }),
  defPattern({
    id: 'rank_overtaken_06',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'overtaken',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'くぅーっ、ライバルの猛追で{player}が{rank}位に後退ばい！コーナーで反撃を狙いたかたい！',
  }),

  defPattern({
    id: 'rank_lead_01',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'lead_change',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'トップ交代きたばい！！{leader}がついに先頭へ躍り出たたい！大盛り上がりばい！',
  }),
  defPattern({
    id: 'rank_lead_02',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'lead_change',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: '首位が入れ替わったばい！新しくレースを引っ張るのは{leader}たい！このまま逃げ切れるか！？',
  }),
  defPattern({
    id: 'rank_lead_03',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'lead_change',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'すごかー！{place}付近で劇的な首位交代たい！{leader}が堂々の1番手に立ったばい！',
  }),
  defPattern({
    id: 'rank_lead_04',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'lead_change',
    emotion: 'surprised',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'おーっと先頭が変わったばい！{leader}がトップ奪取、2番手{second}もピタッとついとるたい！',
  }),
  defPattern({
    id: 'rank_lead_05',
    category: PATTERN_CATEGORIES.RANK_CHANGE,
    subCategory: 'lead_change',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ついに首位交代、新リーダーは{leader}ばい！1位争いが火花散らしよるたい！',
  }),

  // --------------------------------------------------------------------------
  // 3. アイテム使用・命中・空振り（29パターン）＋ クラッシュ・ターボ
  // --------------------------------------------------------------------------
  defPattern({
    id: 'item_use_egg_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'egg',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{actor}が「つまんでごらんの卵」を投げたばい！割れてニワトリがコースを歩き回るけん要注意たい！',
  }),
  defPattern({
    id: 'item_use_oyster_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'oyster',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '出たばい！{actor}が「糸島牡蠣の殻」を発射したたい！鋭い殻が路面を滑っていくばい！',
  }),
  defPattern({
    id: 'item_use_salt_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'salt',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'きたばい！{actor}が「またいちの塩」で一気に爆発ダッシュたい！猛スピードで駆け抜けるばい！',
  }),
  defPattern({
    id: 'item_use_salt_02',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'salt',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '工房とったん仕込みの「またいちの塩」発動ばい！{actor}の青いブースト炎が噴き上がったたい！',
  }),
  defPattern({
    id: 'item_use_bream_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'bream',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: '黄金オーラ全開！「糸島天然真鯛」で{actor}が無敵モード突入ばい！近づくと弾き飛ばされるたい！',
  }),
  defPattern({
    id: 'item_use_milk_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'milk',
    emotion: 'surprised',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'でっかくなったばい！「糸島物語の牛乳」で{actor}が超巨大化たい！前のマシンを踏み潰す勢いばい！',
  }),
  defPattern({
    id: 'item_use_yamakasa_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'yamakasa',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'オイサ！オイサ！「前原の山笠」が降臨したばい！{actor}が神輿で猛烈にごぼう抜きしよるたい！',
  }),
  defPattern({
    id: 'item_use_yamakasa_02',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'yamakasa',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: '祭りだ祭りだーっ！{actor}の「前原の山笠」神輿突進ばい！誰もこの勢いは止められんたい！',
  }),
  defPattern({
    id: 'item_use_amaou_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'amaou',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{actor}が路面に真っ赤な「糸島あまおう」を置いたばい！甘かばってん踏んだら大スリップたい！',
  }),
  defPattern({
    id: 'item_use_squid_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'squid',
    emotion: 'surprised',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'うわーっ真っ黒たい！{actor}が「玄界灘のイカ」でイカ墨スプラッシュを浴びせたばい！',
  }),
  defPattern({
    id: 'item_use_pork_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'pork',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ド迫力たい！{actor}が「糸島豚」の猪突猛進タックルで前のライバルへ突っ込んでいくばい！',
  }),
  defPattern({
    id: 'item_use_charcoal_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'charcoal',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{actor}が「牡蠣小屋の炭火」を仕掛けたばい！アツアツの火の粉ゾーンに入ると失速するけん注意たい！',
  }),
  defPattern({
    id: 'item_use_meoto_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'meoto',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'なんとコースの真ん中に「夫婦岩ブロック」出現ばい！{actor}が大胆な通せんぼを置いたたい！',
  }),
  defPattern({
    id: 'item_use_vege_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    itemKey: 'vege',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'シャキッと復活ばい！{actor}が「伊都菜彩の野菜」でフレッシュに回復ダッシュを決めたたい！',
  }),
  defPattern({
    id: 'item_use_generic_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ここで{actor}が名物「{item}」を使ったばい！レース展開が一気に動きよるたい！',
  }),
  defPattern({
    id: 'item_use_generic_02',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_use',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '勝負どころで{actor}の「{item}」発動たい！この一手が吉と出るか見ものばい！',
  }),
  defPattern({
    id: 'item_hit_atk_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_hit',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'クリーンヒットばい！{attacker}の「{item}」が{target}にドンピシャ直撃たい！',
  }),
  defPattern({
    id: 'item_hit_atk_02',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_hit',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'やったばい！「{item}」が見事に命中して{target}がたまらずスピンたい！大チャンス到来ばい！',
  }),
  defPattern({
    id: 'item_hit_atk_03',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_hit',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'よか狙いしとるばい！{attacker}の放った「{item}」で{target}の足が止まったたい！',
  }),
  defPattern({
    id: 'item_hit_atk_04',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_hit',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'バチーンと決まったたい！「{item}」が炸裂して{target}を豪快にはじき飛ばしたばい！',
  }),
  defPattern({
    id: 'item_hit_def_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_hit',
    emotion: 'surprised',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'うわーっ痛かー！{target}が「{item}」を食らってクルクル大スピンばい！早く立て直したかたい！',
  }),
  defPattern({
    id: 'item_hit_def_02',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_hit',
    emotion: 'surprised',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'きつかーっ！まさかの「{item}」被弾で{target}が急失速たい！後ろの集団が迫ってきよるばい！',
  }),
  defPattern({
    id: 'item_hit_def_03',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_hit',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'あーっと{target}、「{item}」の罠に引っかかってしもうたばい！ここは踏ん張りどころたい！',
  }),
  defPattern({
    id: 'item_hit_def_04',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_hit',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{place}の近くでアクシデント！「{item}」が直撃して{target}が大きく体勢を崩したばい！',
  }),
  defPattern({
    id: 'item_miss_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_miss',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'おっと{actor}の「{item}」は空振りばい！ライバルが紙一重でひらりとかわしていったたい！',
  }),
  defPattern({
    id: 'item_miss_02',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_miss',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'あちゃー、せっかくの「{item}」が誰にも当たらず流れていったばい！もったいなかー！',
  }),
  defPattern({
    id: 'item_miss_03',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_miss',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{actor}が放った「{item}」は不発たい！相手もミラーをしっかり見て警戒しとるばい！',
  }),
  defPattern({
    id: 'item_miss_04',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_miss',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'おーっと「{item}」はコース脇へ外れたばい！ちょっと狙いが逸れてしもうたたいね！',
  }),
  defPattern({
    id: 'item_miss_05',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'item_miss',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: '今の「{item}」は惜しかったばい。もう少し引きつけて撃つと当たりやすかやけんね。',
  }),

  // --------------------------------------------------------------------------
  // 4. クラッシュ・スピン・コースアウト・ターボ（10パターン）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'crash_obs_01',
    category: PATTERN_CATEGORIES.CRASH,
    subCategory: 'obstacle',
    emotion: 'surprised',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ガツーンといったばい！{target}が障害物にぶつかって急減速たい！すぐ立て直したかばい！',
  }),
  defPattern({
    id: 'crash_obs_02',
    category: PATTERN_CATEGORIES.CRASH,
    subCategory: 'obstacle',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'あーっと{target}、路肩に接触してタイムロスばい！落ち着いてアクセル踏み直したいね！',
  }),
  defPattern({
    id: 'crash_obs_03',
    category: PATTERN_CATEGORIES.CRASH,
    subCategory: 'obstacle',
    emotion: 'surprised',
    speaker: SPEAKERS.COMMENTATOR,
    text: 'ありゃりゃ、壁に擦ってしもうたね。トゥクトゥクは車幅がコンパクトやけん内側を狙うと安全ばい。',
  }),
  defPattern({
    id: 'crash_spin_01',
    category: PATTERN_CATEGORIES.CRASH,
    subCategory: 'spin',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'おっと{player}がタイヤを滑らせて大ドリフトばい！カウンター当てて立て直しを急ぎたかたい！',
  }),
  defPattern({
    id: 'crash_spin_02',
    category: PATTERN_CATEGORIES.CRASH,
    subCategory: 'spin',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'うわっ大きく滑ったばい！{player}のリアが流れたたい！踏ん張って前を向きたかばい！',
  }),
  defPattern({
    id: 'crash_off_01',
    category: PATTERN_CATEGORIES.CRASH,
    subCategory: 'off_course',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'おっと{player}がコース外にはみ出したばい！草地はスピードが落ちるけん早よ本線に戻りたかたい！',
  }),
  defPattern({
    id: 'crash_off_02',
    category: PATTERN_CATEGORIES.CRASH,
    subCategory: 'off_course',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'オーバースピードで膨らんだか！？{player}がオフロードに出て失速中ばい、落ち着いて復帰たい！',
  }),
  defPattern({
    id: 'crash_off_03',
    category: PATTERN_CATEGORIES.CRASH,
    subCategory: 'off_course',
    emotion: 'surprised',
    speaker: SPEAKERS.COMMENTATOR,
    text: 'コースの白線から出ると一気に重たくなるけん、コーナー手前でしっかり減速して曲がりたかばい。',
  }),
  defPattern({
    id: 'turbo_boost_01',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'turbo',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'きたばい！{player}が鮮やかなドリフトからミニターボ発動たい！一気に加速していくばい！',
  }),
  defPattern({
    id: 'turbo_boost_02',
    category: PATTERN_CATEGORIES.ITEM,
    subCategory: 'turbo',
    emotion: 'excited',
    speaker: SPEAKERS.COMMENTATOR,
    text: '今のドリフト解放のミニターボは完璧やね！コーナー出口の伸びが全然違うばい！',
  }),

  // --------------------------------------------------------------------------
  // 4. ラップイベント（11パターン）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'lap_comp_01',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'lap_complete',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{player}がコントロールライン通過で{lap}周目完了ばい！現在{rank}位、まだまだ勝負は動くたい！',
  }),
  defPattern({
    id: 'lap_comp_02',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'lap_complete',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'よかペースたい！{player}が{lap}周目を走り切って次のラップへ突入したばい！',
  }),
  defPattern({
    id: 'lap_comp_03',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'lap_complete',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ここで区切りの{lap}周目クリアばい！先頭{leader}との位置関係を見ながら後半戦へ向かうたい！',
  }),
  defPattern({
    id: 'lap_comp_04',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'lap_complete',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'チェッカーゲートをくぐって{player}は次の周回へ！全{totalLaps}周のレース、リズムに乗ってきたばい！',
  }),
  defPattern({
    id: 'lap_final_01',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'final_lap',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'きたばいファイナルラップ突入たい！！泣いても笑っても残り1周、{player}は現在{rank}位ばい！',
  }),
  defPattern({
    id: 'lap_final_02',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'final_lap',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'いよいよ最終ラップの鐘が鳴ったばい！{course}の頂点をかけたラスト1周、全開で行くしかなかたい！',
  }),
  defPattern({
    id: 'lap_final_03',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'final_lap',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ファイナルラップきたーっ！先頭は{leader}、{player}がここからドラマを起こせるか注目ばい！',
  }),
  defPattern({
    id: 'lap_final_04',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'final_lap',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: '残り1周たい！タイヤもエンジンも限界ギリギリ、{player}の魂のラストアタックが始まるばい！',
  }),
  defPattern({
    id: 'lap_best_01',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'best_lap',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'すごかー！{player}がこの周{lapTime}で自己ベストラップ更新ばい！完全にコースを掴んだたい！',
  }),
  defPattern({
    id: 'lap_best_02',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'best_lap',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: '最速ラップ出たばい！{player}が自己ベストを塗り替える快走、ドリフトのキレが抜群たい！',
  }),
  defPattern({
    id: 'lap_best_03',
    category: PATTERN_CATEGORIES.LAP,
    subCategory: 'best_lap',
    emotion: 'excited',
    speaker: SPEAKERS.COMMENTATOR,
    text: '今のは{lapTime}の好タイムやね。コーナーの立ち上がりが一段と速くなっとるばい！',
  }),

  // --------------------------------------------------------------------------
  // 5. ゴール・順位確定（10パターン）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'finish_podium_01',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'podium_win',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ゴールイン！！{player}が堂々の1位でチェッカーフラッグたい！糸島グランプリ制覇、お見事ばい！！',
  }),
  defPattern({
    id: 'finish_podium_02',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'podium_win',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'やったーっ優勝ばい！！{course}を制したのは{player}たい！最高の走りに拍手喝采ばい！',
  }),
  defPattern({
    id: 'finish_podium_03',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'podium',
    emotion: 'excited',
    excitement: 'climax',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'フィニッシュ！！{player}が{rank}位で表彰台ゲットばい！最後まで熱いデッドヒートやったたい！',
  }),
  defPattern({
    id: 'finish_podium_04',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'podium',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'よか走りやったばい！{player}が見事{rank}位入賞でチェッカー！堂々のトップ3入りたい！',
  }),
  defPattern({
    id: 'finish_mid_01',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'mid',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{player}が{rank}位でフィニッシュたい！表彰台まであと一歩やったばってん、ナイスファイトばい！',
  }),
  defPattern({
    id: 'finish_mid_02',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'mid',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'チェッカーフラッグ！{player}は中団争いを走り抜いて{rank}位ゴールばい！次は上位を狙える手応えたい！',
  }),
  defPattern({
    id: 'finish_mid_03',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'mid',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: '{rank}位完走おつかれさんばい。走りのリズムは悪くなかけん、ドリフトターボを決めれば次は勝てるたいね。',
  }),
  defPattern({
    id: 'finish_low_01',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'low',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{player}は{rank}位でチェッカーばい！今回は波乱の展開やったばってん、次のレースでリベンジたい！',
  }),
  defPattern({
    id: 'finish_low_02',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'low',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'きつか展開やったばってん最後まで完走ばい！{player}、{rank}位フィニッシュ！次こそ逆襲たい！',
  }),
  defPattern({
    id: 'finish_low_03',
    category: PATTERN_CATEGORIES.RACE_FINISH,
    subCategory: 'low',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: '今回は{rank}位と悔しか結果ばってん、コースの難所は覚えたはずやけん次はきっと速かばい！',
  }),

  // --------------------------------------------------------------------------
  // 6. 定期状況読み（15パターン）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'status_gap_01',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'gap_leader',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '現在のトップは{leader}、2番手{second}との差は{gap}ばい！じりじり詰まってきよるたい！',
  }),
  defPattern({
    id: 'status_gap_02',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'gap_leader',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '先頭{leader}を{second}が車間{gap}で猛追中ばい！ワンミスでひっくり返る緊迫の展開たい！',
  }),
  defPattern({
    id: 'status_gap_03',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'gap_leader',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{lap}周目に入ってトップ{leader}と2位{second}の差は{gap}たい！{player}は{rank}位から虎視眈々ばい！',
  }),
  defPattern({
    id: 'status_gap_04',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'gap_leader',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '首位争いから目が離せんばい！{leader}のすぐ後ろ{gap}に{second}がピタッとつけとるたい！',
  }),
  defPattern({
    id: 'status_mid_01',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'midpack_battle',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '中団グループが大混戦ばい！{player}と{rival}がサイド・バイ・サイドで火花を散らしよるたい！',
  }),
  defPattern({
    id: 'status_mid_02',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'midpack_battle',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '3位から5位あたりがギュッと詰まっとるたい！{player}、{rival}との競り合いを制して前へ出たいばい！',
  }),
  defPattern({
    id: 'status_mid_03',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'midpack_battle',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '中盤のポジション争いが激しかばい！{player}は現在{rank}位、前後のライバルと息詰まる攻防たい！',
  }),
  defPattern({
    id: 'status_mid_04',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'midpack_battle',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '誰が抜け出すか分からん中団パックたい！コーナー1つで順位がガラッと変わる距離感ばい！',
  }),
  defPattern({
    id: 'status_solo_01',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'solo_lead',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '先頭{leader}が後続に{gap}の大差をつけて独走態勢ばい！よかペースで一人旅しよるたい！',
  }),
  defPattern({
    id: 'status_solo_02',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'solo_lead',
    emotion: 'surprised',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'すごかリードたい！トップ{leader}が2番手以下を{gap}引き離して快走中、追う集団も必死ばい！',
  }),
  defPattern({
    id: 'status_solo_03',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'solo_lead',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '{leader}が完全に自分のリズムで逃げる展開たい！リードは{gap}、後続の追い上げに期待ばい！',
  }),
  defPattern({
    id: 'status_close_01',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'close_pack',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: '先頭{leader}から最後尾まで数珠つなぎの大接戦ばい！{player}も{rank}位から一気にトップが狙えるたい！',
  }),
  defPattern({
    id: 'status_close_02',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'close_pack',
    emotion: 'excited',
    excitement: 'high',
    speaker: SPEAKERS.ANNOUNCER,
    text: '全車が一団となってコーナーへ飛び込んでいくばい！どこからでも首位が狙える超接近戦たい！',
  }),
  defPattern({
    id: 'status_close_03',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'close_pack',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '見ごたえ抜群の団子状態たい！{course}の{lap}周目、全マシンが僅差でひしめき合っとるばい！',
  }),
  defPattern({
    id: 'status_close_04',
    category: PATTERN_CATEGORIES.PERIODIC_STATUS,
    subCategory: 'close_pack',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'ほとんど差がなか大混戦ばい！{player}は現在{rank}位、ひとつでもミスせんかった方が勝つ展開たい！',
  }),

  // --------------------------------------------------------------------------
  // 7. 地点実況：糸島トゥクトゥク実在6スポット（13パターン）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'spot_futami_01',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'futami',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'さあ名所「二見ヶ浦 夫婦岩」の海沿いストレートばい！白い鳥居を横目に{player}が全開で駆け抜けるたい！',
  }),
  defPattern({
    id: 'spot_futami_02',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'futami',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '玄界灘に浮かぶ二見ヶ浦の夫婦岩が見えてきたばい！夕暮れの海風を受けて快走たい！',
  }),
  defPattern({
    id: 'spot_keya_01',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'keya',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '難所「芥屋の大門」のシーサイドコーナーに突入ばい！玄武岩の絶壁を背にドリフト勝負たい！',
  }),
  defPattern({
    id: 'spot_keya_02',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'keya',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: '芥屋の大門の折り返しはインをしっかり締めんと外へ膨らむけん、丁寧なハンドルさばきが要るばい。',
  }),
  defPattern({
    id: 'spot_palm_01',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'palm',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '「サンセットロード ヤシ並木」の快走区間に入ったばい！最高速勝負で{player}がグングン伸びるたい！',
  }),
  defPattern({
    id: 'spot_palm_02',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'palm',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '海風が気持ちよかサンセットロードのヤシ並木ばい！夕日を浴びて気持ちよくアクセル全開たい！',
  }),
  defPattern({
    id: 'spot_shiraito_01',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'shiraito',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '涼しげな水しぶきの「白糸の滝」前を通過ばい！ここから山麓のワインディングが続くたい！',
  }),
  defPattern({
    id: 'spot_shiraito_02',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'shiraito',
    emotion: 'excited',
    speaker: SPEAKERS.COMMENTATOR,
    text: '白糸の滝の清涼な空気でエンジンも元気ばい！下り坂のブレーキとライン取りが鍵になるね。',
  }),
  defPattern({
    id: 'spot_itoasai_01',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'itoasai',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '大賑わいの直売所「伊都菜彩」前ストレートばい！のぼり旗を横目にトップスピードで駆け抜けるたい！',
  }),
  defPattern({
    id: 'spot_itoasai_02',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'itoasai',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: '伊都菜彩の前は路面が広くて走りやすかばい！ここからのストレートで前のマシンを追いかけたいね。',
  }),
  defPattern({
    id: 'spot_station_01',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'station',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    text: '糸島の玄関口「筑前前原駅前」の大通りを通過ばい！市街地のコーナーをリズミカルに抜けていくたい！',
  }),
  defPattern({
    id: 'spot_station_02',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'landmark',
    spotId: 'station',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: '前原の市街地グリッドは直角コーナーが続くけん、早めのアプローチと立ち上がりが勝負ばい。',
  }),
  defPattern({
    id: 'spot_generic_01',
    category: PATTERN_CATEGORIES.SPOT,
    subCategory: 'generic',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: 'マシンは今「{place}」のそばを通過中ばい！{player}、{rank}位でしっかり前を追っとるたい！',
  }),

  // --------------------------------------------------------------------------
  // 8. ブース掛け合い（14パターン）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'banter_q01',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_open',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    replyId: 'banter_a01',
    text: '解説のおじさん、ここまで{player}は{rank}位につけとるばってん、走りの調子はどう見えますか！？',
  }),
  defPattern({
    id: 'banter_a01',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_reply',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    replyOnly: true,
    text: 'よかリズムで走っとるばい！コーナー出口でミニターボを繋げば、さらに前を食えるたいね。',
  }),
  defPattern({
    id: 'banter_q02',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_open',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    replyId: 'banter_a02',
    text: 'いやーっ先頭{leader}のペースが速かですね！追う側はどこで仕掛けるのがよかですかね！？',
  }),
  defPattern({
    id: 'banter_a02',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_reply',
    emotion: 'excited',
    speaker: SPEAKERS.COMMENTATOR,
    replyOnly: true,
    text: 'ずばりストレート手前のコーナーたい！インからドリフト決めて立ち上がりで一気に差を詰めたかばい！',
  }),
  defPattern({
    id: 'banter_q03',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_open',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    replyId: 'banter_a03',
    text: '{course}も中盤戦に入ってきたばい！このコースで一番気をつけたかポイントはどこですか！？',
  }),
  defPattern({
    id: 'banter_a03',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_reply',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    replyOnly: true,
    text: 'やっぱりコース外への膨らみ過ぎやね。芝や砂に出ると一気に減速するけん、インベタ意識が大事ばい。',
  }),
  defPattern({
    id: 'banter_q04',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_open',
    emotion: 'excited',
    speaker: SPEAKERS.ANNOUNCER,
    replyId: 'banter_a04',
    text: '色とりどりのトゥクトゥクが団子になって競り合っとるばい！3輪マシンならではの走りはどうですか！？',
  }),
  defPattern({
    id: 'banter_a04',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_reply',
    emotion: 'surprised',
    speaker: SPEAKERS.COMMENTATOR,
    replyOnly: true,
    text: '小回りが効くけんタイトなコーナーほど強みが出るたいね！無理せず切り返すのが速さの秘訣ばい！',
  }),
  defPattern({
    id: 'banter_q05',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_open',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    replyId: 'banter_a05',
    text: '{place}の景色も最高ばってん、レーサーたちは景色を見る余裕はなかでしょうね〜！',
  }),
  defPattern({
    id: 'banter_a05',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'pair_reply',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    replyOnly: true,
    text: 'はっはっは、ほんとやね〜！ゴールしたら伊都菜彩で新鮮な野菜とスイーツ買って一息つきたかばい。',
  }),
  defPattern({
    id: 'banter_aizuchi_01',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'aizuchi',
    emotion: 'excited',
    speaker: SPEAKERS.COMMENTATOR,
    text: 'うんうん、今の{player}のライン取りは惚れ惚れするほど綺麗やったばい！この調子たいね。',
  }),
  defPattern({
    id: 'banter_aizuchi_02',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'aizuchi',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: 'なるほどね〜、{leader}も後ろを牽制しながら賢く走っとるばい。まだまだ分からんよ。',
  }),
  defPattern({
    id: 'banter_aizuchi_03',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'aizuchi',
    emotion: 'excited',
    speaker: SPEAKERS.COMMENTATOR,
    text: 'そりゃ熱かばい！トゥクトゥク3輪ならではの軽快な身のこなしがコーナーでしっかり生きとるたいね！',
  }),
  defPattern({
    id: 'banter_aizuchi_04',
    category: PATTERN_CATEGORIES.BANTER,
    subCategory: 'aizuchi',
    emotion: 'surprised',
    speaker: SPEAKERS.COMMENTATOR,
    text: 'いやはや、今日の糸島トゥクトゥクGPは一瞬たりともまばたきできん展開になっとるばい！',
  }),

  // --------------------------------------------------------------------------
  // 9. 環境・路面（6パターン）
  // --------------------------------------------------------------------------
  defPattern({
    id: 'env_sunset_01',
    category: PATTERN_CATEGORIES.ENVIRONMENT,
    subCategory: 'sunset',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '西に傾いた黄金色の夕陽がコースを照らしよるばい！ドライ路面でグリップも絶好調たい！',
  }),
  defPattern({
    id: 'env_coast_01',
    category: PATTERN_CATEGORIES.ENVIRONMENT,
    subCategory: 'coastal',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '玄界灘から吹き抜ける潮風が気持ちよかシーサイド区間ばい！平坦な舗装路で最高速が伸びるたい！',
  }),
  defPattern({
    id: 'env_hill_01',
    category: PATTERN_CATEGORIES.ENVIRONMENT,
    subCategory: 'hill',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: 'この標高差がある山道区間は車速が落ちやすかけん、減速しすぎず滑らかに登るのがコツばい。',
  }),
  defPattern({
    id: 'env_town_01',
    category: PATTERN_CATEGORIES.ENVIRONMENT,
    subCategory: 'town_surface',
    emotion: 'neutral',
    speaker: SPEAKERS.ANNOUNCER,
    text: '市街地の舗装路はタイトな交差点が多いけん、リズミカルな荷重移動が勝負を分けるばい！',
  }),
  defPattern({
    id: 'env_rough_01',
    category: PATTERN_CATEGORIES.ENVIRONMENT,
    subCategory: 'rough_surface',
    emotion: 'surprised',
    speaker: SPEAKERS.COMMENTATOR,
    text: '路面を外れたラフゾーンはタイヤが取られやすかけん、早めにアスファルトへ戻したかばいね。',
  }),
  defPattern({
    id: 'env_breeze_02',
    category: PATTERN_CATEGORIES.ENVIRONMENT,
    subCategory: 'sunset',
    emotion: 'neutral',
    speaker: SPEAKERS.COMMENTATOR,
    text: '夕暮れ時の澄んだ空気で視界も良好たいね。路面コンディションは文句なしのベストレース日和ばい！',
  }),
]);

const PATTERN_BY_ID = new Map(COMMENTARY_PATTERNS.map((p) => [p.id, p]));

export function getPatternById(id) {
  return PATTERN_BY_ID.get(id) || null;
}

export function cleanRacerName(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  return raw.replace(/\s*\(YOU\)\s*$/i, '').trim();
}

export function isValidSlotValue(val) {
  if (val === undefined || val === null) return false;
  if (typeof val === 'number' && !Number.isFinite(val)) return false;
  const str = String(val).trim();
  if (!str || str === 'undefined' || str === 'null' || str === 'NaN') return false;
  return true;
}

export function canFillPattern(pattern, slotValues = {}) {
  if (!pattern || typeof pattern.text !== 'string') return false;
  const required = Array.isArray(pattern.slots) ? pattern.slots : extractPlaceholders(pattern.text);
  for (const key of required) {
    if (!isValidSlotValue(slotValues[key])) return false;
  }
  return true;
}

export function renderPatternText(pattern, slotValues = {}) {
  if (!canFillPattern(pattern, slotValues)) return null;
  const rendered = pattern.text.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key) => {
    const v = slotValues[key];
    return isValidSlotValue(v) ? String(v).trim() : '';
  });
  if (!rendered || /\{[^}]*\}/.test(rendered) || /\b(?:undefined|null|NaN)\b/.test(rendered)) {
    return null;
  }
  return rendered;
}

export function buildSlotValues(snapshot, event = null, race = null, recentItems = []) {
  const slots = {};
  const standings = Array.isArray(snapshot?.standings) ? snapshot.standings : [];
  const nearby = Array.isArray(snapshot?.nearby) ? snapshot.nearby : [];
  const rawDetail = event?.rawDetail || null;

  const playerStanding = standings.find((s) => s.you) || null;
  const rawPlayerName = race?.player?.name || playerStanding?.name || '糸島トゥクトゥク';
  const playerName = cleanRacerName(rawPlayerName);
  if (playerName) slots.player = playerName;

  const rank = Number(rawDetail?.rank ?? rawDetail?.toRank ?? snapshot?.rank);
  if (Number.isFinite(rank) && rank >= 1) slots.rank = rank;

  const prevRank = Number(rawDetail?.fromRank);
  if (Number.isFinite(prevRank) && prevRank >= 1) slots.prevRank = prevRank;

  if (typeof snapshot?.lap === 'string' && snapshot.lap.includes('/')) {
    const [curL, totL] = snapshot.lap.split('/').map((n) => Number(n));
    if (Number.isFinite(curL) && curL >= 1) slots.lap = curL;
    if (Number.isFinite(totL) && totL >= 1) slots.totalLaps = totL;
  }
  if (Number.isFinite(Number(rawDetail?.lap)) && Number(rawDetail.lap) >= 1) {
    slots.lap = Number(rawDetail.lap);
  }
  if (Number.isFinite(Number(rawDetail?.totalLaps)) && Number(rawDetail.totalLaps) >= 1) {
    slots.totalLaps = Number(rawDetail.totalLaps);
  }

  if (Number.isFinite(Number(rawDetail?.lapTime)) && Number(rawDetail.lapTime) > 0) {
    slots.lapTime = `${Number(rawDetail.lapTime).toFixed(1)}秒`;
  }

  if (snapshot?.course) {
    slots.course = String(snapshot.course).trim();
  }
  const placeName = rawDetail?.spotName || snapshot?.spot || null;
  if (placeName && String(placeName).trim()) {
    slots.place = String(placeName).trim();
  }

  if (standings.length >= 1 && standings[0]?.name) {
    slots.leader = cleanRacerName(standings[0].name);
  }
  if (standings.length >= 2 && standings[1]?.name) {
    slots.second = cleanRacerName(standings[1].name);
  }

  const explicitRival = rawDetail?.rivalName || nearby[0]?.name || null;
  if (explicitRival) {
    slots.rival = cleanRacerName(explicitRival);
  } else if (standings.length >= 2 && Number.isFinite(slots.rank)) {
    const adjIdx = slots.rank > 1 ? slots.rank - 2 : 1;
    const adj = standings[adjIdx];
    if (adj?.name && cleanRacerName(adj.name) !== slots.player) {
      slots.rival = cleanRacerName(adj.name);
    }
  }

  const leadGapM = standings.length >= 2 ? Number(standings[1]?.gapM) : NaN;
  if (Number.isFinite(leadGapM) && leadGapM > 0) {
    const approxSec = Math.max(0.2, Math.round((leadGapM / 27) * 10) / 10);
    slots.gap = leadGapM >= 30 ? `約${approxSec.toFixed(1)}秒(${leadGapM}m)` : `${leadGapM}m`;
  } else if (nearby.length >= 1 && Number.isFinite(Number(nearby[0]?.m))) {
    slots.gap = `${Math.max(1, Math.round(Number(nearby[0].m)))}m`;
  }

  const rawItemKey =
    rawDetail?.item ||
    rawDetail?.source ||
    (Array.isArray(recentItems) && recentItems.length > 0 ? recentItems[recentItems.length - 1]?.item : null);
  if (rawItemKey) {
    slots.item = ITEM_SHORT_NAMES_JA[rawItemKey] || String(rawItemKey).trim();
  }

  const actorName = cleanRacerName(
    rawDetail?.racerName || rawDetail?.attackerName || rawDetail?.actorName || ''
  );
  if (actorName) slots.actor = actorName;
  else if (slots.player) slots.actor = slots.player;

  if (rawDetail?.attackerName) slots.attacker = cleanRacerName(rawDetail.attackerName);
  if (rawDetail?.targetName) slots.target = cleanRacerName(rawDetail.targetName);
  else if (event?.type === 'crash' && slots.player) slots.target = slots.player;

  return slots;
}

export function detectEnvironmentTag(race, snapshot = null) {
  const p = race?.player;
  const flags = Array.isArray(snapshot?.state) ? snapshot.state : [];
  if (p?.isOffCourse || flags.includes('コース外')) return 'rough_surface';
  if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
    const nr = nearestRoad(p.x, p.z);
    if (nr?.s?.isMud) return 'rough_surface';
    if (inTown(p.x, p.z, 20) || race?.currentCourseId === 'maebara') return 'town_surface';
    if ((Number.isFinite(p.y) && p.y > 7) || race?.currentCourseId === 'mountain') {
      return 'hill';
    }
    if (landD(p.x, p.z) < 150 || race?.currentCourseId === 'coast') return 'coastal';
  }
  return 'sunset';
}

export function classifyPeriodicRaceState(snapshot) {
  const standings = Array.isArray(snapshot?.standings) ? snapshot.standings : [];
  const nearby = Array.isArray(snapshot?.nearby) ? snapshot.nearby : [];
  const rank = Number(snapshot?.rank) || 1;

  if (standings.length >= 2) {
    const leadGapM = Number(standings[1]?.gapM) || 0;
    const totalSpreadM = Number(standings[standings.length - 1]?.gapM) || 0;
    const midSpreadM =
      standings.length >= 5
        ? (Number(standings[4]?.gapM) || 0) - (Number(standings[2]?.gapM) || 0)
        : 999;

    if (leadGapM >= 55) return 'solo_lead';
    if (standings.length >= 4 && totalSpreadM <= 85) return 'close_pack';
    if ((rank >= 3 && rank <= 5 && nearby.length >= 1) || midSpreadM <= 25) return 'midpack_battle';
    return 'gap_leader';
  }
  return 'close_pack';
}

export class PatternCommentaryEngine {
  constructor({
    patterns = COMMENTARY_PATTERNS,
    idCooldownMs = DEFAULT_ID_COOLDOWN_MS,
    categoryCooldownMs = DEFAULT_CATEGORY_COOLDOWN_MS,
    historySize = DEFAULT_HISTORY_SIZE,
    rng = Math.random,
    spots = SPOTS,
  } = {}) {
    this.patterns = patterns;
    this.idCooldownMs = idCooldownMs;
    this.categoryCooldownMs = categoryCooldownMs;
    this.historySize = Math.max(1, historySize);
    this.rng = rng;
    this.spots = spots;

    this.lastUsedById = new Map();
    this.lastUsedByCategory = new Map();
    this.recentHistoryIds = [];
    this.lastAnnouncedSpotId = null;
    this.lastSpotAnnouncedAt = -Infinity;
    this.lastSpeaker = null;
    this.periodicTickCount = 0;
  }

  reset() {
    this.lastUsedById.clear();
    this.lastUsedByCategory.clear();
    this.recentHistoryIds = [];
    this.lastAnnouncedSpotId = null;
    this.lastSpotAnnouncedAt = -Infinity;
    this.lastSpeaker = null;
    this.periodicTickCount = 0;
  }

  rollNextPeriodicSec(
    baseSec = DEFAULT_PERIODIC_BASE_SEC,
    jitterSec = DEFAULT_PERIODIC_JITTER_SEC
  ) {
    const offset = (this.rng() * 2 - 1) * jitterSec;
    return Math.max(5.0, Math.min(10.0, baseSec + offset));
  }

  _recordUse(pattern, nowMs) {
    this.lastUsedById.set(pattern.id, nowMs);
    this.lastUsedByCategory.set(pattern.category, nowMs);
    this.recentHistoryIds.push(pattern.id);
    if (this.recentHistoryIds.length > this.historySize) {
      this.recentHistoryIds.shift();
    }
    this.lastSpeaker = pattern.speaker;
  }

  _isCategoryReady(category, nowMs) {
    if (!this.lastUsedByCategory.has(category)) return true;
    return nowMs - this.lastUsedByCategory.get(category) >= this.categoryCooldownMs;
  }

  _isIdReady(id, nowMs) {
    if (!this.lastUsedById.has(id)) return true;
    return nowMs - this.lastUsedById.get(id) >= this.idCooldownMs;
  }

  _pickFromCandidates(candidates, slotValues, nowMs, { enforceCategoryCooldown = true } = {}) {
    const fillable = candidates.filter((p) => !p.replyOnly && canFillPattern(p, slotValues));
    if (fillable.length === 0) return null;

    const recentSet = new Set(this.recentHistoryIds);
    const lastId =
      this.recentHistoryIds.length > 0
        ? this.recentHistoryIds[this.recentHistoryIds.length - 1]
        : null;

    const pass1 = fillable.filter(
      (p) =>
        this._isIdReady(p.id, nowMs) &&
        (!enforceCategoryCooldown || this._isCategoryReady(p.category, nowMs)) &&
        !recentSet.has(p.id)
    );
    if (pass1.length > 0) return pass1[Math.floor(this.rng() * pass1.length)];
    if (enforceCategoryCooldown) return null;

    const pass2 = fillable.filter((p) => this._isIdReady(p.id, nowMs) && !recentSet.has(p.id));
    if (pass2.length > 0) return pass2[Math.floor(this.rng() * pass2.length)];

    const pass3 = fillable.filter((p) => !recentSet.has(p.id));
    if (pass3.length > 0) return pass3[Math.floor(this.rng() * pass3.length)];

    const nonImmediate = fillable.filter((p) => p.id !== lastId);
    const pool = nonImmediate.length > 0 ? nonImmediate : fillable;
    pool.sort((a, b) => (this.lastUsedById.get(a.id) ?? -Infinity) - (this.lastUsedById.get(b.id) ?? -Infinity));
    return pool[0];
  }

  resolveReplyEntry(replyId, snapshot, event, race, recentItems, nowMs) {
    const replyPattern = getPatternById(replyId);
    if (!replyPattern) return null;
    const slotValues = buildSlotValues(snapshot, event, race, recentItems);
    const text = renderPatternText(replyPattern, slotValues);
    if (!text) return null;
    this._recordUse(replyPattern, nowMs);
    return {
      patternId: replyPattern.id,
      category: replyPattern.category,
      subCategory: replyPattern.subCategory,
      emotion: replyPattern.emotion,
      excitement: replyPattern.excitement,
      speaker: replyPattern.speaker,
      text,
      followUpId: null,
    };
  }

  selectForEvent({
    event = { type: 'periodic' },
    snapshot,
    race = null,
    recentItems = [],
    nowMs = 0,
  }) {
    if (!snapshot) return null;
    const type = event?.type || 'periodic';
    const rawDetail = event?.rawDetail || {};
    const slotValues = buildSlotValues(snapshot, event, race, recentItems);

    let chosen = null;

    if (type === 'banter_reply' && rawDetail?.replyId) {
      return this.resolveReplyEntry(rawDetail.replyId, snapshot, event, race, recentItems, nowMs);
    }

    if (type === 'race_start') {
      const isRocket = Boolean(rawDetail?.rocketStart);
      const specific = this.patterns.filter(
        (p) =>
          p.category === PATTERN_CATEGORIES.RACE_START &&
          (isRocket ? p.rocketStart === true : p.rocketStart !== true)
      );
      chosen =
        this._pickFromCandidates(specific, slotValues, nowMs, { enforceCategoryCooldown: false }) ||
        this._pickFromCandidates(
          this.patterns.filter((p) => p.category === PATTERN_CATEGORIES.RACE_START),
          slotValues,
          nowMs,
          { enforceCategoryCooldown: false }
        );
    } else if (type === 'rank_change' || type === 'big_rank_change' || type === 'lead_change') {
      const fromR = Number(rawDetail?.fromRank);
      const toR = Number(rawDetail?.toRank);
      const isLeadChange =
        type === 'lead_change' ||
        Boolean(rawDetail?.leadChanged) ||
        toR === 1 ||
        (fromR === 1 && toR > 1);
      let sub = 'overtake';
      if (isLeadChange) sub = 'lead_change';
      else if (Number.isFinite(fromR) && Number.isFinite(toR) && toR > fromR) sub = 'overtaken';

      const pool = this.patterns.filter(
        (p) => p.category === PATTERN_CATEGORIES.RANK_CHANGE && p.subCategory === sub
      );
      chosen = this._pickFromCandidates(pool, slotValues, nowMs, { enforceCategoryCooldown: false });
    } else if (type === 'item_use') {
      const itemKey = rawDetail?.item || null;
      const dedicated = itemKey
        ? this.patterns.filter(
            (p) =>
              p.category === PATTERN_CATEGORIES.ITEM &&
              p.subCategory === 'item_use' &&
              p.itemKey === itemKey
          )
        : [];
      const fallbackPool = this.patterns.filter(
        (p) =>
          p.category === PATTERN_CATEGORIES.ITEM &&
          p.subCategory === 'item_use' &&
          !p.itemKey
      );
      chosen =
        this._pickFromCandidates(dedicated, slotValues, nowMs, { enforceCategoryCooldown: false }) ||
        this._pickFromCandidates(fallbackPool, slotValues, nowMs, { enforceCategoryCooldown: false });
    } else if (type === 'item_hit') {
      const targetIsPlayer = Boolean(rawDetail?.targetIsPlayer);
      const prefPrefix = targetIsPlayer ? 'item_hit_def_' : 'item_hit_atk_';
      const preferred = this.patterns.filter(
        (p) =>
          p.category === PATTERN_CATEGORIES.ITEM &&
          p.subCategory === 'item_hit' &&
          p.id.startsWith(prefPrefix)
      );
      const allHits = this.patterns.filter(
        (p) => p.category === PATTERN_CATEGORIES.ITEM && p.subCategory === 'item_hit'
      );
      chosen =
        this._pickFromCandidates(preferred, slotValues, nowMs, { enforceCategoryCooldown: false }) ||
        this._pickFromCandidates(allHits, slotValues, nowMs, { enforceCategoryCooldown: false });
    } else if (type === 'item_miss') {
      const pool = this.patterns.filter(
        (p) => p.category === PATTERN_CATEGORIES.ITEM && p.subCategory === 'item_miss'
      );
      chosen = this._pickFromCandidates(pool, slotValues, nowMs, { enforceCategoryCooldown: false });
    } else if (type === 'mini_turbo') {
      const pool = this.patterns.filter(
        (p) => p.category === PATTERN_CATEGORIES.ITEM && p.subCategory === 'turbo'
      );
      chosen = this._pickFromCandidates(pool, slotValues, nowMs, { enforceCategoryCooldown: false });
    } else if (type === 'crash' || type === 'spin' || type === 'off_course') {
      let targetSub = 'obstacle';
      if (type === 'spin' || rawDetail?.kind === 'spin') targetSub = 'spin';
      else if (type === 'off_course' || rawDetail?.kind === 'off_course') targetSub = 'off_course';

      const subPool = this.patterns.filter(
        (p) => p.category === PATTERN_CATEGORIES.CRASH && p.subCategory === targetSub
      );
      const allCrash = this.patterns.filter((p) => p.category === PATTERN_CATEGORIES.CRASH);
      chosen =
        this._pickFromCandidates(subPool, slotValues, nowMs, { enforceCategoryCooldown: false }) ||
        this._pickFromCandidates(allCrash, slotValues, nowMs, { enforceCategoryCooldown: false });
    } else if (type === 'lap_complete' || type === 'final_lap' || type === 'best_lap') {
      let sub = 'lap_complete';
      if (type === 'final_lap' || rawDetail?.isFinalLap) sub = 'final_lap';
      else if (type === 'best_lap' || rawDetail?.isBestLap) sub = 'best_lap';

      const subPool = this.patterns.filter(
        (p) => p.category === PATTERN_CATEGORIES.LAP && p.subCategory === sub
      );
      const allLap = this.patterns.filter((p) => p.category === PATTERN_CATEGORIES.LAP);
      chosen =
        this._pickFromCandidates(subPool, slotValues, nowMs, { enforceCategoryCooldown: false }) ||
        this._pickFromCandidates(allLap, slotValues, nowMs, { enforceCategoryCooldown: false });
    } else if (type === 'race_finish') {
      const rank = Number(slotValues.rank) || 1;
      let subs = ['podium', 'podium_win'];
      if (rank === 1) subs = ['podium_win', 'podium'];
      else if (rank <= 3) subs = ['podium'];
      else if (rank === 4) subs = ['mid'];
      else subs = ['low'];

      const subPool = this.patterns.filter(
        (p) => p.category === PATTERN_CATEGORIES.RACE_FINISH && subs.includes(p.subCategory)
      );
      chosen = this._pickFromCandidates(subPool, slotValues, nowMs, { enforceCategoryCooldown: false });
    } else if (type === 'spot_enter') {
      chosen = this._selectSpotPattern(rawDetail?.spotId || null, slotValues, nowMs, false);
    } else if (type === 'banter') {
      chosen = this._selectBanterPattern(slotValues, nowMs, false);
    } else {
      chosen = this._selectPeriodicPattern(snapshot, race, slotValues, nowMs);
    }

    if (!chosen) return null;
    const text = renderPatternText(chosen, slotValues);
    if (!text) return null;

    this._recordUse(chosen, nowMs);
    if (chosen.category === PATTERN_CATEGORIES.SPOT && rawDetail?.spotId) {
      this.lastAnnouncedSpotId = rawDetail.spotId;
      this.lastSpotAnnouncedAt = nowMs;
    }

    return {
      patternId: chosen.id,
      category: chosen.category,
      subCategory: chosen.subCategory,
      emotion: chosen.emotion,
      excitement: chosen.excitement,
      speaker: chosen.speaker,
      text,
      followUpId: chosen.replyId || null,
    };
  }

  _selectSpotPattern(spotId, slotValues, nowMs, enforceCategoryCooldown = true) {
    if (spotId) {
      const exact = this.patterns.filter(
        (p) => p.category === PATTERN_CATEGORIES.SPOT && p.spotId === spotId
      );
      const hit = this._pickFromCandidates(exact, slotValues, nowMs, { enforceCategoryCooldown });
      if (hit) return hit;
    }
    const generic = this.patterns.filter(
      (p) => p.category === PATTERN_CATEGORIES.SPOT && !p.spotId
    );
    return this._pickFromCandidates(generic, slotValues, nowMs, { enforceCategoryCooldown });
  }

  _selectBanterPattern(slotValues, nowMs, enforceCategoryCooldown = true) {
    const pairOpen = this.patterns.filter(
      (p) => p.category === PATTERN_CATEGORIES.BANTER && p.subCategory === 'pair_open'
    );
    const aizuchi = this.patterns.filter(
      (p) => p.category === PATTERN_CATEGORIES.BANTER && p.subCategory === 'aizuchi'
    );
    const preferAizuchi = this.lastSpeaker === SPEAKERS.ANNOUNCER && this.rng() < 0.45;
    const firstPool = preferAizuchi ? aizuchi : pairOpen;
    const secondPool = preferAizuchi ? pairOpen : aizuchi;

    return (
      this._pickFromCandidates(firstPool, slotValues, nowMs, { enforceCategoryCooldown }) ||
      this._pickFromCandidates(secondPool, slotValues, nowMs, { enforceCategoryCooldown })
    );
  }

  _selectEnvironmentPattern(race, snapshot, slotValues, nowMs, enforceCategoryCooldown = true) {
    const envTag = detectEnvironmentTag(race, snapshot);
    const tagged = this.patterns.filter(
      (p) => p.category === PATTERN_CATEGORIES.ENVIRONMENT && p.subCategory === envTag
    );
    const allEnv = this.patterns.filter((p) => p.category === PATTERN_CATEGORIES.ENVIRONMENT);
    return (
      this._pickFromCandidates(tagged, slotValues, nowMs, { enforceCategoryCooldown }) ||
      this._pickFromCandidates(allEnv, slotValues, nowMs, { enforceCategoryCooldown })
    );
  }

  _selectPeriodicPattern(snapshot, race, slotValues, nowMs) {
    this.periodicTickCount += 1;

    const statusSub = classifyPeriodicRaceState(snapshot);
    const statusSubPool = this.patterns.filter(
      (p) => p.category === PATTERN_CATEGORIES.PERIODIC_STATUS && p.subCategory === statusSub
    );
    const statusAllPool = this.patterns.filter(
      (p) => p.category === PATTERN_CATEGORIES.PERIODIC_STATUS
    );

    const st =
      this._pickFromCandidates(statusSubPool, slotValues, nowMs, { enforceCategoryCooldown: true }) ||
      this._pickFromCandidates(statusAllPool, slotValues, nowMs, { enforceCategoryCooldown: true });
    if (st) return st;

    let currentSpotId = null;
    if (race?.player && Array.isArray(this.spots)) {
      let bestDist = 220;
      for (const sp of this.spots) {
        const d = Math.hypot((sp.x || 0) - race.player.x, (sp.z || 0) - race.player.z);
        if (d < bestDist) {
          bestDist = d;
          currentSpotId = sp.id;
        }
      }
    }
    const spotFresh =
      Boolean(slotValues.place) &&
      (currentSpotId !== this.lastAnnouncedSpotId || nowMs - this.lastSpotAnnouncedAt >= 35000);

    const banter = this._selectBanterPattern(slotValues, nowMs, true);
    if (banter) return banter;

    if (spotFresh) {
      const sp = this._selectSpotPattern(currentSpotId, slotValues, nowMs, true);
      if (sp) {
        this.lastAnnouncedSpotId = currentSpotId;
        this.lastSpotAnnouncedAt = nowMs;
        return sp;
      }
    }

    const env = this._selectEnvironmentPattern(race, snapshot, slotValues, nowMs, true);
    if (env) return env;

    return (
      this._pickFromCandidates(statusSubPool, slotValues, nowMs, { enforceCategoryCooldown: false }) ||
      this._pickFromCandidates(statusAllPool, slotValues, nowMs, { enforceCategoryCooldown: false }) ||
      this._selectBanterPattern(slotValues, nowMs, false) ||
      this._selectEnvironmentPattern(race, snapshot, slotValues, nowMs, false)
    );
  }
}
