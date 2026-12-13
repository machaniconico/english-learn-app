import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Headphones, ListMusic, Pause, Play, Shuffle, SkipBack, SkipForward, Square } from 'lucide-react';
import SpeechAccentSelect from '../components/SpeechAccentSelect';
import { sections } from '../data/sections';
import { useActivityTimer } from '../hooks/useActivityTimer';
import { useBookmarks } from '../hooks/useBookmarks';
import { useCustomDecks } from '../hooks/useCustomDecks';
import { useLastActivity } from '../hooks/useLastActivity';
import { recordStudyDayInStorage } from '../hooks/useProgress';
import { useSpeechAccent } from '../hooks/useSpeechAccent';
import { useWeakPoints } from '../hooks/useWeakPoints';
import { shuffleArray } from '../utils/array';
import { isDrillablePhraseSource } from '../utils/drillablePhrases';
import { isModifiedOrComposing, isNativeActivation, isSpaceKey, shouldIgnoreShortcutTarget } from '../utils/drillShortcuts';
import { buildShadowingSteps, buildWeakPointTracks, extractSectionTracks } from '../utils/shadowingPlaylist';
import type { ShadowingPattern, ShadowingStep, ShadowingTrack } from '../utils/shadowingPlaylist';
import { resolveAccentLang, selectVoice } from '../utils/speechVoice';
import type { EnglishAccent } from '../utils/speechVoice';

const TITLE = '聞き流し・シャドーイング';
const SECTION_SOURCES = [
  ['phrases', 'フレーズ'],
  ['vocabulary', '単語'],
  ['idioms', 'イディオム'],
  ['toeic', 'TOEIC'],
] as const;
const SOURCES = [...SECTION_SOURCES, ['bookmarks', 'ブックマーク'], ['weak', '弱点'], ['decks', 'カスタムデッキ']] as const;
type Source = (typeof SOURCES)[number][0];

const PATTERNS: Record<ShadowingPattern, string> = {
  'en-pause-ja-en': '英 → 間 → 日 → 英',
  'en-pause': '英 → 間',
  'ja-pause-en': '日 → 間 → 英',
  'en-only': '英のみ',
};

const PHASE_LABELS = { en: '英語を再生中', ja: '日本語を再生中', pause: 'ポーズ中' };
const PAGE_SIZE = 20;
const PANEL = 'min-w-0 rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800';
const CONTROL = 'min-h-11 min-w-11 rounded-lg focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-indigo-400 dark:focus-visible:ring-offset-gray-800 disabled:opacity-45';
const BUTTON = `${CONTROL} inline-flex items-center justify-center gap-2 border border-gray-300 px-3 text-sm font-medium hover:bg-gray-100 active:bg-gray-200 disabled:pointer-events-none dark:border-gray-600 dark:hover:bg-gray-700 dark:active:bg-gray-600`;
const SELECT = `${CONTROL} w-full min-w-0 border border-gray-300 bg-white px-2 text-sm font-medium scheme-light dark:border-gray-600 dark:bg-gray-800 dark:scheme-dark`;
const PRESSED = 'border-indigo-400 bg-indigo-50 text-indigo-800 dark:border-indigo-500 dark:bg-indigo-950 dark:text-indigo-200';

const sectionTracks = new Map<string, ShadowingTrack[]>(SECTION_SOURCES.map(([id]) => [id, extractSectionTracks(sections, id)]));
const EMPTY_TRACKS: ShadowingTrack[] = [];

type PlaybackContext = { tracks: ShadowingTrack[]; accent: EnglishAccent };
type Playback = {
  context: PlaybackContext;
  index: number;
  status: 'idle' | 'playing' | 'paused' | 'finished' | 'error';
  step: number;
  phase?: ShadowingStep['kind'];
  remainingPause?: number;
};

function NumberSetting({ label, value, options, suffix, onChange }: {
  label: string;
  value: number;
  options: number[];
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      {label}
      <select className={SELECT} value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {options.map((option) => <option key={option} value={option}>{option}{suffix}</option>)}
      </select>
    </label>
  );
}

