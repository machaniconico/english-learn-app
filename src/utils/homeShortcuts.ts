// ホーム画面の「ピン留め」と「目的別ビュー」のカタログと永続化(React 非依存)。

export type HomeGoalView = 'all' | 'toeic' | 'speaking' | 'vocab';

export const HOME_GOAL_VIEWS: readonly { id: HomeGoalView; label: string; description: string }[] = [
  { id: 'all', label: 'すべて', description: 'すべての学習メニューを表示します' },
  { id: 'toeic', label: 'TOEIC対策', description: '模試とパート別演習でスコアアップを目指します' },
  { id: 'speaking', label: '会話・スピーキング', description: '聞いて、声に出して、瞬時に言えるようにします' },
  { id: 'vocab', label: '単語・復習', description: '単語の定着と苦手の克服を進めます' },
];

export interface HomeFeature {
  id: string;
  path: string;
  label: string;
  shortDescription: string;
  goals: HomeGoalView[];
  /** アイコンバッジの背景色(Tailwind クラス) */
  badgeColor: string;
}

const catalog = [
  { id: 'daily-course', path: '/daily-course', label: 'おまかせ10分コース', shortDescription: '3ステップの日替わり練習', goals: ['toeic', 'speaking', 'vocab'], badgeColor: 'bg-indigo-600' },
  // 「ドリルモード」は既存の大型カードの名称。リンク名が重複しないよう別表記にする。
  { id: 'drill', path: '/drill', label: '連続ドリル', shortDescription: '止めるまで連続出題', goals: ['toeic', 'vocab'], badgeColor: 'bg-sky-600' },
  { id: 'srs', path: '/srs', label: 'SRS復習', shortDescription: '忘れる前に単語を復習', goals: ['vocab'], badgeColor: 'bg-violet-600' },
  { id: 'toeic-mock', path: '/toeic-mock', label: 'TOEICミニ模試', shortDescription: 'Part 1〜7を通しで練習', goals: ['toeic'], badgeColor: 'bg-purple-600' },
  { id: 'shadowing', path: '/shadowing', label: '聞き流し・シャドーイング', shortDescription: '音声を追いかけて発話', goals: ['speaking'], badgeColor: 'bg-cyan-700' },
  { id: 'instant-composition', path: '/instant-composition', label: '瞬間英作文', shortDescription: '日本語をすぐ英語に', goals: ['speaking'], badgeColor: 'bg-blue-600' },
  { id: 'weak-points', path: '/weak-points', label: '弱点克服', shortDescription: '苦手な項目をまとめて復習', goals: ['toeic', 'vocab'], badgeColor: 'bg-red-600' },
  { id: 'review', path: '/review', label: '今日の復習キュー', shortDescription: '期限の来た項目を復習', goals: ['vocab'], badgeColor: 'bg-indigo-700' },
  { id: 'daily', path: '/daily', label: 'デイリーチャレンジ', shortDescription: '5つのミニ課題', goals: ['vocab'], badgeColor: 'bg-orange-600' },
  { id: 'daily-quiz', path: '/daily-quiz', label: 'デイリー10問クイズ', shortDescription: '日替わりの10問', goals: ['vocab'], badgeColor: 'bg-fuchsia-600' },
  { id: 'part1-listening', path: '/part1-listening', label: 'Part 1 写真描写', shortDescription: '場面を聞いて選ぶ', goals: ['toeic'], badgeColor: 'bg-cyan-700' },
  { id: 'part2-listening', path: '/part2-listening', label: 'Part 2 応答問題', shortDescription: '最適な応答を選ぶ', goals: ['toeic', 'speaking'], badgeColor: 'bg-cyan-700' },
  { id: 'part3-listening', path: '/part3-listening', label: 'Part 3 会話問題', shortDescription: '会話を聞いて答える', goals: ['toeic', 'speaking'], badgeColor: 'bg-cyan-700' },
  { id: 'part4-listening', path: '/part4-listening', label: 'Part 4 説明文問題', shortDescription: 'トークを聞いて答える', goals: ['toeic'], badgeColor: 'bg-cyan-700' },
  { id: 'toeic-practice', path: '/toeic-practice', label: 'Part 5 空所補充', shortDescription: '文法と語彙を実戦形式で', goals: ['toeic'], badgeColor: 'bg-purple-700' },
  { id: 'reading-practice', path: '/reading-practice', label: '読解練習', shortDescription: '長文を読んで答える', goals: ['toeic'], badgeColor: 'bg-emerald-700' },
  { id: 'error-correction', path: '/error-correction', label: '誤文訂正', shortDescription: '文法の誤りを見つける', goals: ['toeic'], badgeColor: 'bg-rose-600' },
  { id: 'score', path: '/score', label: 'スコア予測', shortDescription: '現在の実力の目安を確認', goals: ['toeic'], badgeColor: 'bg-slate-600' },
  { id: 'pronunciation', path: '/pronunciation', label: '発音チェック', shortDescription: '声に出して発音を確認', goals: ['speaking'], badgeColor: 'bg-sky-700' },
  { id: 'dictation', path: '/dictation', label: 'ディクテーション', shortDescription: '聞いて書き取る', goals: ['speaking'], badgeColor: 'bg-teal-700' },
  { id: 'typing', path: '/typing', label: 'タイピング', shortDescription: '英語を正しく入力', goals: ['vocab'], badgeColor: 'bg-slate-700' },
  { id: 'decks', path: '/decks', label: '単語帳', shortDescription: '自分の単語帳で学習', goals: ['vocab'], badgeColor: 'bg-indigo-600' },
  { id: 'matching', path: '/matching', label: 'マッチング', shortDescription: '英語と日本語を対応', goals: ['vocab'], badgeColor: 'bg-teal-600' },
  { id: 'reorder', path: '/reorder', label: '並べ替え', shortDescription: '正しい語順を組み立てる', goals: ['speaking'], badgeColor: 'bg-amber-700' },
  { id: 'section-toeic', path: '/section/toeic', label: 'TOEIC教材', shortDescription: '分野別のレッスン', goals: ['toeic'], badgeColor: 'bg-purple-600' },
  { id: 'section-phrases', path: '/section/phrases', label: 'フレーズ教材', shortDescription: '場面別の会話表現', goals: ['speaking'], badgeColor: 'bg-blue-600' },
  { id: 'section-vocabulary', path: '/section/vocabulary', label: '単語教材', shortDescription: '分野別の語彙レッスン', goals: ['vocab'], badgeColor: 'bg-emerald-600' },
] as const satisfies readonly (Omit<HomeFeature, 'goals'> & { goals: readonly HomeGoalView[] })[];

