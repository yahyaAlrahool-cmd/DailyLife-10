/** Tiny safe wrapper around localStorage used as a same-device backup for drafts. Never throws. */
export function readDraft<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try { const raw = window.localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
export function writeDraft(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be full or blocked */ }
}
export function clearDraft(key: string): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}
