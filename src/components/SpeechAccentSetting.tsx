import { useId } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { useSpeechAccent } from '../hooks/useSpeechAccent';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { ENGLISH_ACCENTS } from '../utils/speechVoice';

const PREVIEW_TEXT = 'Could you tell me where the nearest train station is?';
const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:focus-visible:outline-indigo-400';

export default function SpeechAccentSetting() {
  const headingId = useId();
  const descriptionId = useId();
  const { accent, setAccent } = useSpeechAccent();
  const { speak, stop, speaking } = useSpeechSynthesis();
  const selected = ENGLISH_ACCENTS.find(({ id }) => id === accent);
  const canPreview = typeof window !== 'undefined' && !!window.speechSynthesis
    && typeof SpeechSynthesisUtterance !== 'undefined';

  function preview(seedIndex: number) {
    const next = accent === 'mixed' && seedIndex < 2 ? () => preview(seedIndex + 1) : undefined;
    speak(PREVIEW_TEXT, next, { accent, seedIndex });
  }

  return (
    <section
      aria-labelledby={headingId}
      className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-700 dark:bg-gray-800"
    >
      <h2 id={headingId} className="text-lg font-bold text-gray-900 dark:text-gray-100">
        音声アクセント
      </h2>
      <div role="group" aria-labelledby={headingId} aria-describedby={descriptionId} className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ENGLISH_ACCENTS.map(({ id, label, shortLabel }) => (
          <button
            key={id}
            type="button"
            aria-label={id === 'mixed' ? label : `${shortLabel} ${label}`}
            aria-pressed={accent === id}
            onClick={() => {
              if (accent === id) return;
              stop();
              setAccent(id);
            }}
            className={`min-h-[44px] min-w-[44px] cursor-pointer rounded-lg border px-2 py-2 text-sm font-semibold ${FOCUS_RING} ${
              accent === id
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-gray-300 text-gray-700 hover:bg-gray-50 active:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700 dark:active:bg-gray-600'
            }`}
          >
            {id === 'mixed' ? label : shortLabel}
          </button>
        ))}
      </div>
      <p id={descriptionId} className="mt-3 text-sm text-gray-600 dark:text-gray-300">
        {selected?.description}
      </p>
      <button
        type="button"
        disabled={!canPreview}
        onClick={speaking ? stop : () => preview(0)}
        className={`mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 text-sm font-medium text-indigo-700 enabled:cursor-pointer enabled:hover:bg-indigo-100 enabled:active:bg-indigo-200 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 dark:enabled:hover:bg-indigo-900/60 dark:enabled:active:bg-indigo-900 ${FOCUS_RING}`}
      >
        {speaking ? <Square aria-hidden="true" className="size-4" /> : <Volume2 aria-hidden="true" className="size-4" />}
        {speaking ? '試聴を停止' : '試聴する'}
      </button>
      {!canPreview && (
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">このブラウザーでは試聴できません。</p>
      )}
    </section>
  );
}
