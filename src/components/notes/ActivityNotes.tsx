import { Suspense } from 'react';
import { GeneralNoteField } from './GeneralNoteField';
import { WordCollector } from './WordCollector';
import type { ActivityKey } from '@/services/wordNotes';

type Props = {
  userId: string; stepId: string; sessionId: string; activity: ActivityKey; label: string;
  showGeneral: boolean; showWordEntry: boolean; registerFlush: (fn: (() => Promise<void>) | null) => void;
};

/** One consistent notes area for every learning activity. */
export function ActivityNotes({ userId, stepId, sessionId, activity, label, showGeneral, showWordEntry, registerFlush }: Props) {
  if (!showGeneral && !showWordEntry) return null;
  return <section aria-label={`${label} notes`} className="mt-8 grid gap-4 md:grid-cols-2">
    {showGeneral && <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading notes…</p>}>
      <GeneralNoteField userId={userId} stepId={stepId} label={label} registerFlush={registerFlush} />
    </Suspense>}
    {showWordEntry && <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading word notes…</p>}>
      <WordCollector userId={userId} stepId={stepId} sessionId={sessionId} activity={activity} label={label} />
    </Suspense>}
  </section>;
}