export type HomeFeatureId = (typeof catalog)[number]['id'];

export const HOME_FEATURE_CATALOG: readonly (HomeFeature & { id: HomeFeatureId })[] = catalog.map(
  (feature) => ({ ...feature, goals: [...feature.goals] }),
);

export const DEFAULT_PINNED_IDS: readonly HomeFeatureId[] = ['daily-course', 'drill', 'srs', 'toeic-mock'];
export const MAX_PINNED_FEATURES = 6;

export const HOME_PINS_KEY = 'english-learn-home-pins';
export const HOME_GOAL_KEY = 'english-learn-home-goal';

export function getHomeFeature(id: string): (typeof HOME_FEATURE_CATALOG)[number] | undefined {
  return HOME_FEATURE_CATALOG.find((feature) => feature.id === id);
}

export function isHomeFeatureId(id: unknown): id is HomeFeatureId {
  return typeof id === 'string' && getHomeFeature(id) !== undefined;
}

/**
 * 保存値(JSON 配列)をピン ID に変換する。
 * 空配列は「全解除」として尊重し、壊れた値や有効な ID が1つもない配列は初期設定に戻す。
 */
export function parsePinnedIds(raw: string | null): HomeFeatureId[] {
  if (raw === null) return [...DEFAULT_PINNED_IDS];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [...DEFAULT_PINNED_IDS];
  }
  if (!Array.isArray(parsed)) return [...DEFAULT_PINNED_IDS];
  const ids = [...new Set(parsed.filter(isHomeFeatureId))].slice(0, MAX_PINNED_FEATURES);
  return parsed.length > 0 && ids.length === 0 ? [...DEFAULT_PINNED_IDS] : ids;
}

export function parseGoalView(raw: string | null): HomeGoalView {
  return HOME_GOAL_VIEWS.find((view) => view.id === raw)?.id ?? 'all';
}

/** storage が使えない(SecurityError 等)場合は null。 */
export function readStorageValue(key: string, storage?: Storage): string | null {
  try {
    return (storage ?? localStorage).getItem(key);
  } catch {
    return null;
  }
}

/** 保存できたら true。容量超過などでは false。 */
export function writeStorageValue(key: string, value: string, storage?: Storage): boolean {
  try {
    (storage ?? localStorage).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function loadPinnedIds(storage?: Storage): HomeFeatureId[] {
  return parsePinnedIds(readStorageValue(HOME_PINS_KEY, storage));
}

export function savePinnedIds(ids: readonly string[], storage?: Storage): boolean {
  const valid = [...new Set(ids.filter(isHomeFeatureId))].slice(0, MAX_PINNED_FEATURES);
  return writeStorageValue(HOME_PINS_KEY, JSON.stringify(valid), storage);
}

export function loadGoalView(storage?: Storage): HomeGoalView {
  return parseGoalView(readStorageValue(HOME_GOAL_KEY, storage));
}

export function saveGoalView(view: HomeGoalView, storage?: Storage): boolean {
  return writeStorageValue(HOME_GOAL_KEY, parseGoalView(view), storage);
}
