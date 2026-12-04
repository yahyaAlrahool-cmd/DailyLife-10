import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Clock3, Pause, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRef, useState, type ReactNode } from "react";
import { Bar, Chip, QuickTranslate, speak, usePrefs } from "@/lib/app";
import { CYCLE_MIN, STEPS, WORDS } from "@/lib/content";
import { Logo } from "@/components/AppShell";
import { useSuspenseQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { sessionsOptions, accountOptions } from "@/services/queries";
import {
  startSession,
  completeStep,
  STEP_TYPES,
  isDevUnlimitedSessionsEnabled,
} from "@/services/sessions";
import { updateMyWord } from "@/services/words";
import { collectWordNote, type ActivityKey } from "@/services/wordNotes";
import { ActivityNotes } from "@/components/notes/ActivityNotes";
import { DailyWordQueue } from "@/components/words/DailyWordQueue";
import { SpeakingActivity } from "@/components/speaking/SpeakingActivity";
import { WritingActivity } from "@/components/writing/WritingActivity";
import { toast } from "sonner";
import { useSessionTimer } from "@/hooks/use-session-timer";
import { enableSessionAudio } from "@/lib/session-bell";
import { formatStudyTime } from "@/lib/session-clock";
import { utcDay } from "@/services/validation";
import { ListeningActivity } from "@/components/listening/ListeningActivity";
import { ReadingActivity } from "@/components/reading/ReadingActivity";

export function LegacySessionView() {
  const { prefs, set } = usePrefs();
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const { data: sessions } = useSuspenseQuery(sessionsOptions(user?.id ?? ""));
  const { data: account } = useSuspenseQuery(accountOptions(user?.id ?? ""));
  const active = sessions.find((s) => s.status === "in_progress" && s.session_date === utcDay());
  const [sessionId, setSessionId] = useState<string | null>(active?.id ?? null);
  const requestId = useRef(crypto.randomUUID());
  const listeningFlush = useRef<(() => Promise<void>) | null>(null);
  const readingFlush = useRef<(() => Promise<void>) | null>(null);
  const speakingFlush = useRef<(() => Promise<void>) | null>(null);
  const writingFlush = useRef<(() => Promise<void>) | null>(null);
  const notesFlush = useRef<(() => Promise<void>) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [startingAnother, setStartingAnother] = useState(false);
  const [showTimer, setShowTimer] = useState(false);
  const allowUnlimitedDevSessions = isDevUnlimitedSessionsEnabled();
  const cycleMinutes =
    STEP_TYPES.reduce((sum, t) => sum + account.settings[`${t}_duration`], 0) || CYCLE_MIN;
  const completedToday = sessions.find(
    (s) => s.status === "completed" && s.session_date === utcDay(),
  );
  const currentSession =
    sessions.find((s) => s.id === sessionId) ??
    active ??
    (startingAnother ? undefined : completedToday);
  const orderedSteps = [...(currentSession?.session_steps ?? [])].sort(
    (a, b) =>
      a.cycle_number - b.cycle_number ||
      STEP_TYPES.indexOf(a.step_type as (typeof STEP_TYPES)[number]) -
        STEP_TYPES.indexOf(b.step_type as (typeof STEP_TYPES)[number]),
  );
  const currentStep = orderedSteps.find((s) => s.status !== "completed");
  const cycles = currentSession?.selected_cycles ?? null;
  const cycle = currentStep?.cycle_number ?? cycles ?? 1;
  const step = currentStep
    ? Math.max(0, STEP_TYPES.indexOf(currentStep.step_type as (typeof STEP_TYPES)[number]))
    : 0;
  const readingStepId = orderedSteps.find(
    (s) => s.cycle_number === cycle && s.step_type === "reading",
  )?.id;
  const timer = useSessionTimer(currentStep, user.id, account.settings.notifications_enabled);
  const elapsed = timer.elapsed;
  const begin = async () => {
    if (busy) return;
    enableSessionAudio();
    setBusy(true);
    setError(null);
    try {
      const result = await startSession(
        user.id,
        account.settings.daily_cycles,
        undefined,
        requestId.current,
      );
      setSessionId(result.session.id);
      setStartingAnother(false);
      await qc.invalidateQueries();
    } catch {
      setError("Your session couldn’t be started. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const done = async () => {
    if (!currentStep || busy || timer.pending) return;
    enableSessionAudio();
    setBusy(true);
    setError(null);
    try {
      await listeningFlush.current?.();
      await readingFlush.current?.();
      await speakingFlush.current?.();
      await writingFlush.current?.();
      await notesFlush.current?.();
      await completeStep(currentStep.id, elapsed, (cycle - 1) * 5 + step + 1);
      localStorage.removeItem(`dh-clock:${user.id}:${currentStep.id}`);
      await qc.invalidateQueries();
      if (orderedSteps.filter((s) => s.status !== "completed").length === 1) setFinished(true);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      setError("This step wasn’t saved. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!cycles) {
    return (
      <Frame>
        <div className="mx-auto max-w-xl py-10 text-center">
          <p className="eyebrow">New session</p>
          <h1 className="mt-3 text-4xl font-semibold">How long today?</h1>
          <p className="mt-3 text-muted-foreground">
            One cycle is {cycleMinutes} minutes across five steps. The default Daily Hour cycle is
            65 minutes.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <Button
                variant="unstyled"
                size="content"
                key={n}
                aria-pressed={prefs.cycles === n}
                aria-label={`${n} ${n === 1 ? "cycle" : "cycles"}, ${n * cycleMinutes} minutes`}
                onClick={() => set({ cycles: n })}
                className={`rounded-xl border p-5 text-left transition hover:border-primary/60 ${prefs.cycles === n ? "border-primary bg-primary-soft" : "bg-surface"}`}
              >
                <p className="font-display text-3xl font-semibold">{n}</p>
                <p className="text-sm text-muted-foreground">{n === 1 ? "cycle" : "cycles"}</p>
                <p className="mt-2 font-mono text-xs text-muted-foreground">
                  {Math.floor((n * cycleMinutes) / 60)}h {(n * cycleMinutes) % 60}m
                </p>
              </Button>
            ))}
          </div>
          {error && (
            <p role="alert" className="mt-4 text-destructive">
              {error}
            </p>
          )}
          <ul className="mx-auto mt-8 max-w-sm divide-y text-left text-sm">
            {STEPS.map((s, i) => (
              <li key={s.key} className="flex justify-between py-2.5">
                <span>
                  <span className="mr-3 font-mono text-muted-foreground">0{i + 1}</span>
                  {s.key}
                </span>
                <span className="text-muted-foreground">
                  {account.settings[`${STEP_TYPES[i]}_duration` as keyof typeof account.settings]}{" "}
                  min
                </span>
              </li>
            ))}
          </ul>
          <div className="sticky bottom-0 z-10 -mx-4 mt-8 bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button
              variant="unstyled"
              size="content"
              disabled={busy}
              onClick={begin}
              className="btn btn-primary min-h-12 w-full text-base"
            >
              {busy ? "Starting…" : "Begin cycle 1"}
            </Button>
          </div>
        </div>
      </Frame>
    );
  }

  if (finished || currentSession?.status === "completed") {
    return (
      <Frame>
        <div className="mx-auto max-w-md py-16 text-center">
          <div className="mx-auto grid size-20 place-items-center rounded-full bg-primary text-3xl text-primary-foreground shadow-glow">
            ✓
          </div>
          <h1 className="mt-6 text-4xl font-semibold">Session complete.</h1>
          <p className="mt-3 text-muted-foreground">
            {cycles} {cycles === 1 ? "cycle" : "cycles"} ·{" "}
            {formatStudyTime(currentSession?.total_actual_seconds ?? 0)} recorded.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            {orderedSteps.filter((s) => s.status === "completed").length} activities completed.
          </p>
          <dl className="mt-6 divide-y text-left text-sm">
            {STEP_TYPES.map((activity) => (
              <div key={activity} className="flex justify-between gap-3 py-3">
                <dt className="capitalize">{activity}</dt>
                <dd>
                  {formatStudyTime(
                    orderedSteps
                      .filter((s) => s.step_type === activity)
                      .reduce((sum, s) => sum + s.actual_duration_seconds, 0),
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/progress" className="btn btn-primary">
              See progress
            </Link>
            <Link to="/today" className="btn btn-secondary">
              Back to Today
            </Link>
            {allowUnlimitedDevSessions && (
              <Button
                variant="outline"
                onClick={() => {
                  requestId.current = crypto.randomUUID();
                  setFinished(false);
                  setSessionId(null);
                  setError(null);
                  setStartingAnother(true);
                }}
              >
                Start another session (DEV)
              </Button>
            )}
          </div>
        </div>
      </Frame>
    );
  }

  const cur = STEPS[step];
  if (!cur) return null;
  const mm = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <Frame
      right={
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Chip tone="soft">
            Cycle {cycle} / {cycles}
          </Chip>
          <Button
            variant="ghost"
            size="icon"
            aria-label={timer.paused ? "Resume activity timer" : "Pause activity timer"}
            title={timer.paused ? "Resume timer" : "Pause timer"}
            disabled={busy || timer.pending}
            onClick={() => void timer.change(timer.paused ? "resume" : "pause")}
          >
            {timer.paused ? <Play className="size-4" /> : <Pause className="size-4" />}
          </Button>
          <Button
            variant="unstyled"
            size="content"
            onClick={() => {
              enableSessionAudio();
              setShowTimer(!showTimer);
            }}
            className="btn btn-ghost min-h-11 px-2 font-mono text-xs sm:px-3 sm:text-sm"
            aria-label="Toggle timer"
            aria-pressed={showTimer}
            title="Toggle timer"
          >
            <Clock3 className="size-4" aria-hidden="true" />
            {showTimer
              ? `${mm} / ${String(Math.floor((currentStep?.planned_duration_seconds ?? cur.min * 60) / 60)).padStart(2, "0")}:${String((currentStep?.planned_duration_seconds ?? cur.min * 60) % 60).padStart(2, "0")}`
              : "Timer"}
          </Button>
        </div>
      }
    >
      {/* Stepper */}
      <ol
        aria-label="Session steps"
        className="session-stepper glass sticky top-16 z-20 -mx-4 mb-6 grid grid-cols-5 gap-2 border-b px-4 py-2 sm:-mx-6 sm:px-6"
      >
        {STEPS.map((s, i) => (
          <li key={s.key}>
            <Button
              variant="unstyled"
              size="content"
              disabled={true}
              aria-current={i === step ? "step" : undefined}
              aria-label={`${s.key}, ${orderedSteps.find((item) => item.cycle_number === cycle && item.step_type === STEP_TYPES[i])?.status === "completed" ? "completed" : i === step ? "current" : "remaining"}`}
              className="min-h-11 min-w-0 w-full text-left"
            >
              <div
                className={`h-1.5 rounded-full ${i < step ? "bg-primary" : i === step ? "bg-primary-glow" : "bg-surface"}`}
              />
              <p
                className={`mt-2 text-[10px] font-semibold md:text-sm ${i === step ? "text-foreground" : "text-muted-foreground"}`}
              >
                {s.key}
              </p>
              <p className="hidden font-mono text-[11px] text-muted-foreground sm:block">
                {Math.round(
                  (orderedSteps.find(
                    (item) => item.cycle_number === cycle && item.step_type === STEP_TYPES[i],
                  )?.planned_duration_seconds ?? s.min * 60) / 60,
                )}{" "}
                min
              </p>
            </Button>
          </li>
        ))}
      </ol>

      <div key={`${cycle}-${step}`} className="animate-rise">
        {cur.key === "Listening" && currentStep && currentSession && (
          <ListeningActivity
            userId={user.id}
            sessionId={currentSession.id}
            stepId={currentStep.id}
            date={currentSession.session_date}
            registerFlush={(fn) => {
              listeningFlush.current = fn;
            }}
          />
        )}
        {cur.key === "Reading" && currentStep && (
          <ReadingActivity
            userId={user.id}
            stepId={currentStep.id}
            paused={timer.paused}
            registerFlush={(fn) => {
              readingFlush.current = fn;
            }}
          />
        )}
        {cur.key === "Words" && (
          <>
            <DailyWordQueue userId={user.id} />
            <Words stepId={currentStep?.id ?? null} />
          </>
        )}
        {cur.key === "Speaking" && currentStep && currentSession && (
          <SpeakingActivity
            key={currentStep.id}
            userId={user.id}
            sessionId={currentSession.id}
            stepId={currentStep.id}
            date={currentSession.session_date}
            readingStepId={readingStepId}
            elapsedSeconds={elapsed}
            plannedSeconds={currentStep.planned_duration_seconds}
            stepPaused={timer.paused}
            registerFlush={(fn) => {
              speakingFlush.current = fn;
            }}
          />
        )}
        {cur.key === "Writing" && currentStep && currentSession && (
          <WritingActivity
            key={currentStep.id}
            userId={user.id}
            sessionId={currentSession.id}
            stepId={currentStep.id}
            date={currentSession.session_date}
            readingStepId={readingStepId}
            elapsedSeconds={elapsed}
            plannedSeconds={currentStep.planned_duration_seconds}
            registerFlush={(fn) => {
              writingFlush.current = fn;
            }}
          />
        )}

        {currentStep && currentSession && (
          <ActivityNotes
            key={currentStep.id}
            userId={user.id}
            stepId={currentStep.id}
            sessionId={currentSession.id}
            activity={cur.key.toLowerCase() as ActivityKey}
            label={cur.key}
            showGeneral={cur.key !== "Listening" && cur.key !== "Reading"}
            showWordEntry={cur.key !== "Listening"}
            registerFlush={(fn) => {
              notesFlush.current = fn;
            }}
          />
        )}
      </div>

      {(error || timer.error) && (
        <div role="alert" className="mt-4 text-destructive">
          <p>{error || timer.error}</p>
          {timer.error && (
            <Button
              variant="outline"
              className="mt-2"
              disabled={timer.pending}
              onClick={() => void timer.change("start")}
            >
              Retry timer
            </Button>
          )}
        </div>
      )}
      {timer.paused && (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          Activity paused
        </p>
      )}
      <p className="mt-6 text-sm text-muted-foreground">
        Sample lesson content · your activity is saved to your account.
      </p>
      <div className="session-footer glass sticky bottom-0 z-20 -mx-4 mt-8 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
        <div className="mx-auto grid max-w-3xl grid-cols-1 items-center gap-4 sm:grid-cols-[1fr_auto]">
          <p className="hidden text-sm text-muted-foreground sm:block">
            Step {step + 1} of 5 · {cur.key}
          </p>
          <Button
            variant="unstyled"
            size="content"
            disabled={busy || timer.pending || !!timer.error}
            onClick={done}
            className="btn btn-primary min-h-12 w-full text-base sm:w-auto sm:px-10"
          >
            {busy
              ? "Saving…"
              : step === 4
                ? cycle === cycles
                  ? "Submit writing · finish session"
                  : `Submit writing · next: ${STEPS[0]?.key}`
                : `Done · next: ${STEPS[(step + 1) % STEPS.length]?.key}`}
          </Button>
        </div>
      </div>
    </Frame>
  );
}

function Frame({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="session-frame min-h-dvh bg-background">
      <header className="session-header glass sticky top-0 z-30 grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-1 border-b px-4 py-2 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Link
            to="/"
            className="btn btn-ghost size-11 shrink-0 p-0"
            aria-label="Exit session"
            title="Exit session"
          >
            <X className="size-5" aria-hidden="true" />
          </Link>
          <div className="hidden md:block">
            <Logo />
          </div>
        </div>
        {right}
      </header>
      <main className="mx-auto max-w-4xl px-4 pt-4 sm:px-6 sm:pt-6">{children}</main>
    </div>
  );
}

/* ---------- Words ---------- */
export function WordCard({ w }: { w: (typeof WORDS)[number] }) {
  return (
    <article className="surface-card overflow-hidden">
      <img
        src={w.img}
        alt={w.phrase}
        loading="lazy"
        decoding="async"
        width={944}
        height={704}
        className="word-image aspect-[4/3] w-full object-cover"
      />
      <div className="p-5">
        <div className="flex items-center justify-between">
          <Chip>{w.type}</Chip>
          <span className="font-mono text-xs text-muted-foreground">{w.level}</span>
        </div>
        <h3 className="mt-3 text-2xl font-semibold">{w.word}</h3>
        <p className="mt-1 text-muted-foreground">{w.explain}</p>
        <p className="mt-4 rounded-lg border-l-2 border-primary bg-surface p-3 font-medium">
          "
          {w.phrase.split(new RegExp(`(${w.word}\\w*)`, "i")).map((p, i) =>
            i % 2 ? (
              <mark key={i} className="bg-transparent font-bold text-brand-text">
                {p}
              </mark>
            ) : (
              p
            ),
          )}
          "
        </p>
        <div className="mt-3 flex gap-1">
          <Button
            variant="unstyled"
            size="content"
            onClick={() => speak(w.phrase)}
            className="btn btn-ghost min-h-11 px-3 text-sm"
          >
            <Play className="size-4" aria-hidden="true" /> Audio
          </Button>
          <QuickTranslate ar={w.ar} />
        </div>
      </div>
    </article>
  );
}

function Words({ stepId }: { stepId: string | null }) {
  const [i, setI] = useState(0);
  const [known, setKnown] = useState(0);
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const saveWord = useMutation({
    mutationFn: async (status: string) => {
      if (!user || !word) return;
      const saved = await collectWordNote({
        word: word.word,
        context: word.phrase,
        activity: "words",
        stepId,
      });
      await updateMyWord(saved.id, { learning_status: status });
    },
    onError: () => toast.error("Your word wasn’t saved. Please try again."),
    onSuccess: (_data, status) => {
      if (status === "known") setKnown((k) => k + 1);
      void qc.invalidateQueries({ queryKey: ["words"] });
      void qc.invalidateQueries({ queryKey: ["notes"] });
      nextWord();
    },
  });
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const nextWord = () => setI((current) => (current + 1) % WORDS.length);
  const previousWord = () => setI((current) => (current - 1 + WORDS.length) % WORDS.length);
  const word = WORDS[i] ?? WORDS[0];
  if (!word) return null;
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            Words · {i + 1} of {WORDS.length}
          </p>
          <h1 className="mt-2 text-3xl font-semibold">Words in context</h1>
        </div>
        <span className="text-sm text-muted-foreground">{known} known</span>
      </div>
      <Bar value={(i + 1) / WORDS.length} className="mt-4" />
      <div
        className="mx-auto mt-6 w-full max-w-xl touch-pan-y"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={(event) => {
          const touch = event.changedTouches[0];
          const start = touchStart.current;
          touchStart.current = null;
          if (!touch || !start) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            if (dx < 0) nextWord();
            else previousWord();
          }
        }}
      >
        <div className="animate-rise" key={i}>
          <WordCard w={word} />
        </div>
      </div>
      <div className="mx-auto mt-3 flex max-w-xl items-center justify-between">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous word"
          title="Previous word"
          onClick={previousWord}
        >
          <ArrowLeft aria-hidden="true" />
        </Button>
        <span className="font-mono text-xs text-muted-foreground">
          {i + 1} / {WORDS.length}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next word"
          title="Next word"
          onClick={nextWord}
        >
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>
      <div className="mx-auto mt-4 grid max-w-xl grid-cols-2 gap-3">
        <Button
          variant="unstyled"
          size="content"
          disabled={saveWord.isPending}
          onClick={() => saveWord.mutate("learning")}
          className="btn btn-secondary"
        >
          Still learning
        </Button>
        <Button
          variant="unstyled"
          size="content"
          disabled={saveWord.isPending}
          onClick={() => saveWord.mutate("known")}
          className="btn btn-primary"
        >
          I know it
        </Button>
      </div>
    </section>
  );
}
