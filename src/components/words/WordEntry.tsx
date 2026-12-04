import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Play, RotateCcw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { speak } from '@/lib/app';
import { RecordActions } from '@/components/data/RecordActions';
import { updateMyWord } from '@/services/words';
import { ACTIVITY_LABEL, EXAMPLE_LABEL, containsTarget, editWord, generateExamplePhrase, highlightSegments, removeWord, type UserWord } from '@/services/wordNotes';

export function Highlighted({ text, word }: { text: string; word: string }) {
  return <>{highlightSegments(text, word).map(([part, hit], i) => hit ? <mark key={i} className="bg-transparent font-bold text-brand-text">{part}</mark> : <span key={i}>{part}</span>)}</>;
}

type Props = { w: UserWord; reason?: 'today' | 'review'; related?: string[] };

/** One vocabulary entry: status, source context, example phrase and management actions. */
export function WordEntry({ w, reason, related = [] }: Props) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['words'] }), qc.invalidateQueries({ queryKey: ['notes'] })]);
  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => { setDraft(''); await refresh(); },
    onError: (e: Error) => toast.error(e.message.includes('must contain') ? `The example must contain “${w.word}”.` : 'Your change wasn’t saved. Please try again.'),
  });
  const setStatus = (status: string) => run.mutate(() => updateMyWord(w.id, { learning_status: status }));
  const others = related.filter(p => p !== w.example_phrase);
  return <article className="py-5" aria-label={`Word ${w.word}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="break-words text-xl font-semibold">{w.word}</h3>
          <span className="rounded border px-2 py-0.5 text-xs">{w.learning_status.replace('_', ' ')}</span>
          {reason && <span className="rounded bg-primary-soft px-2 py-0.5 text-xs">{reason === 'today' ? 'Today' : 'Review'}</span>}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{ACTIVITY_LABEL[w.source_activity ?? 'manual']} · {new Date(w.created_at).toLocaleDateString()}</p>
      </div>
      <div className="flex items-center gap-1">
        <Button size="icon" variant="ghost" aria-label={`Play ${w.word}`} title="Play word" onClick={() => speak(w.example_phrase ?? w.word)}><Play /></Button>
        <RecordActions text={w.word} onSave={text => editWord(w.id, { word: text })} onDelete={() => removeWord(w.id)} deleteNote="This removes the word from your vocabulary. The shared dictionary is not changed." />
      </div>
    </div>

    {w.example_phrase
      ? <div className="mt-3 rounded-lg border-l-2 border-primary bg-surface p-3">
          <p className="font-medium">“<Highlighted text={w.example_phrase} word={w.word} />”</p>
          <p className="mt-1 text-xs text-muted-foreground">{EXAMPLE_LABEL[w.example_status] ?? w.example_status}</p>
        </div>
      : <div className="mt-3 rounded-lg border border-dashed p-3">
          <p className="text-sm font-semibold">Needs an example</p>
          <form className="mt-2 flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); if (!containsTarget(draft, w.word)) { toast.error(`The example must contain “${w.word}”.`); return; } run.mutate(() => editWord(w.id, { example: draft })); }}>
            <input aria-label={`Example phrase for ${w.word}`} className="field min-w-0 flex-1" maxLength={500} value={draft} onChange={e => setDraft(e.target.value)} placeholder={`Write a sentence using “${w.word}”`} />
            <Button disabled={run.isPending || !draft.trim()}>Save example</Button>
            <Button type="button" variant="outline" onClick={async () => {
              const result = await generateExamplePhrase(w.word);
              if (result.status === 'generated' && containsTarget(result.phrase, w.word)) run.mutate(() => editWord(w.id, { example: result.phrase, exampleSource: 'generated' }));
              else setHint(result.status === 'unavailable' ? result.message : 'No suitable example was returned.');
            }}><Sparkles className="size-4" aria-hidden="true" />Suggest</Button>
          </form>
          {hint && <p role="status" className="mt-2 text-sm text-muted-foreground">{hint}</p>}
        </div>}

    {w.context_text && w.context_text !== w.example_phrase && <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold">Original context</summary>
      <p className="mt-2 text-muted-foreground"><Highlighted text={w.context_text} word={w.word} /></p>
    </details>}
    {others.length > 0 && <div className="mt-3 text-sm"><p className="font-semibold">Related phrases</p><ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">{others.map(p => <li key={p}><Highlighted text={p} word={w.word} /></li>)}</ul></div>}

    <div className="mt-4 flex flex-wrap gap-2">
      {w.learning_status === 'known'
        ? <Button variant="secondary" disabled={run.isPending} onClick={() => setStatus('learning')}><RotateCcw className="size-4" aria-hidden="true" />Back to learning</Button>
        : <Button disabled={run.isPending} onClick={() => setStatus('known')}><Check className="size-4" aria-hidden="true" />Mark as known</Button>}
      {w.learning_status !== 'needs_practice' && w.learning_status !== 'known' && <Button variant="secondary" disabled={run.isPending} onClick={() => setStatus('needs_practice')}>Needs practice</Button>}
    </div>
  </article>;
}
