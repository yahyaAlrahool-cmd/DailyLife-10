import { useState } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { NotebookPen } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/lib/app';
import { Button } from '@/components/ui/button';
import { RecordActions } from '@/components/data/RecordActions';
import { EmptyRecords } from '@/components/data/QueryStates';
import { WordEntry } from '@/components/words/WordEntry';
import { createNote, updateNote, deleteNote } from '@/services/notes';
import { filterFeed, groupByDate, notesFeedOptions, type FeedFilter, type GeneralItem } from '@/services/notesFeed';
import { ACTIVITY_LABEL } from '@/services/wordNotes';
import { formatStamp } from './GeneralNoteField';

const ACTIVITIES = ['listening', 'reading', 'words', 'speaking', 'writing', 'manual', 'dictionary'];
const longDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString([], { dateStyle: 'full', timeZone: 'UTC' });

function GeneralCard({ item }: { item: GeneralItem }) {
  return <li className="rounded-lg border border-l-4 border-l-primary bg-surface p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground"><span className="font-semibold">{ACTIVITY_LABEL[item.activity] ?? item.activity}</span>{item.title ? ` · ${item.title}` : ''} · updated {formatStamp(item.updatedAt)}</p>
        <p className="mt-2 whitespace-pre-wrap break-words">{item.content}</p>
      </div>
      {item.editable
        ? <RecordActions text={item.content} onSave={text => updateNote(item.id, text)} onDelete={() => deleteNote(item.id)} deleteNote="This deletes the note from your account." />
        : <p className="text-xs text-muted-foreground">Edit this note inside its activity.</p>}
    </div>
  </li>;
}

/** Notes page: general notes and word notes grouped by date, searchable and filterable. */
export function NotesPage() {
  const { user } = getRouteApi('/_authenticated').useRouteContext();
  const userId = user?.id ?? '';
  const qc = useQueryClient();
  const { data: feed } = useSuspenseQuery(notesFeedOptions(userId));
  const [filter, setFilter] = useState<FeedFilter>({ query: '', type: 'all', activity: 'all' });
  const [text, setText] = useState('');
  const add = useMutation({
    mutationFn: () => createNote({ user_id: userId, content: text, note_type: 'general' }),
    onSuccess: async () => { setText(''); await qc.invalidateQueries({ queryKey: ['notes'] }); toast.success('Note saved'); },
    onError: () => toast.error('Your note wasn’t saved. Please try again.'),
  });
  const shown = filterFeed(feed, filter);
  const groups = groupByDate(shown);
  const total = feed.general.length + feed.words.length;
  return <>
    <PageHeader eyebrow="Notebook" title="Notes" />
    <form className="mb-8 space-y-3" onSubmit={e => { e.preventDefault(); if (text.trim()) add.mutate(); }}>
      <textarea aria-label="New general note" className="field min-h-24 w-full" maxLength={20000} value={text} onChange={e => setText(e.target.value)} placeholder="Write a general note: a question, a difficulty, something to remember" />
      <Button disabled={add.isPending || !text.trim()}><NotebookPen className="size-4" aria-hidden="true" />Save note</Button>
    </form>
    <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
      <input aria-label="Search notes" type="search" className="field" value={filter.query} onChange={e => setFilter({ ...filter, query: e.target.value })} placeholder="Search notes, words and phrases" />
      <select aria-label="Note type" className="field" value={filter.type} onChange={e => setFilter({ ...filter, type: e.target.value === 'general' ? 'general' : e.target.value === 'word' ? 'word' : 'all' })}>
        <option value="all">All notes</option><option value="general">General notes</option><option value="word">Word notes</option>
      </select>
      <select aria-label="Source activity" className="field" value={filter.activity} onChange={e => setFilter({ ...filter, activity: e.target.value })}>
        <option value="all">All activities</option>{ACTIVITIES.map(a => <option key={a} value={a}>{ACTIVITY_LABEL[a]}</option>)}
      </select>
    </div>
    {!total && <EmptyRecords>No notes yet. Notes you write in any activity, and words you collect, appear here by date.</EmptyRecords>}
    {!!total && !groups.length && <EmptyRecords>No notes match your search or filters.</EmptyRecords>}
    {groups.map(group => <section key={group.date} aria-label={longDate(group.date)} className="mb-10">
      <h2 className="border-b pb-2 text-lg font-semibold">{longDate(group.date)}</h2>
      {group.general.length > 0 && <div className="mt-4"><h3 className="eyebrow">General notes · {group.general.length}</h3><ul className="mt-2 space-y-3">{group.general.map(g => <GeneralCard key={g.key} item={g} />)}</ul></div>}
      {group.words.length > 0 && <div className="mt-6"><h3 className="eyebrow">Word notes · {group.words.length}</h3><div className="mt-1 divide-y rounded-lg border border-l-4 border-l-brand-text px-4">{group.words.map(w => <WordEntry key={w.key} w={w.word} related={w.related} />)}</div></div>}
    </section>)}
  </>;
}
