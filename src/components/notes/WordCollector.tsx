import { useState } from 'react';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { RecordActions } from '@/components/data/RecordActions';
import { wordsOptions } from '@/services/queries';
import { collectWordNote, editWord, ensureExample, isValidWordInput, removeWord, ACTIVITY_LABEL, type ActivityKey } from '@/services/wordNotes';

type Props = { userId: string; stepId: string; sessionId: string; activity: ActivityKey; label: string };

/** Word notes for one activity: type a word/expression (optionally with the sentence it came from). */
export function WordCollector({ userId, stepId, sessionId, activity, label }: Props) {
  const qc = useQueryClient();
  const { data: words } = useSuspenseQuery(wordsOptions(userId));
  const [word, setWord] = useState('');
  const [sentence, setSentence] = useState('');
  const mine = words.filter(w => w.source_activity === activity && w.source_session_id === sessionId);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['words', userId] }), qc.invalidateQueries({ queryKey: ['notes', userId] })]);
  const add = useMutation({
    mutationFn: async () => {
      const result = await collectWordNote({ word, context: sentence, activity, stepId });
      const example = result.duplicate ? 'has_example' : await ensureExample(result);
      return { result, example };
    },
    onSuccess: async ({ result, example }) => {
      setWord(''); setSentence(''); await refresh();
      if (result.known) toast.message('Already marked as known — it won’t return to your queue.');
      else if (result.duplicate) toast.message('Already in your words.');
      else toast.success(example === 'needs_example' ? 'Added to today’s words. It needs an example.' : 'Added to today’s words');
    },
    onError: () => toast.error('Your word wasn’t saved. Please try again.'),
  });
  return <div className="rounded-lg border border-l-4 border-l-brand-text bg-background p-4">
    <label htmlFor={`word-note-${stepId}`} className="block text-sm font-semibold">Word notes · unknown words and expressions</label>
    <p className="mt-1 text-xs text-muted-foreground">Saved to your vocabulary and added to today’s Words queue.</p>
    <form className="mt-3 space-y-2" onSubmit={e => { e.preventDefault(); if (isValidWordInput(word)) add.mutate(); }}>
      <input id={`word-note-${stepId}`} className="field w-full" maxLength={200} value={word} onChange={e => setWord(e.target.value)} placeholder="Word or expression" />
      <input aria-label="Sentence where you met it (optional)" className="field w-full" maxLength={500} value={sentence} onChange={e => setSentence(e.target.value)} placeholder="Sentence where you met it (optional)" />
      <Button disabled={add.isPending || !isValidWordInput(word)}><Plus className="size-4" aria-hidden="true" />Add word</Button>
    </form>
    <h3 className="mt-4 text-sm font-semibold">Collected in {label} · {mine.length}</h3>
    {!mine.length && <p className="mt-1 text-sm text-muted-foreground">No words collected in this activity yet.</p>}
    <ul className="mt-2 divide-y">{mine.map(w => <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0"><p className="break-words font-medium">{w.word}</p><p className="text-xs text-muted-foreground">{ACTIVITY_LABEL[w.source_activity ?? 'manual']}{w.example_status === 'needs_example' ? ' · needs an example' : ''}</p></div>
      <RecordActions text={w.word} onSave={text => editWord(w.id, { word: text })} onDelete={() => removeWord(w.id)} deleteNote="This removes the word from your vocabulary. The shared dictionary is not changed." />
    </li>)}</ul>
  </div>;
}
