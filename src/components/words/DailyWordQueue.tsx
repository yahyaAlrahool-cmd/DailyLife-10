import { useSuspenseQuery } from '@tanstack/react-query';
import { wordsOptions } from '@/services/queries';
import { buildWordQueue } from '@/services/wordNotes';
import { WordEntry } from './WordEntry';

/** Today's Words queue: collected words from every activity plus words due for review. */
export function DailyWordQueue({ userId }: { userId: string }) {
  const { data } = useSuspenseQuery(wordsOptions(userId));
  const queue = buildWordQueue(data);
  return <section aria-label="Today’s word queue" className="mb-8">
    <div className="flex items-end justify-between gap-3"><div><p className="eyebrow">Today’s queue</p><h2 className="mt-1 text-2xl font-semibold">Your collected words</h2></div><span className="text-sm text-muted-foreground">{queue.length} {queue.length === 1 ? 'word' : 'words'}</span></div>
    {!queue.length && <p className="mt-4 border-t py-6 text-muted-foreground">No collected words yet. Add unknown words in Listening, Reading or below, and they will appear here.</p>}
    <div className="mt-2 divide-y border-t">{queue.map(item => <WordEntry key={item.word.id} w={item.word} reason={item.reason} />)}</div>
  </section>;
}
