import { useEffect, useRef, useState } from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { BookmarkPlus, Check, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { readingOptions, saveReadingState, collectReadingItem } from '@/services/reading';
import { normalizeReadingWord, readingSentences, selectedReadingText } from '@/lib/reading-content';
import { translateToArabic, type TranslationResult } from '@/services/translation';

export type ReadingActivityProps = { userId: string; stepId: string; paused: boolean; registerFlush: (fn: (() => Promise<void>) | null) => void };
type SelectionInfo = { text: string; context: string; phrase: boolean };

export function ReadingActivity({ userId, stepId, paused, registerFlush }: ReadingActivityProps) {
  const options = readingOptions(userId, stepId);
  const { data } = useSuspenseQuery(options);
  const qc = useQueryClient();
  const { passage, collections } = data;
  const [size, setSize] = useState(1);
  const [selected, setSelected] = useState<SelectionInfo | null>(null);
  const [phraseInput, setPhraseInput] = useState('');
  const [translation, setTranslation] = useState<TranslationResult | null>(null);
  const [translating, setTranslating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState(data.progress.notes);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [timeMs, setTimeMs] = useState(data.progress.reading_ms);
  const [position, setPosition] = useState(0);
  const article = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const selectedVersion = useRef(0);
  const mounted = useRef(true);
  const pausedRef = useRef(paused); pausedRef.current = paused;
  const clock = useRef({ last: 0, elapsed: 0, saved: 0, running: false });
  const noteRef = useRef(notes); noteRef.current = notes;
  const savedNote = useRef(data.progress.notes);
  const baseMs = useRef(data.progress.reading_ms);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef<{ id: string; delta: number; notes: string; review: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const collectClock = () => {
    const now = performance.now();
    if (clock.current.running) clock.current.elapsed += Math.max(0, now - clock.current.last);
    clock.current.last = now;
    clock.current.running = !document.hidden && !pausedRef.current;
    if (mounted.current) setTimeMs(baseMs.current + Math.floor(clock.current.elapsed));
  };
  const flush = (review = false) => {
    clearTimeout(timer.current);
    const write = async () => {
      collectClock();
      const perform = async () => {
        const request = pending.current;
        if (!request) return;
        if (mounted.current) setStatus('saving');
        try {
          const saved = await saveReadingState(data.progress.id, request.id, request.delta, request.notes, request.review);
          clock.current.saved += request.delta; savedNote.current = request.notes; pending.current = null;
          qc.setQueryData(options.queryKey, (old: typeof data | undefined) => old ? { ...old, progress: saved } : old);
          if (mounted.current) setStatus('saved');
        } catch (error) { if (mounted.current) setStatus('error'); throw error; }
      };
      // Retry exactly the same event before issuing another: ambiguous responses cannot double-count time or reviews.
      await perform();
      const delta = Math.floor(clock.current.elapsed) - clock.current.saved;
      if (delta > 0 || noteRef.current !== savedNote.current || review) {
        pending.current = { id: crypto.randomUUID(), delta, notes: noteRef.current, review };
        await perform();
      }
    };
    const result = chain.current.catch(() => {}).then(write);
    chain.current = result;
    return result;
  };
  const flushRef = useRef(flush); flushRef.current = flush;
  useEffect(() => {
    mounted.current = true;
    clock.current.last = performance.now(); clock.current.running = !document.hidden && !pausedRef.current;
    registerFlush(() => flushRef.current());
    const visibility = () => { collectClock(); if (document.hidden) void flushRef.current().catch(() => {}); };
    const scroll = () => {
      const rect = article.current?.getBoundingClientRect(); if (!rect) return;
      const fraction = (window.innerHeight - rect.top) / Math.max(1, rect.height);
      setPosition(Math.round(Math.max(0, Math.min(1, fraction)) * 100));
    };
    const interval = setInterval(() => { collectClock(); }, 1000);
    const autosave = setInterval(() => { void flushRef.current().catch(() => {}); }, 10000);
    document.addEventListener('visibilitychange', visibility); window.addEventListener('scroll', scroll, { passive: true }); scroll();
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- clock is a mutable monotonic timer ref updated in place, not a DOM element ref.
      collectClock(); clock.current.running = false; mounted.current = false;
      clearInterval(interval); clearInterval(autosave); clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', visibility); window.removeEventListener('scroll', scroll);
      registerFlush(null); void flushRef.current().catch(() => toast.error('Reading changes couldn’t be saved.'));
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Register flushRef and browser listeners once on mount without resetting timers on render.
  }, []);
  useEffect(() => { collectClock(); }, [paused]);
  const choose = (value: SelectionInfo) => { selectedVersion.current++; setSelected(value); setPhraseInput(value.phrase ? value.text : value.context); setTranslation(null); setTranslating(false); };
  const saveItem = async (kind: 'word' | 'phrase', text: string, context: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const target = selected && !selected.phrase ? collections.find(c => c.kind === 'word' && normalizeReadingWord(c.exact_text) === normalizeReadingWord(selected.text))?.target_word_id : null;
      await collectReadingItem(data.progress.id, kind, text, context, target ?? undefined);
      await Promise.all([qc.invalidateQueries({ queryKey: options.queryKey }), qc.invalidateQueries({ queryKey: ['words', userId] }), qc.invalidateQueries({ queryKey: ['notes', userId] }), qc.invalidateQueries({ queryKey: ['phrases', userId] }), qc.invalidateQueries({ queryKey: ['reviews', userId] })]);
      toast.success(kind === 'word' ? 'Added to Word Notes' : 'Saved to Phrases');
    } catch { toast.error('Your selection wasn’t saved. Please try again.'); }
    finally { setBusy(false); }
  };
  const readAgain = async () => {
    if (busy) return; setBusy(true);
    try { await flushRef.current(true); selectedVersion.current++; setSelected(null); setTranslation(null); setPhraseInput(''); window.getSelection()?.removeAllRanges(); top.current?.scrollIntoView({ behavior: 'instant', block: 'start' }); }
    catch { toast.error('The review attempt wasn’t saved. Please retry.'); }
    finally { setBusy(false); }
  };
  const words = collections.filter(c => c.kind === 'word');
  const phrases = collections.filter(c => c.kind === 'phrase');
  const paragraphs = passage.passage.split(/\n\s*\n/);
  const validPhrase = Boolean(phraseInput.trim() && passage.passage.includes(phraseInput));
  return <section>
    <div ref={top} className="scroll-mt-36" />
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0"><p className="eyebrow">Reading · {passage.difficulty_level} · {passage.topic}</p><h1 className="mt-2 text-3xl font-semibold">{passage.title}</h1><p className="mt-2 text-muted-foreground">{passage.description}</p></div>
      <Button variant="secondary" disabled={busy} onClick={() => void readAgain()}><RotateCcw className="size-4" />Read Again</Button>
    </div>
    <ol className="mt-4 grid gap-2 border-y py-3 text-sm text-muted-foreground sm:grid-cols-2"><li>1. Read the complete passage.</li><li>2. Explore unfamiliar words.</li><li>3. Read once more.</li><li>4. Record your review with Read Again.</li></ol>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">About {Math.ceil(passage.estimated_reading_seconds / 60)} min · {Math.floor(timeMs / 60000)}:{String(Math.floor(timeMs / 1000) % 60).padStart(2, '0')} reading time</p>
      <div className="flex items-center gap-1" role="group" aria-label="Reading text size"><Button variant="ghost" size="icon" aria-label="Smaller reading text" title="Smaller reading text" disabled={size === 0} onClick={() => setSize(v => Math.max(0, v - 1))}><Minus /></Button><span className="min-w-12 text-center">Aa</span><Button variant="ghost" size="icon" aria-label="Larger reading text" title="Larger reading text" disabled={size === 2} onClick={() => setSize(v => Math.min(2, v + 1))}><Plus /></Button></div>
    </div>
    <label className="mt-2 block text-xs text-muted-foreground">Passage position · {position}%<progress aria-label="Reading position" max={100} value={position} className="mt-2 block h-1.5 w-full accent-primary" /></label>
    {passage.image_url && <img src={passage.image_url} alt={passage.title} className="mt-5 max-h-64 w-full rounded-lg object-cover" />}
    <article ref={article} aria-label="Reading passage" className={`mx-auto mt-6 max-w-prose space-y-6 border-b pb-6 font-sans leading-[1.9] ${['text-base', 'text-lg', 'text-xl'][size]}`} onPointerUp={() => {
      const text = selectedReadingText(window.getSelection(), article.current);
      if (text && /\s/.test(text.trim())) choose({ text, context: text, phrase: true });
    }}>
      {paragraphs.map((paragraph, p) => <p key={p}>{readingSentences(paragraph).map((sentence, s) => <span key={s}>{sentence.split(/([A-Za-z]+(?:['’][A-Za-z]+)*)/g).map((token, i) => /^[A-Za-z]/.test(token) ? <Button key={i} variant="unstyled" size="content" aria-label={`Select word ${token}`} className={`inline select-text rounded px-0.5 py-1 text-left leading-inherit hover:bg-primary-soft ${selected?.text === token ? 'bg-primary-soft' : ''}`} onClick={() => {
        // A drag selection is handled explicitly, never interpreted as a word tap.
        if (selectedReadingText(window.getSelection(), article.current)) return;
        choose({ text: token, context: sentence.trim(), phrase: false });
      }}>{token}</Button> : <span key={i}>{token}</span>)}</span>)}</p>)}
    </article>
    {selected && <div className="mt-5 border-l-2 border-primary pl-4">
      <div className="flex items-start justify-between gap-2"><h2 className="min-w-0 break-words text-xl font-semibold">{selected.text}</h2><Button variant="ghost" size="icon" aria-label="Dismiss selection" title="Dismiss selection" onClick={() => { selectedVersion.current++; setSelected(null); setTranslation(null); window.getSelection()?.removeAllRanges(); }}><X /></Button></div>
      {!selected.phrase && <><p className="mt-2 text-sm text-muted-foreground">{selected.context}</p><p className="mt-2 text-sm">{passage.vocabulary_references[normalizeReadingWord(selected.text)] ?? 'No contextual definition is available for this word yet.'}</p></>}
      <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" disabled={translating} onClick={async () => {
        const version = selectedVersion.current; setTranslating(true);
        try { const result = await translateToArabic(selected.text, selected.context); if (version === selectedVersion.current) setTranslation(result); }
        catch { if (version === selectedVersion.current) setTranslation({ status: 'unavailable', message: 'Translation could not be loaded. Please try again.' }); }
        finally { if (version === selectedVersion.current) setTranslating(false); }
      }}>{translating ? 'Translating…' : 'Quick Translate'}</Button>{!selected.phrase && <Button disabled={busy} onClick={() => void saveItem('word', selected.text, selected.context)}><Plus className="size-4" />Add to Word Notes</Button>}</div>
      {translation && (translation.status === 'translated' ? <p lang="ar" dir="rtl" className="mt-3 text-lg">{translation.arabic}</p> : <p role="status" className="mt-3 text-sm text-muted-foreground">{translation.message}</p>)}
      <label htmlFor="reading-phrase" className="mt-4 block text-sm font-semibold">Phrase or sentence</label>
      <textarea id="reading-phrase" className="field mt-2 min-h-20 w-full py-3" maxLength={20000} value={phraseInput} onChange={e => setPhraseInput(e.target.value)} />
      <Button className="mt-2" variant="outline" disabled={busy || !validPhrase} onClick={() => void saveItem('phrase', phraseInput, selected.context)}><BookmarkPlus className="size-4" />Add to Phrases</Button>
    </div>}
    <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground"><span>{data.progress.read_again_attempts} review {data.progress.read_again_attempts === 1 ? 'attempt' : 'attempts'}</span><span>{words.length} words collected</span><span>{phrases.length} phrases saved</span>{data.progress.completed && <span className="flex items-center gap-1"><Check className="size-4" />Activity completed</span>}</div>
    {(words.length > 0 || phrases.length > 0) && <div className="mt-3 space-y-3 border-y py-4"><p className="flex flex-wrap gap-2">{words.map(w => <span key={w.id} className="rounded border bg-surface px-2 py-1 text-sm">{w.exact_text}</span>)}</p>{phrases.map(p => <p key={p.id} className="text-sm">“{p.exact_text}”</p>)}</div>}
    <label htmlFor="reading-notes" className="mt-6 block text-sm font-semibold">Reading notes</label>
    <textarea id="reading-notes" className="field mt-2 min-h-28 w-full py-3" maxLength={20000} value={notes} onChange={e => {
      noteRef.current = e.target.value; setNotes(e.target.value); setStatus('saving'); clearTimeout(timer.current); timer.current = setTimeout(() => { void flushRef.current().catch(() => {}); }, 700);
    }} />
    <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><span role="status">{status === 'saving' ? 'Saving…' : status === 'error' ? 'Reading changes couldn’t be saved.' : notes.trim() ? `Saved · updated ${new Date(data.progress.updated_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Saved'}</span>{status === 'error' && <Button variant="outline" onClick={() => void flushRef.current().catch(() => {})}>Retry save</Button>}</div>
    <p className="mt-5 text-xs text-muted-foreground">{passage.source}{passage.is_sample ? ' · Sample passage' : ''}</p>
  </section>;
}