import { describe,it,expect,vi } from 'vitest';
import { utcDay,textSchema,normalizeText } from '@/services/validation';
import { countWords } from '@/services/productions';
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
describe('Persistence rules',()=>{
 it('uses UTC activity dates across timezone boundaries',()=>{expect(utcDay(new Date('2026-10-30T00:30:00+03:00'))).toBe('2026-10-29');});
 it('normalizes duplicate phrase identity',()=>{expect(normalizeText('  Hello   WORLD ')).toBe('hello world');});
 it('rejects empty persisted records',()=>{expect(textSchema.safeParse('   ').success).toBe(false);});
 it('counts words from real submitted content',()=>{expect(countWords('One  two\nthree')).toBe(3);expect(countWords('')).toBe(0);});
});
