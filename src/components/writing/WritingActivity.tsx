import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { useAutosave } from '@/hooks/use-autosave';
import { useTodayPromptSource } from '@/hooks/use-today-prompt-source';
import { buildWritingPrompt, type ActivityPrompt } from '@/lib/activity-prompts';
import { clearDraft, readDraft, writeDraft } from '@/lib/draft-storage';
import { countWords, formatClock, usedTargets } from '@/lib/text-stats';
import { getWritingForStep, saveWritingProgress } from '@/services/productions';

type Props = {
  userId: string; sessionId: string; stepId: string; date: string; readingStepId?: string | undefined;
  elapsedSeconds: number; plannedSeconds: number;
  registerFlush: (flush: (() => Promise<void>) | null) => void;
};
type Draft = { text: string; startedAt: string | null };

export function WritingActivity({ userId, sessionId, stepId, date, readingStepId, elapsedSeconds, plannedSeconds, registerFlush }: Props) {
  const { ready, source } = useTodayPromptSource(userId, date, readingStepId);
  const draftKey = `dh-writing:${userId}:${stepId}`;
  const promptKey = `dh-writing-prompt:${userId}:${stepId}`;
  const [restored, setRestored] = useState(false);
  const [restoredNote, setRestoredNote] = useState(false);
  const [needsSync, setNeedsSync] = useState(false);
  const [text, setText] = useState('');
  const [savedTopic, setSavedTopic] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<ActivityPrompt | null>(null);
  const startedRef = useRef<string | null>(null);
  const finalFlag = useRef(false);
  const doneRef = useRef(false);
  const elapsedRef = useRef(elapsedSeconds);
  const topicRef = useRef<string | null>(null);
  elapsedRef.current = elapsedSeconds;
  topicRef.current = prompt?.text ?? savedTopic;

  // Continue an unfinished draft: the server copy, or a newer copy kept on this device.
  useEffect(() => {
    let alive = true;
    void (async () => {
      let row: Awaited<ReturnType<typeof getWritingForStep>> = null;
      try { row = await getWritingForStep(stepId); } catch { /* offline: the on-device copy still restores */ }
      const local = readDraft<Draft>(draftKey);
      let body = row?.submitted_text ?? '';
      let started = row?.started_at ?? null;
      let newerLocal = false;
      if (local && local.text !== body) { body = local.text; started = local.startedAt ?? started; newerLocal = true; }
      if (!alive) return;
      startedRef.current = started;
      setSavedTopic(row?.topic ?? null);
      setText(body);
      setRestoredNote(!!body.trim());
      setNeedsSync(newerLocal && !!body.trim());
      setRestored(true);
    })();
    return () => { alive = false; };
  }, [stepId, draftKey]);

  // Create today's topic once, then keep it stable for this step.
  useEffect(() => {
    if (!restored || prompt) return;
    const saved = readDraft<{ prompt: ActivityPrompt }>(promptKey);
    if (saved?.prompt) { setPrompt(saved.prompt); return; }
    if (savedTopic) { setPrompt({ text: savedTopic, useWords: [], usePhrases: [], basedOn: [] }); return; }
    if (!ready) return;
    const built = buildWritingPrompt({ ...source, seed: stepId });
    writeDraft(promptKey, { prompt: built });
    setPrompt(built);
  }, [restored, prompt, savedTopic, ready, source, stepId, promptKey]);

  const autosave = useAutosave<string>({
    value: text, enabled: restored, delayMs: 1500,
    save: async body => {
      if (doneRef.current && !finalFlag.current) return;
      if (!body.trim()) return;
      await saveWritingProgress({
        userId, sessionId, stepId, topic: topicRef.current, text: body,
        status: finalFlag.current ? 'submitted' : 'draft', startedAt: startedRef.current, durationSeconds: elapsedRef.current,
      });
    },
    onLocal: body => writeDraft(draftKey, { text: body, startedAt: startedRef.current } satisfies Draft),
  });

  useEffect(() => {
    if (!restored || !needsSync) return;
    setNeedsSync(false);
    void autosave.saveNow().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, needsSync]);

  // Only interrupt leaving the page when the last save failed (the on-device copy is still kept).
  useEffect(() => {
    if (autosave.state !== 'error') return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [autosave.state]);

  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  flushRef.current = async () => {
    finalFlag.current = true;
    try { await autosave.saveNow(); doneRef.current = true; } finally { finalFlag.current = false; }
    clearDraft(draftKey);
    if (text.trim()) toast.success(`Writing submitted · ${countWords(text)} words`);
  };
  useEffect(() => { registerFlush(() => flushRef.current()); return () => registerFlush(null); }, [registerFlush]);

  const words = countWords(text);
  const targets = prompt ? [...prompt.useWords, ...prompt.usePhrases] : [];
  const used = usedTargets(text, targets);
  const remaining = plannedSeconds - elapsedSeconds;
  const saveText = autosave.state === 'saving' ? 'Saving draft…'
    : autosave.state === 'error' ? 'Draft not saved online yet — a copy is kept on this device and Done will try again.'
    : autosave.savedAt ? `Draft saved at ${autosave.savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : 'Your draft saves automatically.';

  return <section aria-labelledby="writing-title" className="pb-4">
    <p className="eyebrow">Writing · Today’s topic</p>
    <h1 id="writing-title" className="mt-2 text-3xl font-semibold">{prompt?.text ?? 'Preparing your topic…'}</h1>
    <p className="mt-2 text-muted-foreground">Write freely — the topic is only a starting point. A few honest sentences are a great start.</p>

    {targets.length > 0 && <div className="mt-4">
      <p className="text-sm text-muted-foreground">Optional — try to use today’s words and phrases:</p>
      <ul className="mt-2 flex flex-wrap gap-2">{targets.map(t => <li key={t} className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-sm ${used.has(t) ? 'border-primary bg-primary-soft text-brand-text' : 'bg-surface'}`}>
        {used.has(t) && <Check className="size-3.5" aria-hidden="true" />}{t}{used.has(t) && <span className="sr-only"> (used)</span>}
      </li>)}</ul>
    </div>}
    {prompt && prompt.basedOn.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Based on: {prompt.basedOn.join(' · ')}</p>}
    {restoredNote && <p role="status" className="mt-4 rounded-lg border bg-surface px-3 py-2 text-sm">We restored your unfinished draft — keep writing where you stopped.</p>}

    <label htmlFor="writing-editor" className="sr-only">Your writing</label>
    <textarea id="writing-editor" value={text} disabled={!restored} maxLength={20000} lang="en"
      autoCapitalize="sentences" autoCorrect="on" spellCheck inputMode="text" enterKeyHint="enter"
      onChange={e => { if (!startedRef.current) startedRef.current = new Date().toISOString(); setText(e.target.value); }}
      placeholder="Start writing here…"
      className="writing-editor mt-5 min-h-[45dvh] w-full scroll-mb-32 resize-y rounded-lg border bg-background p-4 font-sans text-lg leading-relaxed outline-none transition placeholder:text-muted-foreground focus:border-primary sm:min-h-72 sm:p-6" />

    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <span className="font-mono text-sm text-muted-foreground">{words} {words === 1 ? 'word' : 'words'}</span>
      <span className="font-mono text-sm text-muted-foreground">{remaining > 0 ? `${formatClock(remaining)} left` : 'Time’s up — finish your thought, then press Done.'}</span>
    </div>
    <p role="status" className="mt-2 text-xs text-muted-foreground">{saveText}</p>
    <p className="mt-1 text-sm text-muted-foreground">When you’re finished, press the button below to submit your writing and continue. If nothing is written, nothing is submitted.</p>
  </section>;
}
