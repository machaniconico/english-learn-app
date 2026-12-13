import { useId } from 'react';
import { ENGLISH_ACCENTS, type EnglishAccent } from '../utils/speechVoice';

interface SpeechAccentSelectProps {
  accent: EnglishAccent;
  onChange: (accent: EnglishAccent) => void;
}

export default function SpeechAccentSelect({ accent, onChange }: SpeechAccentSelectProps) {
  const id = useId();

  return (
    <div className="inline-flex items-center gap-2">
      <label htmlFor={id} className="text-xs font-medium text-gray-600 dark:text-gray-300">
        アクセント
      </label>
      <select
        id={id}
        value={accent}
        onChange={(event) => {
          const option = ENGLISH_ACCENTS.find(({ id }) => id === event.target.value);
          if (option) onChange(option.id);
        }}
        className="min-h-[44px] min-w-[44px] cursor-pointer rounded-lg border border-gray-300 bg-white px-2 text-sm font-medium text-gray-700 scheme-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:scheme-dark dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:focus-visible:outline-indigo-400"
      >
        {ENGLISH_ACCENTS.map(({ id, shortLabel }) => (
          <option key={id} value={id}>{shortLabel}</option>
        ))}
      </select>
    </div>
  );
}
