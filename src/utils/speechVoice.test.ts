import { describe, expect, it } from 'vitest';
import { assignConversationVoices, resolveAccentLang, selectVoice } from './speechVoice';

function voice(name: string, lang: string): SpeechSynthesisVoice {
  return { name, lang, voiceURI: name, default: false, localService: true };
}

describe('selectVoice', () => {
  const samantha = voice('Samantha (Enhanced)', 'en-US');
  const usGoogle = voice('Google US English', 'en-US');
  const daniel = voice('Daniel', 'en-GB');
  const kate = voice('Kate', 'en-GB');
  const karen = voice('Karen', 'en-AU');
  const lee = voice('Lee', 'en-AU');
  const kyoko = voice('Kyoko', 'ja-JP');
  const jaGoogle = voice('Google 日本語', 'ja-JP');
  const voices = [usGoogle, kate, lee, jaGoogle, samantha, kyoko, daniel, karen];

  it('prefers known voices for each requested locale in priority order', () => {
    expect(selectVoice(voices, { lang: 'en-US' })).toBe(samantha);
    expect(selectVoice(voices, { lang: 'en-GB' })).toBe(daniel);
    expect(selectVoice(voices, { lang: 'en-AU' })).toBe(karen);
    expect(selectVoice(voices, { lang: 'ja-JP' })).toBe(kyoko);
    expect(selectVoice([usGoogle, voice('Alex', 'en-US')], { lang: 'en-US' })).toBe(usGoogle);
  });

  it('honors exclusions, custom preferences, and gender hints within the locale', () => {
    expect(selectVoice(voices, { lang: 'en-US', excludeVoiceName: samantha.name })).toBe(usGoogle);
    expect(selectVoice(voices, { lang: 'en-AU', genderHint: 'male' })).toBe(lee);
    expect(selectVoice(voices, { lang: 'en-GB', preferredNames: ['Kate'], genderHint: 'male' })).toBe(kate);
  });

  it('falls back to generic English before other regions without picking unrelated languages', () => {
    const generic = voice('English', 'en');
    expect(selectVoice([daniel, generic], { lang: 'en-AU' })).toBe(generic);
    expect(selectVoice([daniel, kyoko], { lang: 'en-AU' })).toBe(daniel);
    expect(selectVoice([kyoko], { lang: 'en-US' })).toBeUndefined();
    expect(selectVoice([samantha], { lang: 'ja-JP' })).toBeUndefined();
    expect(selectVoice([], { lang: 'en-GB' })).toBeUndefined();
  });
});

describe('resolveAccentLang', () => {
  it('preserves fixed accents and rotates mixed seeds including negative indices', () => {
    expect(resolveAccentLang('en-AU', 1)).toBe('en-AU');
    expect(resolveAccentLang('mixed')).toBe('en-US');
    expect([0, 1, 2, 3, -1].map((seed) => resolveAccentLang('mixed', seed)))
      .toEqual(['en-US', 'en-GB', 'en-AU', 'en-US', 'en-AU']);
  });
});

describe('assignConversationVoices', () => {
  it('keeps accents stable for repeated speakers and distributes mixed accents', () => {
    const assignments = assignConversationVoices(['Woman', 'Man', 'Woman', 'Speaker 3'], [], 'mixed');
    expect([...assignments.keys()]).toEqual(['Woman', 'Man', 'Speaker 3']);
    expect([...assignments.values()].map(({ lang }) => lang)).toEqual(['en-US', 'en-GB', 'en-AU']);
    expect(new Set([...assignments.values()].map(({ pitch }) => pitch)).size).toBe(3);
  });

  it('uses distinct matching voices when possible and different pitches when sharing one', () => {
    const samantha = voice('Samantha', 'en-US');
    const alex = voice('Alex', 'en-US');
    const speakers = ['Woman', 'Man'];
    const distinct = assignConversationVoices(speakers, [samantha, alex], 'en-US');
    expect(distinct.get('Woman')).toMatchObject({ voice: samantha, pitch: 1.12 });
    expect(distinct.get('Man')).toMatchObject({ voice: alex, pitch: 0.88 });

    const fallback = assignConversationVoices(speakers, [samantha, voice('Daniel', 'en-GB')], 'en-US');
    expect(fallback.get('Man')?.voice).toBe(samantha);
    expect(fallback.get('Man')?.pitch).not.toBe(fallback.get('Woman')?.pitch);
  });
});
