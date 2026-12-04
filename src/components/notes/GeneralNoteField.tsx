import { useEffect, useRef, useState } from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { saveGeneralNote } from '@/services/notes';
import { stepNotesOptions } from '@/services/notesFeed';

type Props = { userId: string; stepId: string; label: string; registerFlush: (fn: (() => Promise<void>) | null) => void };
type Status = 'saved' | 'dirty' | 'saving' | 'error';

export const formatStamp = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

/** General note for one activity step: autosaved, manually saveable, restored after refresh. */
export function GeneralNoteField({ userId, stepId, label, registerFlush }: Props) {
  const qc = useQueryClient();
  const { data } = useSuspenseQuery(stepNotesOptions(userId, stepId));
  const existing = data[0];
  const [value, setValue] = useState(existing?.content ?? '');
  const [status, setStatus] = useState<Status>('saved');
  const [updatedAt, setUpdatedAt] = useState<string | null>(existing?.updated_at ?? null);
  const latest = useRef(value);
  const saved = useRef(value);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);

  const flush = () => {
    clearTimeout(timer.current);
    const write = async () => {
      if (latest.current === saved.current) return;
      const content = latest.current;
      if (mounted.current) setStatus('saving');
      try {
        const row = await saveGeneralNote(stepId, content);
        saved.current = content;
        if (mounted.current) { setUpdatedAt(row?.updated_at ?? null); setStatus(latest.current === content ? 'saved' : 'dirty'); }
        void qc.invalidateQueries({ queryKey: ['notes', userId, 'feed'] });
      } catch (error) { if (mounted.current) setStatus('error'); throw error; }
    };
    const pending = chain.current.catch(() => {}).then(write);
    chain.current = pending;
    return pending;
  };
  const flushRef = useRef(flush); flushRef.current = flush;

  useEffect(() => {
    mounted.current = true;
    registerFlush(() => flushRef.current());
    const hidden = () => { if (document.hidden) void flushRef.current().catch(() => {}); };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      mounted.current = false; clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', hidden);
      registerFlush(null);
      void flushRef.current().catch(() => toast.error('Your note couldn’t be saved.'));
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Register flushRef once on mount so blur and unmount flush the latest note draft via refs.
  }, []);

  const statusText = status === 'saving' ? 'Saving…' : status === 'dirty' ? 'Unsaved changes…' : status === 'error' ? 'Not saved.'
    : updatedAt ? `Saved · updated ${formatStamp(updatedAt)}` : 'Nothing saved yet';
  return <div className="rounded-lg border border-l-4 border-l-primary bg-surface p-4">
    <label htmlFor={`general-note-${stepId}`} className="block text-sm font-semibold">Notes · {label}</label>
    <p className="mt-1 text-xs text-muted-foreground">General notes: observations, questions, difficulties, reflections.</p>
    <textarea id={`general-note-${stepId}`} className="field mt-3 min-h-28 w-full py-3" maxLength={20000} value={value}
      placeholder="No notes yet for this activity. Write anything worth remembering."
      onChange={e => { const next = e.target.value; latest.current = next; setValue(next); setStatus('dirty'); clearTimeout(timer.current); timer.current = setTimeout(() => { void flushRef.current().catch(() => {}); }, 800); }} />
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <span role="status">{statusText}</span>
      {(status === 'dirty' || status === 'error') && <Button variant="outline" size="sm" onClick={() => void flushRef.current().catch(() => {})}>{status === 'error' ? 'Retry save' : 'Save now'}</Button>}
    </div>
  </div>;
}
