import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Lock, PlayCircle } from "lucide-react";
import { StageDetailSkeleton } from "@/components/path/PathSkeletons";
import { PageHeader } from "@/lib/app";
import {
  evaluateStageTestPass,
  getStageById,
  isLearningPathEnabled,
  learningPathQueryOptions,
} from "@/services/learningPath";

type UnitRowState = "locked" | "available" | "in_progress" | "completed";

export function StageDetailPage({ stageId }: { stageId: string }) {
  const { data: state } = useQuery({
    ...learningPathQueryOptions(),
    enabled: isLearningPathEnabled(),
  });

  if (!isLearningPathEnabled()) {
    return (
      <section className="surface-card space-y-3 p-6">
        <h1 className="text-xl font-semibold">Learning Path preview is disabled</h1>
        <Link to="/today" className="btn btn-secondary min-h-10 px-4 text-sm">
          Back to Today
        </Link>
      </section>
    );
  }

  if (!state) return <StageDetailSkeleton />;

  const stage = getStageById(stageId);
  if (!stage) {
    return (
      <section className="surface-card space-y-3 p-6">
        <h1 className="text-xl font-semibold">Stage not found</h1>
        <Link to="/path" className="btn btn-primary min-h-10 px-4 text-sm">
          Back to Path
        </Link>
      </section>
    );
  }

  const visibleUnits = stage.units.filter(
    (u) => !(stage.level === "A1" && u.kind === "word_family"),
  );
  const completedSet = new Set(state.completedUnitIds);
  const testSummary = evaluateStageTestPass(state.unitScores, stage);

  let foundCurrent = false;
  const rows = visibleUnits.map((unit) => {
    const isCompleted = completedSet.has(unit.id);
    const prereqsMet = unit.prerequisiteUnitIds.every((id) => completedSet.has(id));
    let rowState: UnitRowState;
    if (isCompleted) {
      rowState = "completed";
    } else if (!prereqsMet) {
      rowState = "locked";
    } else if (!foundCurrent) {
      rowState = "in_progress";
      foundCurrent = true;
    } else {
      rowState = "available";
    }
    return { unit, rowState };
  });

  const completedCount = rows.filter((r) => r.rowState === "completed").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Level ${stage.level} · Stage ${stage.stageNumber}`}
        title={stage.title}
        sub={stage.description}
        action={
          <Link to="/path" className="btn btn-secondary min-h-10 px-4 text-sm">
            Back to Path
          </Link>
        }
      />

      <section className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div>
            <p className="text-sm font-semibold">Stage Test Pass Rule</p>
            <p className="text-xs tabular-nums text-muted-foreground">
              Pass with &gt;=80% overall AND &gt;=60% in each skill part.
              {testSummary.completedAll
                ? ` Current overall: ${testSummary.overallPct}% (${testSummary.passed ? "PASSED" : "Needs retry"}).`
                : ""}
            </p>
          </div>
          <p className="font-mono text-xs tabular-nums text-muted-foreground">
            {completedCount} / {rows.length} units
          </p>
        </div>

        <ul className="space-y-2.5">
          {rows.map(({ unit, rowState }) => {
            const score = state.unitScores[unit.id];
            const isLocked = rowState === "locked";
            const isCurrent = rowState === "in_progress";

            return (
              <li
                key={unit.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5 transition-colors duration-150 ${
                  isCurrent
                    ? "border-primary bg-primary-soft/20 ring-1 ring-primary/35"
                    : isLocked
                      ? "bg-surface/40 opacity-65"
                      : "bg-surface/70"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {rowState === "completed" && (
                    <CheckCircle2
                      className="size-5 shrink-0 text-brand-text"
                      aria-label="Completed"
                    />
                  )}
                  {rowState === "in_progress" && (
                    <PlayCircle
                      className="size-5 shrink-0 text-brand-text"
                      aria-label="In progress"
                    />
                  )}
                  {rowState === "available" && (
                    <span
                      className="size-5 shrink-0 rounded-full border-2 border-muted-foreground/40"
                      aria-label="Available"
                    />
                  )}
                  {rowState === "locked" && (
                    <Lock className="size-4 shrink-0 text-muted-foreground" aria-label="Locked" />
                  )}

                  <div className="min-w-0">
                    <p className="truncate font-medium">{unit.title}</p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {unit.skillFocus} · {unit.estimatedMin} min
                      {score !== undefined ? ` · ${score}%` : ""}
                      {isLocked ? " · Complete previous unit first" : ""}
                    </p>
                  </div>
                </div>

                {isLocked ? (
                  <span className="text-xs font-medium text-muted-foreground">Locked</span>
                ) : (
                  <Link
                    to="/path/unit/$unitId"
                    params={{ unitId: unit.id }}
                    className={`min-h-9 px-3.5 text-xs whitespace-nowrap ${
                      isCurrent ? "btn btn-primary" : "btn btn-secondary"
                    }`}
                  >
                    {isCurrent ? "Continue" : rowState === "completed" ? "Review" : "Start"}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
