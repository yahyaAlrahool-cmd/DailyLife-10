import { useCallback, useEffect, useRef, useState } from 'react';
import {
  appendTranscript, classifyRecognitionError, getRecognitionConstructor, isRestartStorm, STORM_ISSUE,
  type RecognitionIssue, type SpeechRecognitionEventLike, type SpeechRecognitionLike,
} from '@/lib/speech';

export type RecognitionStatus = 'idle' | 'starting' | 'listening' | 'reconnecting' | 'paused' | 'error';
export type MicPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

/**
 * Web Speech API wrapper (Chrome / Edge). Keeps the recognized text across pauses and automatic restarts.
 * It never records audio: only recognized text exists.
 */
export function useSpeechRecognition(lang = 'en-US') {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [status, setStatus] = useState<RecognitionStatus>('idle');
  const [permission, setPermission] = useState<MicPermission>('unknown');
  const [issue, setIssue] = useState<RecognitionIssue | null>(null);
  const [finalText, setFinalText] = useState('');
  const [interim, setInterim] = useState('');
  const [startedAt, setStartedAt] = useState<string | null>(null);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const wanted = useRef(false);
  const finalRef = useRef('');
  const interimRef = useRef('');
  const stamps = useRef<number[]>([]);
  const restartTimer = useRef<number | undefined>(undefined);
  const waiters = useRef<Array<(text: string) => void>>([]);
  const startedRef = useRef<string | null>(null);

  useEffect(() => { setSupported(getRecognitionConstructor() !== null); }, []);

  useEffect(() => {
    let cancelled = false;
    let handle: PermissionStatus | null = null;
    const api = typeof navigator !== 'undefined' ? navigator.permissions : undefined;
    if (!api?.query) return;
    api.query({ name: 'microphone' as PermissionName }).then(p => {
      if (cancelled) return;
      handle = p;
      setPermission(p.state as MicPermission);
      p.onchange = () => setPermission(p.state as MicPermission);
    }).catch(() => { /* Safari and some browsers don't expose microphone permission */ });
    return () => { cancelled = true; if (handle) handle.onchange = null; };
  }, []);

  const mergeInterim = useCallback(() => {
    if (!interimRef.current) return;
    finalRef.current = appendTranscript(finalRef.current, interimRef.current);
    interimRef.current = '';
    setFinalText(finalRef.current);
    setInterim('');
  }, []);

  const launch = useCallback(() => {
    const Ctor = getRecognitionConstructor();
    if (!Ctor || !wanted.current) return;
    const rec = new Ctor();
    rec.lang = lang; rec.continuous = true; rec.interimResults = true;
    rec.onstart = () => { setStatus('listening'); setPermission(p => (p === 'denied' ? p : 'granted')); };
    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let pending = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const piece = result?.[0]?.transcript ?? '';
        if (result?.isFinal) finalRef.current = appendTranscript(finalRef.current, piece);
        else pending += piece;
      }
      interimRef.current = pending.trim();
      setFinalText(finalRef.current);
      setInterim(interimRef.current);
    };
    rec.onerror = (event: { error: string }) => {
      const found = classifyRecognitionError(event.error);
      if (found.kind === 'aborted' || found.kind === 'no-speech') return;
      if (found.fatal) {
        wanted.current = false;
        setIssue(found);
        setStatus('error');
        if (found.kind === 'permission') setPermission('denied');
      }
    };
    rec.onend = () => {
      recRef.current = null;
      mergeInterim();
      const pending = waiters.current; waiters.current = [];
      pending.forEach(resolve => resolve(finalRef.current));
      if (!wanted.current) return;
      const now = Date.now();
      stamps.current = [...stamps.current.filter(t => now - t < 6000), now];
      if (isRestartStorm(stamps.current, now)) {
        wanted.current = false; setIssue(STORM_ISSUE); setStatus('error'); return;
      }
      setStatus('reconnecting');
      restartTimer.current = window.setTimeout(launch, 300);
    };
    recRef.current = rec;
    try { rec.start(); } catch { /* already started */ }
  }, [lang, mergeInterim]);

  const start = useCallback(() => {
    if (!getRecognitionConstructor()) {
      setIssue({ kind: 'unknown', fatal: true, message: 'Speech recognition isn’t available in this browser.' });
      setStatus('error');
      return;
    }
    if (wanted.current) return;
    wanted.current = true;
    stamps.current = [];
    setIssue(null);
    setStatus('starting');
    if (!startedRef.current) { startedRef.current = new Date().toISOString(); setStartedAt(startedRef.current); }
    launch();
  }, [launch]);

  const pause = useCallback(() => {
    wanted.current = false;
    window.clearTimeout(restartTimer.current);
    recRef.current?.stop();
    setStatus(s => (s === 'error' ? s : 'paused'));
  }, []);

  /** Stops listening and resolves with the full recognized text once the browser has delivered its last result. */
  const stopAndWait = useCallback((): Promise<string> => {
    wanted.current = false;
    window.clearTimeout(restartTimer.current);
    const rec = recRef.current;
    if (!rec) { mergeInterim(); return Promise.resolve(finalRef.current); }
    return new Promise<string>(resolve => {
      const timeout = window.setTimeout(() => { mergeInterim(); resolve(finalRef.current); }, 900);
      waiters.current.push(text => { window.clearTimeout(timeout); resolve(text); });
      rec.stop();
    });
  }, [mergeInterim]);

  /** Replaces the recognized text (used to restore a draft or to clear the transcript). */
  const setText = useCallback((text: string) => {
    finalRef.current = text; interimRef.current = '';
    setFinalText(text); setInterim('');
  }, []);

  const setStart = useCallback((iso: string | null) => { startedRef.current = iso; setStartedAt(iso); }, []);

  useEffect(() => () => {
    wanted.current = false;
    window.clearTimeout(restartTimer.current);
    const rec = recRef.current;
    if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { if (rec.abort) { rec.abort(); } else { rec.stop(); } } catch { /* ignore */ } }
  }, []);

  return { supported, status, permission, issue, finalText, interim, startedAt, start, pause, stopAndWait, setText, setStart };
}
