import type { Section } from '../data/types';
import type { WeakPoint } from '../hooks/useWeakPoints';
import { isDrillablePhraseSource } from './drillablePhrases';

export type ShadowingTrack = { id: string; english: string; japanese: string; category?: string };
export type ShadowingPattern = 'en-pause-ja-en' | 'en-pause' | 'ja-pause-en' | 'en-only';
export type ShadowingStep = { kind: 'en' | 'ja' | 'pause'; text?: string; lang?: 'en' | 'ja' };

const patterns = {
  'en-pause-ja-en': ['en', 'pause', 'ja', 'en'],
  'en-pause': ['en', 'pause'],
  'ja-pause-en': ['ja', 'pause', 'en'],
  'en-only': ['en'],
} as const satisfies Record<ShadowingPattern, readonly ShadowingStep['kind'][]>;

export function buildShadowingSteps(
  track: ShadowingTrack,
  pattern: ShadowingPattern,
  pauseSec: number,
  repeatCount: number,
): ShadowingStep[] {
  const steps = patterns[pattern]
    .filter((kind) => kind !== 'pause' || pauseSec > 0)
    .map((kind): ShadowingStep => {
      if (kind === 'pause') return { kind };
      return { kind, lang: kind, text: kind === 'en' ? track.english : track.japanese };
    });
  const repeats = Math.min(3, Math.max(1, Math.trunc(repeatCount) || 1));
  return Array.from({ length: repeats }, () => steps).flat();
}

export function extractSectionTracks(sections: readonly Section[], sectionId: string): ShadowingTrack[] {
  return (sections.find(({ id }) => id === sectionId)?.categories ?? [])
    .filter(({ id }) => isDrillablePhraseSource(sectionId, id))
    .flatMap((category) => category.lessons.flatMap((lesson) => lesson.items
      .filter(({ english, japanese }) => english.trim() && japanese.trim())
      .map(({ id, english, japanese }) => ({ id, english, japanese, category: category.titleJa }))));
}

function readText(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

export function buildWeakPointTracks(weakPoints: readonly WeakPoint[]): ShadowingTrack[] {
  return weakPoints.flatMap(({ id, type, question }) => {
    if (typeof question !== 'object' || question === null) return [];
    const data = question as Record<string, unknown>;
    const english = readText(data.english) ?? readText(data.sentence) ?? readText(data.question)
      ?? readText(data.scenarioEn)
      ?? (type === 'reorder' && Array.isArray(data.words) && data.words.every((word) => typeof word === 'string')
        ? readText(data.words.join(' ')) : undefined);
    const japanese = readText(data.japanese) ?? readText(data.questionJa) ?? readText(data.scenario);
    return english && japanese ? [{ id, english, japanese }] : [];
  });
}