export default function ShadowingPage() {
  const { bookmarks } = useBookmarks();
  const { weakPoints } = useWeakPoints();
  const { decks } = useCustomDecks();
  const { accent, setAccent } = useSpeechAccent();
  const { record } = useLastActivity();
  const [source, setSource] = useState<Source>('phrases');
  const [deckId, setDeckId] = useState('');
  const [shuffled, setShuffled] = useState<{ base: ShadowingTrack[]; order: ShadowingTrack[] } | null>(null);
  const [pattern, setPattern] = useState<ShadowingPattern>('en-pause-ja-en');
  const [rate, setRate] = useState(1);
  const [pauseSec, setPauseSec] = useState(3);
  const [repeat, setRepeat] = useState(1);
  const [showEnglish, setShowEnglish] = useState(true);
  const [showJapanese, setShowJapanese] = useState(true);
  const [storedPlayback, setPlayback] = useState<Playback | null>(null);
  const [browsing, setBrowsing] = useState<{ context: PlaybackContext; index: number; page: number } | null>(null);

  const sequenceRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);
  const pauseDeadlineRef = useRef<number | undefined>(undefined);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const activeDeckId = decks.some(({ id }) => id === deckId) ? deckId : '';
  const bookmarkTracks = useMemo(() => bookmarks.filter(({ source, english, japanese }) => {
    const [section, category] = source.split('/');
    return isDrillablePhraseSource(section, category) && english.trim() && japanese.trim();
  }), [bookmarks]);
  const weakTracks = useMemo(() => buildWeakPointTracks(weakPoints), [weakPoints]);
  const deckTracks = useMemo(() => decks
    .filter(({ id }) => !activeDeckId || id === activeDeckId)
    .flatMap((deck) => deck.items
      .filter((item) => typeof item?.id === 'string' && typeof item.english === 'string' && item.english.trim()
        && typeof item.japanese === 'string' && item.japanese.trim())
      .map(({ id, english, japanese }) => ({ id: `${deck.id}/${id}`, english, japanese, category: deck.name }))),
  [activeDeckId, decks]);
  const userTracks: Partial<Record<Source, ShadowingTrack[]>> = { bookmarks: bookmarkTracks, weak: weakTracks, decks: deckTracks };
  const baseTracks = userTracks[source] ?? sectionTracks.get(source) ?? EMPTY_TRACKS;
  const isShuffled = shuffled?.base === baseTracks;
  const tracks = isShuffled ? shuffled.order : baseTracks;
  const context = useMemo(() => ({ tracks, accent }), [tracks, accent]);
  const playback = storedPlayback?.context === context ? storedPlayback : undefined;
  const index = playback?.index ?? (storedPlayback?.context.tracks === tracks ? storedPlayback.index : 0);
  const track = tracks[index];
  const status = playback?.status ?? 'idle';
  const playing = status === 'playing';
  const page = browsing?.context === context && browsing.index === index ? browsing.page : Math.floor(index / PAGE_SIZE);
  const pageCount = Math.ceil(tracks.length / PAGE_SIZE);
  const synth = typeof window !== 'undefined' && typeof window.SpeechSynthesisUtterance === 'function'
    ? window.speechSynthesis : undefined;

  const invalidate = useCallback(() => {
    sequenceRef.current++;
    window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
    pauseDeadlineRef.current = undefined;
    const utterance = utteranceRef.current;
    if (utterance) {
      utteranceRef.current = null;
      utterance.onend = null;
      utterance.onerror = null;
      window.speechSynthesis?.cancel();
    }
  }, []);

  useLayoutEffect(() => invalidate, [context, invalidate]);
  useActivityTimer('shadowing', playing);
  useEffect(() => {
    record({ path: '/shadowing', label: TITLE });
  }, [record]);

  function stop(at = index) {
    invalidate();
    setPlayback({ context, index: at, status: 'idle', step: 0 });
  }

  function playFrom(startIndex: number, startStep = 0, remainingPause?: number) {
    if (!synth || !tracks[startIndex]) return;
    invalidate();
    const sequence = sequenceRef.current;
    const speech = synth;

    function playTrack(trackIndex: number, firstStep = 0, firstPause?: number) {
      const steps = buildShadowingSteps(tracks[trackIndex], pattern, pauseSec, repeat);
      const englishLang = resolveAccentLang(accent, trackIndex);

      function runStep(stepIndex: number, pauseMs = pauseSec * 1000) {
        if (sequence !== sequenceRef.current) return;
        const step = steps[stepIndex];
        if (!step) {
          recordStudyDayInStorage();
          const next = trackIndex + 1;
          if (next === tracks.length) {
            setPlayback({ context, index: trackIndex, status: 'finished', step: 0 });
          } else {
            // Yield between tracks even if the speech engine completes synchronously.
            timerRef.current = window.setTimeout(() => {
              if (sequence !== sequenceRef.current) return;
              timerRef.current = undefined;
              playTrack(next);
            }, 0);
            setPlayback({ context, index: next, status: 'playing', step: 0 });
          }
          return;
        }

        setPlayback({ context, index: trackIndex, status: 'playing', step: stepIndex, phase: step.kind });
        if (step.kind === 'pause') {
          pauseDeadlineRef.current = Date.now() + pauseMs;
          timerRef.current = window.setTimeout(() => {
            if (sequence !== sequenceRef.current) return;
            timerRef.current = undefined;
            pauseDeadlineRef.current = undefined;
            runStep(stepIndex + 1);
          }, pauseMs);
          return;
        }

        const utterance = new window.SpeechSynthesisUtterance(step.text);
        utterance.lang = step.lang === 'ja' ? 'ja-JP' : englishLang;
        utterance.rate = rate;
        utteranceRef.current = utterance;

        function releaseUtterance() {
          if (sequence !== sequenceRef.current || utteranceRef.current !== utterance) return false;
          utteranceRef.current = null;
          utterance.onend = null;
          utterance.onerror = null;
          return true;
        }

        function handleError() {
          if (!releaseUtterance()) return;
          setPlayback({ context, index: trackIndex, status: 'error', step: 0 });
        }

        utterance.onend = () => {
          if (releaseUtterance()) runStep(stepIndex + 1);
        };
        utterance.onerror = handleError;
        try {
          const voice = selectVoice(speech.getVoices(), { lang: utterance.lang });
          if (voice) utterance.voice = voice;
          speech.speak(utterance);
        } catch {
          handleError();
        }
      }

      runStep(firstStep, firstPause);
    }

    playTrack(startIndex, startStep, remainingPause);
  }

  function togglePlayback() {
    if (playing && playback) {
      const deadline = pauseDeadlineRef.current;
      invalidate();
      // Keep the remaining silence. A spoken step resumes from the start of that utterance.
      const remainingPause = deadline === undefined ? undefined : Math.max(0, deadline - Date.now());
      setPlayback({ ...playback, status: 'paused', remainingPause });
      return;
    }
    const paused = status === 'paused' ? playback : undefined;
    playFrom(status === 'finished' ? 0 : index, paused?.step, paused?.remainingPause);
  }

  function jumpTo(next: number) {
    if (next < 0 || next >= tracks.length || next === index) return;
    if (playing) playFrom(next);
    else stop(next);
  }

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!track || event.defaultPrevented || event.repeat || event.shiftKey || isModifiedOrComposing(event)
      || shouldIgnoreShortcutTarget(event.target) || shouldIgnoreShortcutTarget(document.activeElement)) return;
    if (isSpaceKey(event) && synth && !isNativeActivation(event)) {
      event.preventDefault();
      togglePlayback();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      jumpTo(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleShortcut(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  function changeSource(next: Source) {
    if (next === source) return;
    stop(0);
    setShuffled(null);
    setBrowsing(null);
    setSource(next);
  }

  function changeDeck(next: string) {
    stop(0);
    setShuffled(null);
    setBrowsing(null);
    setDeckId(next);
  }

  function toggleShuffle() {
    stop(0);
    setBrowsing(null);
    setShuffled(isShuffled ? null : { base: baseTracks, order: shuffleArray(baseTracks) });
  }

  let phaseLabel = '再生待ち';
  if (playing && playback?.phase) phaseLabel = PHASE_LABELS[playback.phase];
  else if (playing) phaseLabel = '次のトラックを準備中';
  else if (status === 'paused') phaseLabel = '一時停止中';
  else if (status === 'finished') phaseLabel = '再生完了';

  return (
    <div className="mx-auto max-w-5xl space-y-5 text-gray-900 dark:text-gray-100">
      <header className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
          <Headphones aria-hidden="true" className="size-6" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{TITLE}</h1>
      </header>

      <section aria-label="教材の選択" className={`${PANEL} flex flex-wrap gap-4 p-4`}>
        <label className="grid min-w-0 flex-1 basis-36 gap-1 text-sm">
          ソース
          <select value={source} onChange={(event) => changeSource(event.target.value as Source)} className={SELECT}>
            {SOURCES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        {source === 'decks' && decks.length > 0 && (
          <label className="grid min-w-0 flex-1 basis-36 gap-1 text-sm">
            デッキ
            <select className={SELECT} value={activeDeckId} onChange={(event) => changeDeck(event.target.value)}>
              <option value="">すべてのデッキ</option>
              {decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}
            </select>
          </label>
        )}
      </section>

      {!synth && (
        <p role="status" className={`${PANEL} p-4 text-sm`}>
          お使いのブラウザは音声合成に対応していません。字幕とプレイリストは引き続き利用できます。
        </p>
      )}

      {!track ? (
        <section className={`${PANEL} space-y-3 p-6`}>
          <h2 className="text-lg font-semibold">再生できる教材がまだありません</h2>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {source === 'bookmarks' && '学習中に保存したブックマークがここに表示されます。'}
            {source === 'weak' && '英語と日本語の両方がある弱点アイテムがここに表示されます。'}
            {source === 'decks' && 'デッキに英語と日本語の両方が入ったカードを追加すると、ここで再生できます。'}
            {'よければ別のソースから始めてみましょう。'}
          </p>
          <button type="button" className={BUTTON} onClick={() => changeSource(source === 'phrases' ? 'vocabulary' : 'phrases')}>
            {source === 'phrases' ? '単語' : 'フレーズ'}に切り替える <ArrowRight aria-hidden="true" className="size-4" />
          </button>
        </section>
      ) : (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <section aria-label="シャドーイングプレイヤー" className={PANEL}>
            <div className="space-y-4 p-4 sm:p-6">
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm font-medium text-gray-600 dark:text-gray-300">
                <p role="status" aria-live="polite">{status === 'error' ? '音声を再生できませんでした。もう一度お試しください。' : phaseLabel}</p>
                <span className="tabular-nums">{index + 1} / {tracks.length}</span>
              </div>
              <progress aria-label="プレイリスト内の現在位置" aria-valuetext={`${tracks.length} 件中 ${index + 1} 件目`}
                max={tracks.length} value={index + 1} className="block h-2 w-full accent-indigo-600 dark:accent-indigo-400" />
              <div className="flex min-h-36 flex-col justify-center gap-2 rounded-xl bg-indigo-50/70 px-4 py-5 [overflow-wrap:anywhere] dark:bg-indigo-950/50">
                {track.category && <p className="text-sm font-medium text-indigo-800 dark:text-indigo-300">{track.category}</p>}
                {showEnglish && <p lang="en" className="text-xl font-semibold leading-snug sm:text-2xl">{track.english}</p>}
                {showJapanese && <p className="leading-relaxed text-gray-700 dark:text-gray-200">{track.japanese}</p>}
                {!showEnglish && !showJapanese && <p className="text-sm text-gray-600 dark:text-gray-300">字幕は非表示です</p>}
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" className={BUTTON} aria-label="前へ" aria-keyshortcuts="ArrowLeft"
                  disabled={index === 0} onClick={() => jumpTo(index - 1)}>
                  <SkipBack aria-hidden="true" className="size-5" />
                </button>
                <button type="button" aria-keyshortcuts="Space" disabled={!synth} onClick={togglePlayback}
                  className={`${CONTROL} inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-800 active:bg-indigo-900 dark:bg-indigo-500 dark:text-gray-950 dark:hover:bg-indigo-400`}>
                  {playing ? <Pause aria-hidden="true" className="size-5" /> : <Play aria-hidden="true" className="size-5" />}
                  {playing ? '一時停止' : status === 'paused' ? '再開' : '再生'}
                </button>
                <button type="button" className={BUTTON} aria-label="停止" disabled={status === 'idle'}
                  onClick={() => stop()}>
                  <Square aria-hidden="true" className="size-4" />
                </button>
                <button type="button" className={BUTTON} aria-label="次へ" aria-keyshortcuts="ArrowRight"
                  disabled={index === tracks.length - 1} onClick={() => jumpTo(index + 1)}>
                  <SkipForward aria-hidden="true" className="size-5" />
                </button>
              </div>

              <div aria-label="字幕と再生順" role="group" className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={isShuffled} onClick={toggleShuffle} disabled={tracks.length < 2}
                  className={`${BUTTON} ${isShuffled ? PRESSED : ''}`}>
                  <Shuffle aria-hidden="true" className="size-4" /> シャッフル
                </button>
                <button type="button" aria-pressed={showEnglish} onClick={() => setShowEnglish(!showEnglish)}
                  className={`${BUTTON} ${showEnglish ? PRESSED : ''}`}>英語字幕</button>
                <button type="button" aria-pressed={showJapanese} onClick={() => setShowJapanese(!showJapanese)}
                  className={`${BUTTON} ${showJapanese ? PRESSED : ''}`}>日本語字幕</button>
              </div>
            </div>

            <fieldset className="mx-4 mb-4 grid min-w-0 grid-cols-2 items-end gap-3 border-t border-gray-200 pt-3 sm:mx-6 sm:mb-6 sm:grid-cols-3 dark:border-gray-700">
              <legend className="pe-2 text-sm font-semibold">再生設定</legend>
              <label className="col-span-2 grid min-w-0 gap-1 text-sm">
                再生パターン
                <select className={SELECT} value={pattern} onChange={(event) => {
                  stop();
                  setPattern(event.target.value as ShadowingPattern);
                }}>
                  {Object.entries(PATTERNS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
              <NumberSetting label="再生速度" value={rate} options={[0.75, 1, 1.25, 1.5]} suffix="x"
                onChange={(value) => { stop(); setRate(value); }} />
              <NumberSetting label="ポーズ秒数" value={pauseSec} options={[0, 1.5, 3, 5]} suffix="s"
                onChange={(value) => { stop(); setPauseSec(value); }} />
              <NumberSetting label="リピート" value={repeat} options={[1, 2, 3]} suffix="x"
                onChange={(value) => { stop(); setRepeat(value); }} />
              <SpeechAccentSelect accent={accent} onChange={(value) => { stop(); setAccent(value); }} />
            </fieldset>
          </section>

          <section aria-labelledby="shadowing-playlist" className={`${PANEL} p-4 sm:p-5`}>
            <h2 id="shadowing-playlist" className="mb-3 flex items-center gap-2 font-semibold">
              <ListMusic aria-hidden="true" className="size-5 text-indigo-700 dark:text-indigo-300" /> プレイリスト
            </h2>
            <ol start={page * PAGE_SIZE + 1} className="max-h-80 space-y-1 overflow-y-auto p-1 lg:max-h-[32rem]">
              {tracks.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((item, offset) => {
                const position = page * PAGE_SIZE + offset;
                const current = position === index;
                return (
                  <li key={item.id}>
                    <button type="button" aria-current={current ? 'true' : undefined} onClick={() => jumpTo(position)}
                      className={`${CONTROL} flex w-full items-center gap-3 px-2 py-2 text-start text-sm hover:bg-gray-100 active:bg-gray-200 dark:hover:bg-gray-700 dark:active:bg-gray-600 ${current ? PRESSED : ''}`}>
                      <span className="w-8 shrink-0 tabular-nums">{position + 1}</span>
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {showEnglish && <span lang="en" className="block font-medium">{item.english}</span>}
                        {showJapanese && <span className="block text-gray-600 dark:text-gray-300">{item.japanese}</span>}
                        {!showEnglish && !showJapanese && <span>トラック {position + 1}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {pageCount > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-200 pt-3 dark:border-gray-700">
                <button type="button" className={BUTTON} aria-label="一覧の前ページ" disabled={page === 0}
                  onClick={() => setBrowsing({ context, index, page: page - 1 })}>
                  <ArrowLeft aria-hidden="true" className="size-4" />
                </button>
                <span className="text-sm tabular-nums" aria-live="polite">{page + 1} / {pageCount} ページ</span>
                <button type="button" className={BUTTON} aria-label="一覧の次ページ" disabled={page === pageCount - 1}
                  onClick={() => setBrowsing({ context, index, page: page + 1 })}>
                  <ArrowRight aria-hidden="true" className="size-4" />
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
