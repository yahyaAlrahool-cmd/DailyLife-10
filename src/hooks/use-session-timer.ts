import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { controlTimer, type SessionStep } from '@/services/sessions';
import { elapsedMilliseconds, targetReached } from '@/lib/session-clock';
import { enableSessionAudio, ringSessionBell } from '@/lib/session-bell';

export function useSessionTimer(step: SessionStep | undefined, ownerId: string, notifications: boolean) {
  const qc = useQueryClient();
  const [clock, setClock] = useState(step);
  const [now, setNow] = useState(Date.now());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notifying = useRef<string | null>(null);
  const currentId = useRef(step?.id);
  currentId.current = step?.id;
  useEffect(() => { setClock(step); setError(null); notifying.current = null; }, [step]);
  useEffect(() => {
    if (!step || step.status === 'completed') return;
    let active = true;
    void controlTimer(step.id, 'start').then(saved => {
      if (active) { setClock(saved); setNow(Date.now()); }
    }).catch(() => { if (active) setError('Your timer couldn’t sync. Try again before completing this activity.'); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Sync server timer only when step.id changes, not on every step status/clock object update.
  }, [step?.id]);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 500);
    window.addEventListener('focus', tick); document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(interval); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, []);
  const visibleClock = clock?.id === step?.id ? clock : step;
  useEffect(() => {
    if (!visibleClock || visibleClock.status === 'completed' || !targetReached(visibleClock, visibleClock.planned_duration_seconds, now) || notifying.current === visibleClock.id) return;
    notifying.current = visibleClock.id;
    void controlTimer(visibleClock.id, 'notify').then(saved => {
      if (currentId.current !== saved.id) return;
      setClock(saved);
      if (notifications) ringSessionBell();
      void qc.invalidateQueries({ queryKey: ['sessions', ownerId] });
    }).catch(() => { /* A competing tab may already own the notification; do not repeat it. */ });
  }, [visibleClock, now, notifications, ownerId, qc]);
  useEffect(() => {
    if (!visibleClock) return;
    const key = `dh-clock:${ownerId}:${visibleClock.id}`;
    // Supplementary snapshot only; recovery always loads authoritative Cloud timestamps.
    try { localStorage.setItem(key, JSON.stringify({ timer_elapsed_ms: visibleClock.timer_elapsed_ms, timer_started_at: visibleClock.timer_started_at, timer_paused: visibleClock.timer_paused })); } catch { /* Cloud state remains intact. */ }
  }, [visibleClock, ownerId]);
  const change = async (action: 'pause' | 'resume' | 'start') => {
    if (!step || pending) return;
    enableSessionAudio(); setPending(true); setError(null);
    try { const saved = await controlTimer(step.id, action); if (currentId.current === saved.id) { setClock(saved); setNow(Date.now()); } await qc.invalidateQueries({ queryKey: ['sessions', ownerId] }); }
    catch { setError('Your timer change wasn’t saved. Please try again.'); }
    finally { setPending(false); }
  };
  return { elapsed: visibleClock ? Math.floor(elapsedMilliseconds(visibleClock, now) / 1000) : 0, paused: visibleClock?.timer_paused ?? false, pending, error, change };
}