import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";
import { UI_STRINGS, pickUi } from "@/content/simple/ui-strings";

export function ProgressPage() {
  const { myWords, mistakes, progress, reports, grammar, settings } = useSimpleStore();
  const lang = settings.uiLang;

  const recent5 = useMemo(() => reports.slice(-5), [reports]);

  const avgAccuracy = useMemo(() => {
    if (reports.length === 0) return 0;
    const sum = reports.reduce((acc, r) => acc + r.overallAccuracyPct, 0);
    return Math.round(sum / reports.length);
  }, [reports]);

  const dayEntries = useMemo(
    () =>
      Object.entries(progress.minutesByDay)
        .sort(([a], [b]) => b.localeCompare(a))
        .slice(0, 7),
    [progress.minutesByDay],
  );

  return (
    <div className="dh-fade-up space-y-6">
      <header dir={lang === "ar" ? "rtl" : "ltr"}>
        <h1 className="text-3xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-4xl">
          {pickUi(UI_STRINGS.progress.title, lang)}
        </h1>
      </header>

      {/* Top Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="dh-simple-card p-5">
          <p className="dh-simple-tabular text-4xl font-extrabold text-[#f4f1f0]">
            {myWords.length}
          </p>
          <p dir={lang === "ar" ? "rtl" : "ltr"} className="mt-1 text-xs text-[#a8a2a3]">
            {pickUi(UI_STRINGS.progress.wordsLearned, lang)}
          </p>
        </div>
        <div className="dh-simple-card p-5">
          <p className="dh-simple-tabular text-4xl font-extrabold text-[#f4f1f0]">
            {progress.streakDays}
          </p>
          <p dir={lang === "ar" ? "rtl" : "ltr"} className="mt-1 text-xs text-[#a8a2a3]">
            {pickUi(UI_STRINGS.progress.dayStreak, lang)}
          </p>
        </div>
        <div className="dh-simple-card p-5">
          <p className="dh-simple-tabular text-4xl font-extrabold text-[#f4f1f0]">
            {reports.length > 0 ? `${avgAccuracy}%` : "—"}
          </p>
          <p dir={lang === "ar" ? "rtl" : "ltr"} className="mt-1 text-xs text-[#a8a2a3]">
            {pickUi(UI_STRINGS.progress.accuracy, lang)}
          </p>
        </div>
        <Link
          to="/words"
          className="dh-simple-card flex flex-col justify-between p-5 hover:border-[#2fd37a]"
        >
          <p className="dh-simple-tabular text-4xl font-extrabold text-[#ffb454]">
            {mistakes.length}
          </p>
          <p className="mt-1 text-xs text-[#a8a2a3]">Mistakes bank</p>
        </Link>
      </div>

      {/* Last 5 Sessions + 17 Grammar Rules */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="dh-simple-card flex flex-col justify-between p-5">
          <p dir={lang === "ar" ? "rtl" : "ltr"} className="text-xs font-semibold text-[#a8a2a3]">
            {pickUi(UI_STRINGS.progress.last5Sessions, lang)}
          </p>
          {recent5.length === 0 ? (
            <div className="flex h-36 items-center justify-center text-xs text-[#5d5658]">
              Complete a stage to see your last 5 sessions trend.
            </div>
          ) : (
            <div className="mt-4 flex h-36 items-end gap-3 pt-2">
              {recent5.map((rep, idx) => {
                const h = Math.max(
                  24,
                  Math.min(120, Math.round((rep.overallAccuracyPct / 100) * 120)),
                );
                return (
                  <Link
                    key={rep.sessionId}
                    to="/learn/report/$sessionId"
                    params={{ sessionId: rep.sessionId }}
                    title={`${rep.stageTitle}: ${rep.overallAccuracyPct}%`}
                    className="flex flex-1 flex-col items-center gap-1.5"
                  >
                    <div
                      className="w-full rounded-[8px] transition-opacity hover:opacity-85"
                      style={{
                        height: `${h}px`,
                        backgroundColor: idx === recent5.length - 1 ? "var(--dh-green)" : "#238b54",
                      }}
                    />
                    <span className="dh-simple-tabular text-[11px] font-bold text-[#a8a2a3]">
                      {rep.overallAccuracyPct}%
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="dh-simple-card space-y-4 p-5">
          <p dir={lang === "ar" ? "rtl" : "ltr"} className="text-xs font-semibold text-[#a8a2a3]">
            {pickUi(UI_STRINGS.progress.grammarRules17, lang)}
          </p>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 17 }, (_, i) => i + 1).map((ruleId) => {
              const acc = grammar.ruleAccuracy[String(ruleId)];
              const learned = acc !== undefined;
              return (
                <Link
                  key={ruleId}
                  to="/grammar/rule/$id"
                  params={{ id: String(ruleId) }}
                  aria-label={`Rule ${ruleId}${learned ? ` (${acc}%)` : ""}`}
                  className={`dh-simple-tabular flex size-10 items-center justify-center rounded-[10px] border text-xs font-extrabold transition-transform hover:scale-[1.04] ${
                    learned
                      ? "border-[#2fd37a] bg-[#2fd37a] text-[#072213]"
                      : "border-[#2b2728] bg-[#0f0d0e] text-[#5d5658] hover:text-[#f4f1f0]"
                  }`}
                >
                  {ruleId}
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      {/* Minutes Studied Per Day & Saved Stage Reports */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="dh-simple-card space-y-3 p-5">
          <h2 dir={lang === "ar" ? "rtl" : "ltr"} className="text-sm font-bold text-[#f4f1f0]">
            {pickUi(UI_STRINGS.progress.minutesPerDay, lang)}
          </h2>
          {dayEntries.length === 0 ? (
            <p className="text-xs text-[#a8a2a3]">
              Active minutes appear here as you finish stages.
            </p>
          ) : (
            <div className="space-y-2">
              {dayEntries.map(([day, mins]) => (
                <div
                  key={day}
                  className="flex items-center justify-between rounded-[12px] border border-[#2b2728] bg-[#0f0d0e] px-3.5 py-2 text-xs"
                >
                  <span className="dh-simple-tabular text-[#a8a2a3]">{day}</span>
                  <span className="dh-simple-tabular font-bold text-[#2fd37a]">{mins} min</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="dh-simple-card space-y-3 p-5">
          <h2 dir={lang === "ar" ? "rtl" : "ltr"} className="text-sm font-bold text-[#f4f1f0]">
            {pickUi(UI_STRINGS.progress.completedReports, lang)}
          </h2>
          {reports.length === 0 ? (
            <p className="text-xs text-[#a8a2a3]">No stage reports saved yet.</p>
          ) : (
            <div className="space-y-2">
              {reports
                .slice()
                .reverse()
                .slice(0, 6)
                .map((rep) => (
                  <Link
                    key={rep.sessionId}
                    to="/learn/report/$sessionId"
                    params={{ sessionId: rep.sessionId }}
                    className="flex items-center justify-between rounded-[12px] border border-[#2b2728] bg-[#0f0d0e] px-3.5 py-2.5 text-xs hover:border-[#2fd37a]"
                  >
                    <span className="font-bold text-[#f4f1f0]">{rep.stageTitle}</span>
                    <span className="dh-simple-tabular font-bold text-[#2fd37a]">
                      {rep.overallAccuracyPct}% · {rep.typingWpm} WPM
                    </span>
                  </Link>
                ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
