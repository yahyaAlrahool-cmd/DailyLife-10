import { useEffect, useState } from "react";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Bar, Ring, speak, usePrefs } from "@/lib/app";
import { STEPS } from "@/lib/content";
import {
  summarizeActiveSession,
  summarizeDailySession,
  summarizeLearning,
} from "@/lib/learning-summary";
import { formatStudyTime } from "@/lib/session-clock";
import { accountOptions, summaryOptions } from "@/services/queries";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function TodayDashboard() {
  const { prefs } = usePrefs();
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const { data } = useSuspenseQuery(summaryOptions(user?.id ?? ""));
  const { data: account } = useSuspenseQuery(accountOptions(user?.id ?? ""));
  const CYCLE_MIN =
    account.settings.listening_duration +
    account.settings.reading_duration +
    account.settings.words_duration +
    account.settings.speaking_duration +
    account.settings.writing_duration;
  const today = new Date().toISOString().slice(0, 10);
  const summary = summarizeLearning(data, today);
  const active = summarizeActiveSession(data.sessions);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const daily = summarizeDailySession(data.sessions, account.settings.daily_cycles, CYCLE_MIN, now);
  const activeSession = active?.session;
  const completed = active?.completed ?? [];
  const DONE = completed.length;
  const doneMin = Math.floor(daily.actualSeconds / 60);
  const plannedMin = Math.round(daily.plannedSeconds / 60);
  const progress = daily.completion;
  const timeGoalMet = progress >= 1;
  const finishedEarly = !activeSession && daily.stepsCompleted && !timeGoalMet;
  const next = STEPS.find((item) => item.key.toLowerCase() === active?.next?.step_type) ?? STEPS[0];
  const nextMinutes = active?.next
    ? active.next.planned_duration_seconds / 60
    : account.settings.listening_duration;
  if (!next) return null;
  const duration = (seconds: number) =>
    `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;

  const headline = activeSession
    ? "Continue your session"
    : timeGoalMet
      ? "Today's plan complete"
      : finishedEarly
        ? "Session activities submitted early"
        : "Start your session";

  const statusLine = activeSession
    ? `${DONE} of 5 steps complete · ${next.key} (${nextMinutes} min)`
    : timeGoalMet
      ? `${formatStudyTime(daily.actualSeconds)} studied toward your ${plannedMin}-minute plan.`
      : finishedEarly
        ? `${formatStudyTime(daily.actualSeconds)} recorded out of ${formatStudyTime(daily.plannedSeconds)} planned.`
        : `Your ${CYCLE_MIN}-minute cycle starts with Listening.`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            {new Date().toLocaleDateString("en-US", {
              timeZone: "UTC",
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </p>
          <h1 className="mt-2 text-3xl font-semibold md:text-4xl">
            {greeting()}
            {prefs.name ? `, ${prefs.name}` : ""}.
          </h1>
        </div>
        <Link to="/progress" className="text-sm font-semibold text-brand-text hover:underline">
          Detailed session history
        </Link>
      </div>

      {/* Next action */}
      <section className="overflow-hidden rounded-lg border bg-surface">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 p-4 sm:gap-6 sm:p-6 md:items-center md:p-8">
          <div className="col-span-2 sm:col-span-1">
            <h2 className="text-2xl font-semibold md:text-3xl">{headline}</h2>
            <p className="mt-2 max-w-md text-muted-foreground">{statusLine}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/session" className="btn btn-primary min-h-12 px-6 text-base">
                {activeSession
                  ? "Continue session"
                  : daily.stepsCompleted
                    ? "View session"
                    : "Start session"}
              </Link>
              <Link to="/review" className="btn btn-secondary min-h-12">
                Review {summary.due} phrases
              </Link>
            </div>
          </div>
          <div className="col-span-2 flex items-center gap-4 sm:col-span-1 sm:block">
            <Ring value={progress} size={112}>
              <div className="text-center tabular-nums">
                <p className="font-display text-3xl font-semibold">{Math.round(progress * 100)}%</p>
                <p className="text-xs text-muted-foreground">
                  {doneMin} / {plannedMin} min
                </p>
              </div>
            </Ring>
            <p className="text-sm tabular-nums text-muted-foreground sm:hidden">
              {doneMin} minutes complete
              <br />
              {Math.max(0, plannedMin - doneMin)} minutes remaining
            </p>
          </div>
        </div>
        <ol className="grid grid-cols-5 border-t">
          {STEPS.map((s, i) => (
            <li
              key={s.key}
              className={`min-w-0 border-r p-2 last:border-r-0 sm:p-3 md:p-4 ${
                i === DONE ? "bg-primary-soft" : ""
              }`}
            >
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap">
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                    i < DONE
                      ? "bg-primary text-primary-foreground"
                      : i === DONE
                        ? "border-2 border-primary text-brand-text"
                        : "border text-muted-foreground"
                  }`}
                >
                  {i < DONE ? "✓" : i + 1}
                </span>
                <span
                  className={`block text-[10px] font-semibold sm:text-xs lg:text-sm ${
                    i > DONE ? "text-muted-foreground" : ""
                  }`}
                >
                  {s.key}
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                {active?.cycleSteps.find((item) => item.step_type === s.key.toLowerCase())
                  ?.planned_duration_seconds
                  ? (active.cycleSteps.find((item) => item.step_type === s.key.toLowerCase())
                      ?.planned_duration_seconds ?? 0) / 60
                  : account.settings[
                      `${s.key.toLowerCase()}_duration` as keyof typeof account.settings
                    ]}
                m
              </p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="border-t pt-6">
          <p className="eyebrow">Streak</p>
          <p className="mt-3 font-display text-5xl font-semibold tabular-nums">
            {summary.streak}
            <span className="ml-1 text-lg text-muted-foreground">days</span>
          </p>
          <div className="mt-5 flex gap-1.5">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <div key={i} className="flex-1 text-center">
                <div
                  className={`h-9 rounded-sm ${
                    summary.activeDays.has(
                      new Date(Date.parse(today) - (6 - i) * 86400000).toISOString().slice(0, 10),
                    )
                      ? "bg-primary"
                      : "bg-surface"
                  }`}
                />
                <p className="mt-1 text-[11px] text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm tabular-nums text-muted-foreground">
            Today: {duration(summary.todaySeconds)}
          </p>
        </section>

        <section className="border-t pt-6">
          <p className="eyebrow">This week</p>
          <dl className="mt-4 grid grid-cols-2 gap-5">
            {[
              ["Study time", duration(summary.totalSeconds)],
              ["New words", summary.words],
              ["Phrases", summary.phrases],
              ["Speaking", `${Math.floor(summary.speakingSeconds / 60)} min`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-muted-foreground">{k}</dt>
                <dd className="mt-1 font-display text-2xl font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5">
            <div className="mb-2 flex justify-between text-sm">
              <span className="text-muted-foreground">Weekly goal</span>
              <span className="font-semibold tabular-nums">
                {Math.min(
                  100,
                  Math.round((summary.totalSeconds / (7 * prefs.cycles * CYCLE_MIN * 60)) * 100),
                )}
                %
              </span>
            </div>
            <Bar value={summary.totalSeconds / (7 * prefs.cycles * CYCLE_MIN * 60)} />
          </div>
        </section>

        <section className="border-t pt-6">
          <div className="flex items-center justify-between">
            <p className="eyebrow">Recently learned</p>
            <Link to="/phrases" className="text-sm font-semibold text-brand-text">
              All
            </Link>
          </div>
          <ul className="mt-3 divide-y">
            {summary.recent.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.phrase_text}</p>
                  <p className="truncate text-sm text-muted-foreground">{p.learning_status}</p>
                </div>
                <Button
                  variant="unstyled"
                  size="content"
                  onClick={() => speak(p.phrase_text)}
                  aria-label={`Play ${p.phrase_text}`}
                  className="btn btn-ghost size-10 shrink-0 p-0"
                >
                  <Play className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {!summary.recent.length && (
            <p className="mt-4 text-sm text-muted-foreground">No saved phrases yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
