import type { Section } from '../data/types';
import type { WeakPoint } from '../hooks/useWeakPoints';
import { isDrillablePhraseSource } from './drillablePhrases';
import { buildWeakPointTracks } from './shadowingPlaylist';

export type CompositionItem = {
  id: string;
  english: string;
  japanese: string;
  category: string;
  sectionId: string;
  tip?: string;
};

export type CompositionSource = 'all-phrases' | 'daily' | 'business' | 'idioms' | 'weak-points';
export type CompositionRating = 'good' | 'hard' | 'again';

const dailyCategories = new Set([
  'daily', 'travel', 'greetings', 'shopping', 'restaurant', 'healthcare', 'directions', 'feelings',
]);
const businessCategories = new Set(['business', 'phone', 'presentations', 'negotiations']);

function matchesSource(source: CompositionSource, sectionId: string, categoryId: string): boolean {
  switch (source) {
    case 'daily': return sectionId === 'phrases' && dailyCategories.has(categoryId);
    case 'business': return sectionId === 'phrases' && businessCategories.has(categoryId);
    case 'idioms': return sectionId === 'idioms';
    default: return true;
  }
}

function pairKey({ english, japanese }: { english: string; japanese: string }): string {
  return JSON.stringify([english.trim(), japanese.trim()]);
}

export function buildCompositionPool(
  sections: readonly Section[],
  source: CompositionSource,
  weakPoints: readonly WeakPoint[] = [],
): CompositionItem[] {
  const catalog = new Map<string, CompositionItem>();
  const excludedPairs = new Set<string>();

  for (const section of sections) {
    for (const category of section.categories) {
      if (!matchesSource(source, section.id, category.id)) continue;
      const drillable = isDrillablePhraseSource(section.id, category.id);
      for (const lesson of category.lessons) {
        for (const item of lesson.items) {
          if (!item.english.trim() || !item.japanese.trim()) continue;
          const key = pairKey(item);
          if (!drillable) {
            if (source === 'weak-points') excludedPairs.add(key);
            continue;
          }
          if (catalog.has(key)) continue;
          const tip = [item.example?.trim(), item.exampleJa?.trim()].filter(Boolean).join('\n');
          catalog.set(key, {
            id: item.id,
            english: item.english.trim(),
            japanese: item.japanese.trim(),
            category: category.titleJa,
            sectionId: section.id,
            ...(tip && { tip }),
          });
        }
      }
    }
  }

  if (source !== 'weak-points') return [...catalog.values()];

  const pool = new Map<string, CompositionItem>();
  for (const point of weakPoints) {
    const [track] = buildWeakPointTracks([point]);
    if (!track) continue;
    const data = point.question as Partial<Record<keyof CompositionItem | 'categoryId', unknown>>;
    const sectionId = typeof data.sectionId === 'string' ? data.sectionId : 'weak-points';
    const categoryId = data.categoryId ?? data.category;
    if (!isDrillablePhraseSource(sectionId, typeof categoryId === 'string' ? categoryId : '')) continue;
    const key = pairKey(track);
    const existing = catalog.get(key);
    if (existing) {
      pool.set(key, existing);
    } else if (!excludedPairs.has(key) && !pool.has(key)) {
      pool.set(key, {
        ...track,
        id: point.type === 'instant-composition' && typeof data.id === 'string' && data.id ? data.id : track.id,
        sectionId,
        category: typeof data.category === 'string' ? data.category : '弱点',
        ...(typeof data.tip === 'string' && data.tip.trim() && { tip: data.tip }),
      });
    }
  }
  return [...pool.values()];
}

export function getFirstWordsHint(english: string): string {
  const words = english.trim().split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  if (words.length === 0) return '';
  const visible = words.length > 2 ? 2 : 1;
  const preview = words.slice(0, visible).join(' ');
  return `${preview}${words.length > visible ? ' ...' : ''} (${words.length}語)`;
}

const srsQualities = { good: 5, hard: 3, again: 0 } as const;

export function ratingToSrsQuality(rating: CompositionRating): 0 | 3 | 5 {
  return srsQualities[rating];
}

export function summarizeCompositionSession(ratings: readonly CompositionRating[]) {
  const counts = { good: 0, hard: 0, again: 0 };
  for (const rating of ratings) counts[rating] += 1;
  const total = ratings.length;
  const scorePct = total > 0 ? Math.round(((counts.good + counts.hard / 2) / total) * 100) : 0;
  return { total, ...counts, scorePct };
}
