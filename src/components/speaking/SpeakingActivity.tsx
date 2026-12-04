import { useEffect, useRef, useState } from 'react';
import { Check, Keyboard, Mic, Pause, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAutosave } from '@/hooks/use-autosave';
import { useSpeechRecognition } from '@/hooks/use-speech-recognition';
import { useTodayPromptSource } from '@/hooks/use-today-prompt-source';
import { buildSpeakingPrompt, type ActivityPrompt } from '@/lib/activity-prompts';
import { clearDraft, readDraft, writeDraft } from '@/lib/draft-storage';
import { countWords, formatClock, usedTargets } from '@/lib/text-stats';
import { getSpeakingForStep, saveSpeakingProgress } from '@/services/productions';

type Props = {
  userId: string; sessionId: string; stepId: string; date: string; readingStepId?: string | undefined;
  elapsedSeconds: number; plannedSeconds: number; stepPaused: boolean;
  registerFlush: (flush: (() => Promise<void>) | null) => void;
};
type Source = 'speech' | 'typed';
type Draft = { text: string; source: Source; startedAt: string | null };

const PERMISSION_TEXT = {
  granted: 'Microphone allowed.',
  denied: 'Microphone blocked — change it in your browser’s site settings.',
  prompt: 'Your browser will ask for microphone access when you start.',
  unknown: 'Microphone access will be requested when you start.',
} as const;
const STATUS_TEXT = {
  idle: 'Tap the microphone to start speaking.',
  starting: 'Starting… allow the microphone if your browser asks.',
  listening: 'Listening — speak naturally. Tap to pause.',
  reconnecting: 'Reconnecting…',
  paused: 'Paused — tap to continue.',
  error: 'Stopped — see the message below.',
} as const;

