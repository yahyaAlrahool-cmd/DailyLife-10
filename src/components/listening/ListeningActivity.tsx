import { Suspense, useEffect, useRef, useState } from 'react';
import { useQueryClient, useSuspenseQuery, queryOptions } from '@tanstack/react-query';
import { Check, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { MediaPlayer } from './MediaPlayer';
import { listeningOptions, ensureClipProgress, saveClipProgress, collectListeningWord, removeListeningWord } from '@/services/listening';
import { normalizeListeningWord, type ListeningClip } from '@/lib/listening-content';
import { translateToArabic, type TranslationResult } from '@/services/translation';

type Props = { userId: string; sessionId: string; stepId: string; date: string; registerFlush: (flush: (() => Promise<void>) | null) => void };

export function ListeningActivity(props: Props) {
  const { data } = useSuspenseQuery(listeningOptions(props.userId, props.date));
  const [clipId, setClipId] = useState(() => data.clips.find(c => !data.progress.some(p => p.session_step_id === props.stepId && p.clip_reference === c.id && p.completed))?.id ?? data.clips[0]?.id);
  const [switching, setSwitching] = useState(false);
  const flush = useRef<(() => Promise<void>) | null>(null);
  const clip = data.clips.find(c => c.id === clipId);
  if (!clip) return null;
  const switchClip = async (id: string) => {
    if (switching || id === clipId) return;
    setSwitching(true);
    try { await flush.current?.(); setClipId(id); }
    catch { toast.error('Your listening changes weren’t saved. Please retry before changing clips.'); }
    finally { setSwitching(false); }
  };
  return <section>
    <p className="eyebrow">Listening · {clip.difficulty_level} · {clip.topic}</p>
    <h1 className="mt-2 text-3xl font-semibold">{clip.title}</h1>
    <p className="mt-2 text-sm text-muted-foreground">{clip.description}</p>
    <ol aria-label="Daily listening clips" className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-5">
      {data.clips.map((c, index) => {
        const completed = data.progress.some(p => p.session_step_id === props.stepId && p.clip_reference === c.id && p.completed);
        return <li key={c.id} className="min-w-0"><Button variant="unstyled" size="content" disabled={switching} aria-current={c.id === clipId ? 'true' : undefined} aria-label={`Clip ${index + 1}: ${c.title}${completed ? ', completed' : ''}`} className={`min-h-16 w-full rounded-lg border p-3 text-left ${c.id === clipId ? 'border-primary bg-primary-soft' : 'bg-surface'}`} onClick={() => void switchClip(c.id)}>
          <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>0{index + 1} · {Math.floor(c.duration_seconds / 60)}:{String(c.duration_seconds % 60).padStart(2, '0')}</span>{completed && <Check aria-label="Completed" className="size-4 text-brand-text" />}</span>
          <span className="mt-1 block break-words text-sm font-semibold">{c.title}</span>
        </Button></li>;
      })}
    </ol>
    <ol className="mt-5 grid gap-2 border-y py-4 text-sm text-muted-foreground sm:grid-cols-2">
      <li>1. Listen without stopping.</li><li>2. Collect 2–3 unknown words or expressions.</li><li>3. Use Quick Translate to understand them.</li><li>4. Listen again to confirm understanding.</li>
    </ol>
    <Suspense fallback={<p role="status" className="py-8">Loading clip…</p>}>
      <ClipWorkspace key={`${props.stepId}:${clip.id}`} {...props} dayId={data.day.id} clip={clip} registerFlush={fn => { flush.current = fn; props.registerFlush(fn); }} />
    </Suspense>
    <p className="mt-4 text-xs text-muted-foreground">{clip.source}{clip.is_sample ? ' · Sample content' : ''}</p>
  </section>;
}

function ClipWorkspace({ userId, sessionId, stepId, date, dayId, clip, registerFlush }: Props & { dayId: string; clip: ListeningClip }) {
  const qc = useQueryClient();
  const options = queryOptions({ queryKey: ['listening-clip', userId, stepId, clip.id], queryFn: () => ensureClipProgress(userId, dayId, sessionId, stepId, clip.id), staleTime: Infinity });
  const { data: progress } = useSuspenseQuery(options);
  const { data: day } = useSuspenseQuery(listeningOptions(userId, date));
  const [notes, setNotes] = useState(progress.notes);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [showTranscript, setShowTranscript] = useState(false);
  const [selection, setSelection] = useState<{ word: string; context: string } | null>(null);
  const [manual, setManual] = useState('');
  const [translation, setTranslation] = useState<TranslationResult | null>(null);
  const [translating, setTranslating] = useState(false);
  const [wordBusy, setWordBusy] = useState(false);
  const transcript = useRef<HTMLDivElement>(null);
  const latest = useRef({ notes: progress.notes, position_seconds: progress.position_seconds, completed: progress.completed });
  const revision = useRef(0);
  const savedRevision = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const capturePosition = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  const selectionVersion = useRef(0);
  const flush = async () => {
    capturePosition.current?.();
    clearTimeout(timer.current);
    const write = async () => {
      if (savedRevision.current === revision.current) return;
      const version = revision.current;
      const patch = { ...latest.current };
      if (mounted.current) setSaveState('saving');
      try {
        const saved = await saveClipProgress(progress.id, patch);
        savedRevision.current = version;
        qc.setQueryData(options.queryKey, saved);
        qc.setQueryData(listeningOptions(userId, date).queryKey, (old: typeof day | undefined) => old ? { ...old, progress: [...old.progress.filter(p => p.id !== saved.id), saved] } : old);
        if (mounted.current) setSaveState('saved');
      } catch (error) { if (mounted.current) setSaveState('error'); throw error; }
    };
    const pending = chain.current.catch(() => {}).then(write);
    chain.current = pending;
    await pending;
  };
  const flushRef = useRef(flush); flushRef.current = flush;
  const schedule = () => { clearTimeout(timer.current); timer.current = setTimeout(() => { void flushRef.current().catch(() => {}); }, 700); };
  useEffect(() => {
    mounted.current = true;
    registerFlush(() => flushRef.current());
    const visibility = () => { if (document.hidden) void flushRef.current().catch(() => {}); };
    document.addEventListener('visibilitychange', visibility);
    return () => { mounted.current = false; clearTimeout(timer.current); document.removeEventListener('visibilitychange', visibility); registerFlush(null); void flushRef.current().catch(() => toast.error('Listening changes couldn’t be saved.')); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Register flushRef once on mount; flushRef always invokes the latest clip flush handler.
  }, []);
  const select = (word: string, context: string) => { selectionVersion.current++; setSelection({ word: normalizeListeningWord(word), context }); setTranslation(null); setTranslating(false); };
  const add = async (word: string, context: string) => {
    if (wordBusy || !normalizeListeningWord(word)) return;
    setWordBusy(true);
    try {
      const exists = day.words.some(w => w.normalized_word === normalizeListeningWord(word));
      await collectListeningWord(progress.id, word, context);
      await Promise.all([qc.invalidateQueries({ queryKey: listeningOptions(userId, date).queryKey }), qc.invalidateQueries({ queryKey: ['words', userId] }), qc.invalidateQueries({ queryKey: ['notes', userId] })]);
      setManual(''); toast.success(exists ? 'Already in today’s words' : 'Added to today’s words');
    } catch { toast.error('Your word wasn’t saved. Please try again.'); }
    finally { setWordBusy(false); }
  };
  const sentences = clip.transcript.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [clip.transcript];
  return <>
    <MediaPlayer clip={clip} position={progress.position_seconds} onPersistence={fn => { capturePosition.current = fn; }} onProgress={seconds => { if (latest.current.position_seconds !== seconds) { latest.current.position_seconds = seconds; revision.current++; schedule(); } }} onEnded={() => { latest.current.completed = true; revision.current++; void flushRef.current().catch(() => {}); }} />
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <Button variant="outline" aria-expanded={showTranscript} aria-controls="listening-transcript" onClick={() => setShowTranscript(v => !v)}>{showTranscript ? 'Hide transcript' : 'Show transcript'}</Button>
      <span role="status" className="text-sm text-muted-foreground">{latest.current.completed ? 'Clip completed' : 'Listening practice'}</span>
    </div>
    {showTranscript && <div id="listening-transcript" ref={transcript} className="mt-4 space-y-3 border-y py-5 text-lg leading-loose" onPointerUp={() => {
      const range = window.getSelection(); const text = range?.toString().trim();
      if (text && text.length <= 200 && range?.anchorNode && range.focusNode && transcript.current?.contains(range.anchorNode) && transcript.current.contains(range.focusNode)) {
        const context = range.anchorNode.parentElement?.closest('p')?.textContent ?? clip.transcript;
        select(text, context);
      }
    }}>
      {sentences.map((sentence, index) => <p key={index}>{sentence.split(/(\s+)/).map((token, i) => normalizeListeningWord(token) ? <Button key={i} variant="unstyled" size="content" className="inline min-h-11 select-text rounded px-0.5 text-left hover:bg-primary-soft" aria-label={`Select ${normalizeListeningWord(token)}`} onClick={() => { const text = window.getSelection()?.toString().trim(); select(text && text.length <= 200 ? text : token, sentence.trim()); }}>{token}</Button> : <span key={i}>{token}</span>)}</p>)}
    </div>}
    {selection && <div className="mt-4 border-l-2 border-primary pl-4">
      <p className="break-words text-lg font-semibold">{selection.word}</p><p className="mt-1 text-sm text-muted-foreground">{selection.context}</p>
      <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" disabled={translating} onClick={async () => {
        const version = selectionVersion.current; setTranslating(true);
        try { const result = await translateToArabic(selection.word, selection.context); if (version === selectionVersion.current) setTranslation(result); }
        catch { if (version === selectionVersion.current) setTranslation({ status: 'unavailable', message: 'Translation could not be loaded. Please try again.' }); }
        finally { if (version === selectionVersion.current) setTranslating(false); }
      }}>{translating ? 'Translating…' : 'Quick Translate'}</Button><Button disabled={wordBusy} onClick={() => void add(selection.word, selection.context)}><Plus className="size-4" />Add word</Button></div>
      {translation && (translation.status === 'translated' ? <p lang="ar" dir="rtl" className="mt-3 text-lg">{translation.arabic}</p> : <p role="status" className="mt-3 text-sm text-muted-foreground">{translation.message}</p>)}
    </div>}
    <h2 className="mt-6 text-lg font-semibold">Today’s unknown words · {day.words.length}</h2>
    <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); void add(manual, clip.transcript); }}><input aria-label="Unknown word or expression" className="field min-w-0 flex-1" maxLength={200} placeholder="Word or expression" value={manual} onChange={e => setManual(e.target.value)} /><Button aria-label="Add manual word" disabled={wordBusy || !normalizeListeningWord(manual)}><Plus className="size-4" /></Button></form>
    <ul className="mt-3 flex flex-wrap gap-2">{day.words.map(w => <li key={w.id} className="flex max-w-full items-center gap-1 rounded border bg-surface pl-3"><span className="min-w-0 break-words text-sm">{w.word}</span><Button variant="ghost" size="icon" aria-label={`Remove ${w.word}`} title={`Remove ${w.word}`} disabled={wordBusy} onClick={async () => {
      setWordBusy(true); try { await removeListeningWord(w.id); await Promise.all([qc.invalidateQueries({ queryKey: listeningOptions(userId, date).queryKey }), qc.invalidateQueries({ queryKey: ['words', userId] }), qc.invalidateQueries({ queryKey: ['notes', userId] })]); } catch { toast.error('Your word couldn’t be removed.'); } finally { setWordBusy(false); }
    }}><X className="size-4" /></Button></li>)}</ul>
    <label htmlFor="listening-notes" className="mt-6 block text-sm font-semibold">Listening notes · {clip.title}</label>
    <textarea id="listening-notes" className="field mt-2 min-h-28 w-full py-3" maxLength={20000} value={notes} onChange={e => { setNotes(e.target.value); latest.current.notes = e.target.value; revision.current++; setSaveState('saving'); schedule(); }} />
    <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><span role="status">{saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Notes couldn’t be saved.' : notes.trim() ? `Saved · updated ${new Date(progress.updated_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Saved'}</span>{saveState === 'error' && <Button variant="outline" onClick={() => void flushRef.current().catch(() => {})}>Retry save</Button>}</div>
  </>;
}