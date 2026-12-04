import { Trash2, Pencil, Check, X } from 'lucide-react';
import { useState } from 'react';
import { useMutation,useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AlertDialog,AlertDialogTrigger,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction } from '@/components/ui/alert-dialog';
export function RecordActions({text,onSave,onDelete,deleteNote}:{text:string;onSave?:(text:string)=>Promise<unknown>;onDelete:()=>Promise<unknown>;deleteNote?:string}){
 const [edit,setEdit]=useState(false);const [value,setValue]=useState(text);const qc=useQueryClient();
 const mutation=useMutation({mutationFn:async(action:'save'|'delete')=>action==='save'?onSave?.(value):onDelete(),onSuccess:()=>{setEdit(false);qc.invalidateQueries();toast.success('Saved');},onError:()=>toast.error('That change couldn’t be saved. Please try again.')});
 return <div className="flex shrink-0 flex-wrap items-center gap-2">{edit?<><input aria-label="Edit record" className="field min-w-0 max-w-64" maxLength={20000} value={value} onChange={e=>setValue(e.target.value)}/><Button size="icon" title="Save edit" aria-label="Save edit" disabled={mutation.isPending||!value.trim()} onClick={()=>mutation.mutate('save')}><Check/></Button><Button size="icon" variant="ghost" title="Cancel edit" aria-label="Cancel edit" onClick={()=>setEdit(false)}><X/></Button></>:onSave?<Button size="icon" variant="ghost" title="Edit" aria-label={`Edit ${text}`} onClick={()=>setEdit(true)}><Pencil/></Button>:null}
 <AlertDialog><AlertDialogTrigger asChild><Button size="icon" variant="ghost" title="Delete" aria-label={`Delete ${text}`} disabled={mutation.isPending}><Trash2/></Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this record?</AlertDialogTitle><AlertDialogDescription>{deleteNote??'This removes the selected record from your account.'}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={()=>mutation.mutate('delete')}>Delete record</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>;
}
