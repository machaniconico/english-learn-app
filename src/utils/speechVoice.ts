const ACCENT_LANGS = ['en-US', 'en-GB', 'en-AU'] as const;
type AccentLang = (typeof ACCENT_LANGS)[number];
export type EnglishAccent = AccentLang | 'mixed';

export const ENGLISH_ACCENTS = [
  { id: 'en-US', label: 'アメリカ英語', shortLabel: 'US', description: 'アメリカ英語で読み上げます。' },
  { id: 'en-GB', label: 'イギリス英語', shortLabel: 'UK', description: 'イギリス英語で読み上げます。' },
  { id: 'en-AU', label: 'オーストラリア英語', shortLabel: 'AU', description: 'オーストラリア英語で読み上げます。' },
  { id: 'mixed', label: 'ミックス', shortLabel: 'Mix', description: 'アメリカ・イギリス・オーストラリア英語を切り替えて読み上げます。' },
] as const satisfies readonly { id: EnglishAccent; label: string; shortLabel: string; description: string }[];

type GenderHint = 'female' | 'male';
interface VoiceOptions {
  lang: string;
  preferredNames?: string[];
  excludeVoiceName?: string;
  genderHint?: GenderHint;
}

const PREFERRED_VOICES: Partial<Record<string, string[]>> = {
  'en-us': ['Samantha', 'Google US English'],
  'en-gb': ['Daniel', 'Martha', 'Kate', 'Serena', 'Google UK English'],
  'en-au': ['Karen', 'Lee', 'Catherine', 'Google Australian'],
  'ja-jp': ['Kyoko', 'Google 日本語'],
};

const VOICE_GENDER_HINTS: Record<GenderHint, RegExp> = {
  female: /\b(female|Samantha|Martha|Kate|Serena|Karen|Catherine|Zira|Jenny|Aria|Libby|Natasha)\b/i,
  male: /\b(male|Daniel|Lee|Alex|Fred|David|Guy|Ryan|William)\b/i,
};

function languageRank(voiceLang: string, requestedLang: string): number {
  const lang = voiceLang.toLowerCase();
  if (lang === requestedLang || lang.startsWith(`${requestedLang}-`)) return 0;
  if (requestedLang.startsWith('en-')) {
    if (lang === 'en') return 1;
    if (lang.startsWith('en-')) return 2;
  }
  return Infinity;
}

export function selectVoice(voices: SpeechSynthesisVoice[], opts: VoiceOptions): SpeechSynthesisVoice | undefined {
  const lang = opts.lang.toLowerCase();
  const available = voices.filter((voice) => voice.name !== opts.excludeVoiceName);
  const bestRank = Math.min(...available.map((voice) => languageRank(voice.lang, lang)));
  if (bestRank === Infinity) return undefined;

  const candidates = available.filter((voice) => languageRank(voice.lang, lang) === bestRank);
  const findByNames = (names: string[] = []) => {
    for (const name of names) {
      const match = candidates.find((voice) => voice.name.toLowerCase().includes(name.toLowerCase()));
      if (match) return match;
    }
  };
  const genderHint = opts.genderHint;
  return findByNames(opts.preferredNames)
    ?? (genderHint && candidates.find((voice) => VOICE_GENDER_HINTS[genderHint].test(voice.name)))
    ?? findByNames(PREFERRED_VOICES[lang])
    ?? candidates[0];
}

export function resolveAccentLang(accent: EnglishAccent, seedIndex = 0): AccentLang {
  if (accent !== 'mixed') return accent;
  const seed = Number.isFinite(seedIndex) ? Math.trunc(seedIndex) : 0;
  return ACCENT_LANGS[((seed % ACCENT_LANGS.length) + ACCENT_LANGS.length) % ACCENT_LANGS.length];
}

interface ConversationVoice {
  lang: AccentLang;
  voice?: SpeechSynthesisVoice;
  pitch: number;
}

export function assignConversationVoices(
  speakers: string[],
  voices: SpeechSynthesisVoice[],
  accent: EnglishAccent,
): Map<string, ConversationVoice> {
  const assignments = new Map<string, ConversationVoice>();
  const usedNames = new Set<string>();
  const usedPitches = new Set<number>();
  const uniqueSpeakers = [...new Set(speakers)];

  uniqueSpeakers.forEach((speaker, index) => {
    const lang = resolveAccentLang(accent, index);
    const genderHint: GenderHint | undefined = /\b(woman|female|speaker 2)\b/i.test(speaker) ? 'female'
      : /\b(man|male)\b/i.test(speaker) ? 'male' : undefined;
    const opts = { lang, genderHint };
    const bestVoice = selectVoice(voices, opts);
    const unusedVoice = selectVoice(voices.filter((voice) => !usedNames.has(voice.name)), opts);
    const voice = bestVoice && unusedVoice
      && languageRank(unusedVoice.lang, lang.toLowerCase()) === languageRank(bestVoice.lang, lang.toLowerCase())
      ? unusedVoice : bestVoice;
    if (voice) usedNames.add(voice.name);

    const preferredPitch = (genderHint ?? (index % 2 === 0 ? 'male' : 'female')) === 'female' ? 1.12 : 0.88;
    const pitch = uniqueSpeakers.length <= 5
      ? [preferredPitch, 1, 0.76, 1.24, preferredPitch === 1.12 ? 0.88 : 1.12].find((value) => !usedPitches.has(value))!
      : 0.64 + (0.72 * index) / (uniqueSpeakers.length - 1);
    usedPitches.add(pitch);
    assignments.set(speaker, { lang, voice, pitch });
  });

  return assignments;
}
