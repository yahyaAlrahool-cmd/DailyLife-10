import type { StorySentence } from "@/lib/simple/schemas";

export const PAUSE_BETWEEN_SENTENCES_MS = 300;
export const WORDS_PER_SECOND_AT_1X = 2.5;

export interface TimedSentence extends StorySentence {
  index: number;
  resolvedStartMs: number;
  resolvedEndMs: number;
}

export function countSentenceWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function estimateSentenceSpeechMs(text: string, rate = 1): number {
  const safeRate = Math.max(0.5, rate);
  const words = Math.max(1, countSentenceWords(text));
  return Math.max(300, Math.round((words / WORDS_PER_SECOND_AT_1X / safeRate) * 1000));
}

export function estimateSentenceDurationMs(text: string, rate = 1): number {
  return estimateSentenceSpeechMs(text, rate) + PAUSE_BETWEEN_SENTENCES_MS;
}

export interface EstimatedTtsTimeline {
  timed: TimedSentence[];
  totalMs: number;
  totalDurationSec: number;
}

/**
 * Estimates sentence timings for TTS playback from word count (~2.5 words/sec / rate + 300ms pause).
 * Total = measured real durations so far + pure text estimate for remaining sentences.
 */
export function estimateTtsTimeline(
  sentences: readonly StorySentence[],
  rate = 1,
  measuredMsByIdx: Readonly<Record<number, number>> = {},
): EstimatedTtsTimeline {
  if (sentences.length === 0) {
    return { timed: [], totalMs: 0, totalDurationSec: 0 };
  }

  let cursorMs = 0;
  const timed: TimedSentence[] = sentences.map((s, index) => {
    const measured = measuredMsByIdx[index];
    const durationMs =
      typeof measured === "number" && Number.isFinite(measured) && measured > 0
        ? Math.round(measured)
        : estimateSentenceDurationMs(s.text, rate);
    const start = cursorMs;
    const end = start + durationMs;
    cursorMs = end;
    return {
      ...s,
      index,
      resolvedStartMs: start,
      resolvedEndMs: end,
    };
  });

  const totalMs = cursorMs;
  const totalDurationSec = Math.max(1, Math.round(totalMs / 1000));
  return { timed, totalMs, totalDurationSec };
}

/**
 * Resolves sentence timing using explicit startMs/endMs when present;
 * splits explicit totalDurationSec proportionally by character count when provided;
 * otherwise uses word-count TTS estimation (never a hardcoded 180s fallback).
 */
export function resolveSentenceTimings(
  sentences: readonly StorySentence[],
  totalDurationSec?: number | null,
): TimedSentence[] {
  if (sentences.length === 0) return [];
  if (totalDurationSec === null || totalDurationSec === undefined || totalDurationSec <= 0) {
    return estimateTtsTimeline(sentences, 1).timed;
  }

  const totalMs = Math.max(1000, Math.round(totalDurationSec * 1000));
  const totalChars = sentences.reduce((acc, s) => acc + Math.max(1, s.text.length), 0);

  let cursorMs = 0;
  return sentences.map((s, index) => {
    if (s.startMs !== null && s.endMs !== null && s.endMs > s.startMs) {
      cursorMs = s.endMs;
      return {
        ...s,
        index,
        resolvedStartMs: s.startMs,
        resolvedEndMs: s.endMs,
      };
    }

    const weight = Math.max(1, s.text.length) / Math.max(1, totalChars);
    const sliceMs =
      index === sentences.length - 1
        ? totalMs - cursorMs
        : Math.max(800, Math.round(totalMs * weight));
    const start = cursorMs;
    const end = Math.min(totalMs, start + sliceMs);
    cursorMs = end;
    return {
      ...s,
      index,
      resolvedStartMs: start,
      resolvedEndMs: Math.max(start + 500, end),
    };
  });
}

export function findSentenceIndexAtMs(timed: readonly TimedSentence[], ms: number): number {
  if (timed.length === 0) return 0;
  for (let i = 0; i < timed.length; i++) {
    const row = timed[i]!;
    if (ms >= row.resolvedStartMs && ms < row.resolvedEndMs) return i;
  }
  return ms >= (timed.at(-1)?.resolvedEndMs ?? 0) ? timed.length - 1 : 0;
}
