import { useCallback, useEffect, useRef, useState } from 'react';
import { useSpeechAccent } from './useSpeechAccent';
import { resolveAccentLang, selectVoice, type EnglishAccent } from '../utils/speechVoice';

interface SpeakOptions {
  lang?: string;
  accent?: EnglishAccent;
  pitch?: number;
  rate?: number;
  voice?: SpeechSynthesisVoice;
  seedIndex?: number;
}

export function useSpeechSynthesis() {
  const { accent } = useSpeechAccent();
  const [speaking, setSpeaking] = useState(false);
  const [rate, setRate] = useState(1);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    return () => {
      utteranceRef.current = null;
      window.speechSynthesis?.cancel();
    };
  }, []);

  const speak = useCallback((text: string, onEnd?: () => void, opts?: SpeakOptions) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;

    utteranceRef.current = null;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const chosenAccent = opts?.accent ?? accent;
    // Unseeded clips in mixed mode keep the same accent each time they are replayed.
    const seed = opts?.seedIndex ?? (chosenAccent === 'mixed'
      ? Array.from(text).reduce((sum, char) => sum + char.charCodeAt(0), 0)
      : 0);
    utterance.lang = opts?.lang ?? resolveAccentLang(chosenAccent, seed);
    utterance.rate = opts?.rate ?? rate;
    utterance.pitch = opts?.pitch ?? 1;

    const voice = opts?.voice ?? selectVoice(synth.getVoices(), { lang: utterance.lang });
    if (voice) utterance.voice = voice;

    utterance.onstart = () => {
      if (utteranceRef.current === utterance) setSpeaking(true);
    };
    const finish = () => {
      if (utteranceRef.current !== utterance) return false;
      utteranceRef.current = null;
      setSpeaking(false);
      return true;
    };
    utterance.onend = () => {
      if (finish()) onEnd?.();
    };
    utterance.onerror = finish;

    utteranceRef.current = utterance;
    synth.speak(utterance);
  }, [accent, rate]);

  const stop = useCallback(() => {
    utteranceRef.current = null;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  return { speak, stop, speaking, rate, setRate };
}
