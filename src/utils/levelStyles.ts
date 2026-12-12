import type { CEFRLevel } from '../hooks/useUserLevel';

/**
 * CEFR レベル別の配色。
 * Tailwind はソース中の完全なクラス文字列しか生成しないため、
 * `bg-${color}-100` のような組み立ては本番ビルドで色が消える。必ず静的に列挙する。
 * コントラストは levelStyles.test.ts が WCAG AA (4.5:1) を検証する。
 */
export const LEVEL_STYLES: Record<CEFRLevel, { badge: string; gradient: string }> = {
  A1: {
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
    gradient: 'from-emerald-700 to-emerald-800',
  },
  A2: {
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
    gradient: 'from-blue-700 to-blue-800',
  },
  B1: {
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    gradient: 'from-amber-700 to-amber-800',
  },
  B2: {
    badge: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
    gradient: 'from-purple-700 to-purple-800',
  },
  C1: {
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
    gradient: 'from-rose-700 to-rose-800',
  },
};
