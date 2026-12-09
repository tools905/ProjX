'use client';
import { useEffect, useState } from 'react';

/**
 * F-VIVA-06: the student's own viva settings, chosen on Viva setup and used by every viva (practice and real).
 * Kept in this browser only: they change how the viva sounds and looks, never what is asked or how it is marked.
 */
export interface VivaPrefs {
  micId: string | null; camId: string | null;
  /** Examiner voice (speechSynthesis voice name) and speed. */
  voice: string | null; rate: number;
  /** Speak answers (speech recognition) or type them. */
  answer: 'speak' | 'type';
  captions: boolean; large: boolean;
  /** Set once the dummy viva has been completed in this browser. */
  dummyDoneAt: string | null;
}
export const DEFAULT_PREFS: VivaPrefs = { micId: null, camId: null, voice: null, rate: 0.95, answer: 'speak', captions: true, large: false, dummyDoneAt: null };
const KEY = 'projx.vivaPrefs';

export function readPrefs(): VivaPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try { return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<VivaPrefs>) }; } catch { return DEFAULT_PREFS; }
}
export function useVivaPrefs() {
  const [p, setP] = useState<VivaPrefs>(DEFAULT_PREFS);
  useEffect(() => setP(readPrefs()), []);
  const save = (next: Partial<VivaPrefs>) => setP((cur) => { const v = { ...cur, ...next }; localStorage.setItem(KEY, JSON.stringify(v)); return v; });
  return [p, save] as const;
}

/** Media constraints for the chosen devices (falls back to the default device). */
export function mediaFor(p: VivaPrefs, camera: boolean): MediaStreamConstraints {
  return {
    audio: { echoCancellation: true, noiseSuppression: true, ...(p.micId ? { deviceId: { ideal: p.micId } } : {}) },
    video: camera ? { width: 320, height: 240, ...(p.camId ? { deviceId: { ideal: p.camId } } : {}) } : false,
  };
}

/**
 * The examiner's voice, made to sound more like a person (F-VIVA-06): the most natural voice this browser has (neural or
 * "natural" voices first, then known good English ones), spoken a sentence at a time with short pauses and a slightly
 * varied pace, instead of one flat block. The student can still pick a voice and speed on Viva setup.
 */
const NATURAL = [/natural/i, /neural/i, /online/i, /google uk english female/i, /google us english/i, /samantha/i, /karen/i, /moira/i, /tessa/i, /daniel/i, /aria/i, /jenny/i, /neerja/i, /heera/i, /rishi/i];
export function bestVoice(p: Pick<VivaPrefs, 'voice'>): SpeechSynthesisVoice | undefined {
  if (typeof speechSynthesis === 'undefined') return undefined;
  const all = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (p.voice) { const v = all.find((x) => x.name === p.voice); if (v) return v; }
  for (const re of NATURAL) { const v = all.find((x) => re.test(x.name)); if (v) return v; }
  return all.find((v) => v.lang === 'en-IN') ?? all[0];
}

let speakSeq = 0;
/** Says `text` in the examiner's voice. Calls onSpeaking(true/false) as it starts and stops. Resolves when finished. */
export async function speak(text: string, p: VivaPrefs, onSpeaking?: (on: boolean) => void): Promise<void> {
  if (typeof speechSynthesis === 'undefined' || !text.trim()) return;
  const my = ++speakSeq;
  speechSynthesis.cancel();
  const voice = bestVoice(p);
  const parts = text.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [text];
  onSpeaking?.(true);
  for (const [i, part] of parts.entries()) {
    if (my !== speakSeq) break; // a newer line started (repeat, next question)
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(part);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-IN';
      u.rate = p.rate * (0.96 + Math.random() * 0.08); // small natural variation
      u.pitch = 1.02;
      // Some browsers never fire onend (a stalled voice, speech switched off): don't wait longer than the line could take.
      const t = setTimeout(resolve, 1500 + part.length * 90);
      u.onend = () => { clearTimeout(t); resolve(); }; u.onerror = () => { clearTimeout(t); resolve(); };
      speechSynthesis.speak(u);
    });
    if (i < parts.length - 1) await new Promise((r) => setTimeout(r, 220 + Math.random() * 180)); // breath between sentences
  }
  if (my === speakSeq) onSpeaking?.(false);
}

/** A short, varied acknowledgement before the next question, the way a person would. */
const ACKS = ['Okay, thank you.', 'Got it, thanks.', 'Alright.', 'Thanks for that.', 'Okay.'];
export const ack = () => ACKS[Math.floor(Math.random() * ACKS.length)]!;

type SR = new () => { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null };
export const speechRecognition = (): SR | undefined => (typeof window === 'undefined' ? undefined
  : ((window as unknown as { SpeechRecognition?: SR; webkitSpeechRecognition?: SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: SR }).webkitSpeechRecognition));