export function SpeakingActivity({ userId, sessionId, stepId, date, readingStepId, elapsedSeconds, plannedSeconds, stepPaused, registerFlush }: Props) {
  const sr = useSpeechRecognition();
  const { ready, source } = useTodayPromptSource(userId, date, readingStepId);
  const draftKey = `dh-speaking:${userId}:${stepId}`;
  const promptKey = `dh-speaking-prompt:${userId}:${stepId}`;
  const [restored, setRestored] = useState(false);
  const [needsSync, setNeedsSync] = useState(false);
  const [mode, setMode] = useState<Source>('speech');
  const [typed, setTyped] = useState('');
  const [prompt, setPrompt] = useState<ActivityPrompt | null>(null);
  const rowExists = useRef(false);
  const startedRef = useRef<string | null>(null);
  const typedUsed = useRef(false);
  const finalFlag = useRef(false);
  const doneRef = useRef(false);
  const elapsedRef = useRef(elapsedSeconds);
  elapsedRef.current = elapsedSeconds;

  const transcript = mode === 'typed' ? typed : sr.finalText;
  const sourceLabel = (): Source => (typedUsed.current ? 'typed' : 'speech');
  const startedValue = () => startedRef.current ?? sr.startedAt;

  // Restore the saved record (and a newer on-device copy, if any).
  useEffect(() => {
    let alive = true;
    void (async () => {
      let row: Awaited<ReturnType<typeof getSpeakingForStep>> = null;
      try { row = await getSpeakingForStep(stepId); } catch { /* offline: the on-device copy below still restores */ }
      const local = readDraft<Draft>(draftKey);
      let text = row?.transcript ?? '';
      let from: Source = row?.transcript_source === 'typed' ? 'typed' : 'speech';
      let started = row?.started_at ?? null;
      let newerLocal = false;
      if (local && local.text && local.text !== text && local.text.length >= text.length) {
        text = local.text; from = local.source; started = local.startedAt ?? started; newerLocal = true;
      }
      if (!alive) return;
      rowExists.current = !!row;
      startedRef.current = started;
      if (started) sr.setStart(started);
      if (from === 'typed') { typedUsed.current = true; setMode('typed'); setTyped(text); } else sr.setText(text);
      setNeedsSync(newerLocal);
      setRestored(true);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId]);

  // No speech recognition in this browser: be honest and offer typing.
  useEffect(() => {
    if (sr.supported === false && restored && mode === 'speech') { setTyped(sr.finalText); setMode('typed'); }
  }, [sr.supported, sr.finalText, restored, mode]);

  const autosave = useAutosave<string>({
    value: transcript, enabled: restored, delayMs: 2500,
    save: async text => {
      if (doneRef.current && !finalFlag.current) return;
      if (!text.trim() && !rowExists.current) return;
      await saveSpeakingProgress({
        userId, sessionId, stepId, transcript: text, source: sourceLabel(), startedAt: startedValue(),
        endedAt: finalFlag.current ? new Date().toISOString() : null, durationSeconds: elapsedRef.current,
      });
      rowExists.current = true;
    },
    onLocal: text => writeDraft(draftKey, { text, source: sourceLabel(), startedAt: startedValue() } satisfies Draft),
  });

  useEffect(() => {
    if (!restored || !needsSync) return;
    setNeedsSync(false);
    void autosave.saveNow().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, needsSync]);

  // Create today's suggestion once, then keep it stable for this step.
  useEffect(() => {
    if (!restored || prompt) return;
    const saved = readDraft<{ prompt: ActivityPrompt }>(promptKey);
    if (saved?.prompt) { setPrompt(saved.prompt); return; }
    if (!ready) return;
    const built = buildSpeakingPrompt({ ...source, seed: stepId });
    writeDraft(promptKey, { prompt: built });
    setPrompt(built);
  }, [restored, prompt, ready, source, stepId, promptKey]);

  const listening = sr.status === 'listening' || sr.status === 'starting' || sr.status === 'reconnecting';
  // The session timer's pause button also pauses the microphone.
  const pauseMic = sr.pause;
  useEffect(() => { if (stepPaused && listening) pauseMic(); }, [stepPaused, listening, pauseMic]);

  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  flushRef.current = async () => {
    const text = mode === 'typed' ? typed : await sr.stopAndWait();
    finalFlag.current = true;
    try { await autosave.saveNow(text); doneRef.current = true; } finally { finalFlag.current = false; }
    clearDraft(draftKey);
    if (text.trim()) toast.success(`Speaking saved · ${countWords(text)} words`);
  };
  useEffect(() => { registerFlush(() => flushRef.current()); return () => registerFlush(null); }, [registerFlush]);

  const switchToTyped = () => { sr.pause(); setTyped(sr.finalText || typed); setMode('typed'); };
  const switchToSpeech = () => { sr.setText(typed); setMode('speech'); };
  const clearTranscript = () => {
    if (!window.confirm('Clear everything you have said so far in this activity?')) return;
    if (mode === 'typed') setTyped(''); else sr.setText('');
  };

  const targets = prompt ? [...prompt.useWords, ...prompt.usePhrases] : [];
  const used = usedTargets(`${transcript} ${sr.interim}`, targets);
  const words = countWords(transcript);
  const statusText = !restored ? 'Loading…'
    : stepPaused ? 'Activity timer paused — resume it to keep speaking.'
    : sr.supported === null ? 'Checking your browser…'
    : STATUS_TEXT[sr.status];
  const saveText = autosave.state === 'saving' ? 'Saving…'
    : autosave.state === 'error' ? 'Couldn’t save yet — a copy is kept on this device and Done will try again.'
    : autosave.savedAt ? `Saved at ${autosave.savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : 'Saves automatically while you speak.';

  return <section aria-labelledby="speaking-title" className="pb-4">
    <p className="eyebrow">Speaking · {formatClock(elapsedSeconds)} / {formatClock(plannedSeconds)}</p>
    <h1 id="speaking-title" className="mt-2 text-3xl font-semibold">Speak freely.</h1>
    <p className="mt-2 text-muted-foreground">Tap the microphone and talk about anything for a few minutes. There is no script and no right answer — mistakes are welcome, so keep going.</p>

    {prompt && <div className="mt-5 rounded-xl border bg-surface p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">An idea, if you want one</p>
      <p className="mt-2 font-display text-xl font-medium">{prompt.text}</p>
      {targets.length > 0 && <div className="mt-3">
        <p className="text-sm text-muted-foreground">Try to use today’s words and phrases naturally:</p>
        <ul className="mt-2 flex flex-wrap gap-2">{targets.map(t => <li key={t} className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-sm ${used.has(t) ? 'border-primary bg-primary-soft text-brand-text' : 'bg-background'}`}>
          {used.has(t) && <Check className="size-3.5" aria-hidden="true" />}{t}{used.has(t) && <span className="sr-only"> (used)</span>}
        </li>)}</ul>
      </div>}
      {prompt.basedOn.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Based on: {prompt.basedOn.join(' · ')}</p>}
    </div>}

    {mode === 'speech' && <>
      <div className="flex flex-col items-center py-6 sm:py-8">
        <Button variant="unstyled" size="content" onClick={() => (listening ? sr.pause() : sr.start())}
          disabled={!restored || stepPaused || sr.supported !== true}
          aria-label={listening ? 'Pause speaking' : sr.status === 'paused' ? 'Continue speaking' : 'Start speaking'}
          className={`relative grid size-28 place-items-center rounded-full bg-primary text-primary-foreground shadow-glow transition hover:bg-primary-glow disabled:opacity-60 sm:size-24 ${listening ? 'scale-105' : ''}`}>
          {listening && <span className="absolute inset-0 animate-ping rounded-full bg-primary/30" aria-hidden="true" />}
          {listening ? <Pause className="relative size-10" aria-hidden="true" /> : <Mic className="relative size-10" aria-hidden="true" />}
        </Button>
        <p role="status" aria-live="polite" className="mt-4 text-center text-sm font-semibold">{statusText}</p>
        <p className="mt-1 text-center text-xs text-muted-foreground">{PERMISSION_TEXT[sr.permission]}</p>
      </div>

      {sr.issue && <div role="alert" className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
        <p>{sr.issue.message}</p>
        <Button variant="unstyled" size="content" onClick={switchToTyped} className="btn btn-secondary mt-3 min-h-11 px-4 text-sm"><Keyboard className="size-4" aria-hidden="true" /> Type instead</Button>
      </div>}

      <div className="rounded-xl border p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="eyebrow">Live transcript</p>
          <span className="font-mono text-xs text-muted-foreground">{words} {words === 1 ? 'word' : 'words'} recognized</span>
        </div>
        <div role="log" aria-live="polite" aria-label="Live transcript" tabIndex={0} className="mt-2 max-h-[40dvh] min-h-24 overflow-y-auto text-lg leading-relaxed sm:text-xl">
          {transcript || sr.interim
            ? <><span>{transcript}</span>{sr.interim && <span className="text-muted-foreground"> {sr.interim}</span>}</>
            : <span className="text-muted-foreground">{listening ? 'Listening… your words will appear here as you speak.' : 'Your words will appear here as you speak. If nothing is recognized, you can still press Done — nothing will be saved.'}</span>}
        </div>
        {transcript && <Button variant="unstyled" size="content" onClick={clearTranscript} className="btn btn-ghost mt-3 min-h-11 px-3 text-sm"><Trash2 className="size-4" aria-hidden="true" /> Clear transcript</Button>}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Only the text recognized from your speech is saved — your voice is not recorded. Chrome and Edge process speech through an online service.</p>
    </>}

    {mode === 'typed' && <div className="mt-6">
      {sr.supported === false && <p role="status" className="rounded-xl border bg-surface p-4 text-sm">Speech recognition isn’t available in this browser, so the microphone is off. Use Chrome or Edge on a computer or Android phone for live transcription. You can still type what you said below — it will be saved as typed text, not as recognized speech.</p>}
      <label htmlFor="typed-speaking" className="mt-4 block text-sm font-semibold">Type what you said</label>
      <textarea id="typed-speaking" value={typed} maxLength={20000} rows={8} autoCapitalize="sentences" spellCheck
        onChange={e => { typedUsed.current = true; if (!startedRef.current) startedRef.current = new Date().toISOString(); setTyped(e.target.value); }}
        placeholder="Write what you would say out loud…"
        className="writing-editor mt-2 min-h-[30dvh] w-full rounded-lg border bg-background p-4 text-lg leading-relaxed outline-none transition placeholder:text-muted-foreground focus:border-primary" />
      <p className="mt-2 text-xs text-muted-foreground">{words} {words === 1 ? 'word' : 'words'} · saved as typed text</p>
      {sr.supported === true && <Button variant="unstyled" size="content" onClick={switchToSpeech} className="btn btn-secondary mt-3 min-h-11 px-4 text-sm"><Mic className="size-4" aria-hidden="true" /> Use the microphone instead</Button>}
    </div>}

    <p role="status" className="mt-3 text-xs text-muted-foreground">{saveText}</p>
    <p className="mt-1 text-sm text-muted-foreground">When you’re finished, press Done below to save and continue.</p>
  </section>;
}
