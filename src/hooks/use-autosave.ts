import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Debounced autosave. Saves are serialized, a local backup callback runs on every change,
 * and a pending change is flushed when the learner hides the tab or leaves the page.
 * The first value after `enabled` becomes true is the baseline and is not re-saved.
 */
export function useAutosave<T>({ value, enabled, delayMs, save, onLocal }: {
  value: T; enabled: boolean; delayMs: number; save: (value: T) => Promise<void>; onLocal?: (value: T) => void;
}) {
  const [state, setState] = useState<SaveState>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const latest = useRef(value);
  const baseline = useRef<{ set: boolean; value: T | undefined }>({ set: false, value: undefined });
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<number | undefined>(undefined);
  const saveRef = useRef(save);
  const localRef = useRef(onLocal);
  saveRef.current = save;
  localRef.current = onLocal;
  latest.current = value;

  const run = useCallback((v: T): Promise<void> => {
    const job = chain.current.then(async () => {
      setState('saving');
      try {
        await saveRef.current(v);
        setSavedAt(new Date());
        setState(timer.current === undefined ? 'saved' : 'idle');
      } catch (error) {
        setState('error');
        throw error;
      }
    });
    chain.current = job.catch(() => undefined);
    return job;
  }, []);

  /** Saves immediately (optionally a different value than the one on screen) and rejects if the save fails. */
  const saveNow = useCallback((override?: T): Promise<void> => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    return run(override === undefined ? latest.current : override);
  }, [run]);

  useEffect(() => {
    if (!enabled) return;
    if (!baseline.current.set) { baseline.current = { set: true, value }; return; }
    if (Object.is(baseline.current.value, value)) return;
    baseline.current.value = value;
    localRef.current?.(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = undefined; void run(latest.current).catch(() => undefined); }, delayMs);
  }, [value, enabled, delayMs, run]);

  useEffect(() => {
    const flushPending = () => {
      if (timer.current === undefined) return;
      window.clearTimeout(timer.current);
      timer.current = undefined;
      void run(latest.current).catch(() => undefined);
    };
    const onHide = () => { if (document.visibilityState === 'hidden') flushPending(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushPending);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flushPending);
      flushPending();
    };
  }, [run]);

  return { state, savedAt, saveNow };
}
