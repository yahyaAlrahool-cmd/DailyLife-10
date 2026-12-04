import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listeningOptions } from '@/services/listening';
import { readingOptions } from '@/services/reading';
import { phrasesOptions, wordsOptions } from '@/services/queries';
import { buildWordQueue } from '@/services/wordNotes';
import { READING_SAMPLES } from '@/lib/reading-content';
import type { PromptSource } from '@/lib/activity-prompts';

/**
 * Collects today's Listening topic, Reading passage, collected words and saved phrases for the
 * Speaking suggestion and Writing topic. `ready` turns true once the data has loaded (or after a short timeout),
 * so the suggestion can be created once and then kept stable.
 */
export function useTodayPromptSource(userId: string, date: string, readingStepId?: string) {
  const listening = useQuery(listeningOptions(userId, date));
  const reading = useQuery({ ...readingOptions(userId, readingStepId ?? ''), enabled: !!readingStepId });
  const words = useQuery(wordsOptions(userId));
  const phrases = useQuery(phrasesOptions(userId));
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setTimedOut(true), 2500); return () => window.clearTimeout(t); }, []);

  const loaded = listening.isFetched && words.isFetched && phrases.isFetched && (!readingStepId || reading.isFetched);
  const source = useMemo<PromptSource>(() => {
    const clips = listening.data?.clips ?? [];
    const latest = [...(listening.data?.progress ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
    const clip = clips.find(c => c.id === latest?.clip_reference) ?? clips[0];
    const passage = reading.data?.passage ?? READING_SAMPLES[0];
    const queue = words.data ? buildWordQueue(words.data) : [];
    return {
      listeningTopic: clip?.topic ?? null, listeningTitle: clip?.title ?? null,
      readingTitle: passage?.title ?? null, readingTopic: passage?.topic ?? null,
      words: queue.map(item => item.word.word).filter((w): w is string => !!w).slice(0, 5),
      phrases: (phrases.data ?? []).map(p => p.phrase_text).slice(0, 3),
    };
  }, [listening.data, reading.data, words.data, phrases.data]);

  return { ready: loaded || timedOut, source };
}
