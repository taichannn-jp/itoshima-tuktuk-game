// 実況感情フォールバック・表示時間推定ロジック（DOM/THREE非依存）

export const EMOTIONS = Object.freeze(['neutral', 'excited', 'surprised']);

export function parseEmotion(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  return EMOTIONS.includes(v) ? v : null;
}

export const EVENT_EMOTION_FALLBACK = Object.freeze({
  race_finish: 'excited',
  race_start: 'excited',
  final_lap: 'excited',
  big_rank_change: 'excited',
  rank_change: 'excited',
  lead_change: 'excited',
  item_hit: 'surprised',
  crash: 'surprised',
  spin: 'surprised',
  off_course: 'surprised',
  lap_complete: 'neutral',
  item_use: 'neutral',
  spot_enter: 'neutral',
  banter: 'neutral',
  periodic: 'neutral',
});

export function fallbackEmotionForEvent(type, detail = null) {
  if (type === 'lap_complete' && detail && detail.isFinalLap) {
    return 'excited';
  }
  if (type === 'item_hit' && detail && detail.attackerIsPlayer && !detail.targetIsPlayer) {
    return 'excited';
  }
  if (type === 'rank_change' || type === 'big_rank_change') {
    if (
      detail &&
      Number.isFinite(detail.fromRank) &&
      Number.isFinite(detail.toRank) &&
      detail.toRank > detail.fromRank
    ) {
      return 'surprised';
    }
  }
  return EVENT_EMOTION_FALLBACK[type] || 'neutral';
}

export function estimateDisplayMs(text) {
  const len = String(text || '').length;
  return Math.max(3800, Math.min(11500, 2000 + len * 115));
}
