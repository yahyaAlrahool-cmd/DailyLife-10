import { useRouter } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
export function LoadingRecords(){return <p role="status" className="py-12 text-muted-foreground">Loading your records…</p>;}
export function RecordsError(){const router=useRouter();const qc=useQueryClient();return <div className="py-12"><p role="alert">Your records couldn’t load. Please try again.</p><Button className="mt-4" onClick={async()=>{await qc.invalidateQueries();await router.invalidate();}}>Try again</Button></div>;}
export function EmptyRecords({children}:{children:string}){return <p className="border-t py-8 text-muted-foreground">{children}</p>;}
export function MissingRecords(){return <p className="py-12">Record not found.</p>;}
