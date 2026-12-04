import { lazy, Suspense, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/lib/app";
import {
  completeStageUnit,
  getStageById,
  getUnitById,
  learningPathQueryOptions,
  syncLearningPathCache,
  toggleArabicHints,
} from "@/services/learningPath";
import type { StageUnit } from "@/services/learningPath.schemas";
import { UnitPlayerSkeleton } from "./PathSkeletons";

const GrammarUnitView = lazy(() =>
  import("./UnitViewsCore").then((m) => ({ default: m.GrammarUnitView })),
);
const WordsUnitView = lazy(() =>
  import("./UnitViewsCore").then((m) => ({ default: m.WordsUnitView })),
);
const ListeningUnitView = lazy(() =>
  import("./UnitViewsCore").then((m) => ({ default: m.ListeningUnitView })),
);
const ShadowingUnitView = lazy(() =>
  import("./UnitViewsCore").then((m) => ({ default: m.ShadowingUnitView })),
);
const ListeningFinalUnitView = lazy(() =>
  import("./UnitViewsCore").then((m) => ({ default: m.ListeningFinalUnitView })),
);

const BlocksUnitView = lazy(() =>
  import("./UnitViewsPractice").then((m) => ({ default: m.BlocksUnitView })),
);
const ReadingUnitView = lazy(() =>
  import("./UnitViewsPractice").then((m) => ({ default: m.ReadingUnitView })),
);
const WritingUnitView = lazy(() =>
  import("./UnitViewsPractice").then((m) => ({ default: m.WritingUnitView })),
);
const WordFamilyUnitView = lazy(() =>
  import("./UnitViewsPractice").then((m) => ({ default: m.WordFamilyUnitView })),
);
const StageTestUnitView = lazy(() =>
  import("./UnitViewsPractice").then((m) => ({ default: m.StageTestUnitView })),
);
const FsrsReviewUnitView = lazy(() =>
  import("./UnitViewsPractice").then((m) => ({ default: m.FsrsReviewUnitView })),
);

export function StagePlayer({ unitId }: { unitId: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: state } = useQuery(learningPathQueryOptions());
  const [justCompleted, setJustCompleted] = useState<number | null>(null);

  if (!state) return <UnitPlayerSkeleton />;

  const isDailyFsrs = unitId === "daily-fsrs-review";
  const found = isDailyFsrs ? null : getUnitById(unitId);
  const stage = found?.stage ?? getStageById(state.activeStageId);

  const unit: StageUnit | null = isDailyFsrs
    ? {
        id: "daily-fsrs-review",
        stageId: stage?.id ?? "A1-1",
        orderIndex: -1,
        prerequisiteUnitIds: [],
        kind: "fsrs_review",
        priorityBucket: "due_review",
        skillFocus: "vocabulary",
        title: "Daily FSRS Due Review",
        estimatedMin: 10,
        completed: false,
        payload: {
          kind: "fsrs_review",
          itemTypes: ["word", "phrase", "block"],
          targetCount: state.fsrsCards.length,
        },
      }
    : (found?.unit ?? null);

  if (!unit || !stage) {
    return (
      <section className="surface-card space-y-4 p-6">
        <h1 className="text-xl font-semibold">Unit not found</h1>
        <p className="text-sm text-muted-foreground">
          This Learning Path unit could not be loaded in mock mode.
        </p>
        <Link to="/path" className="btn btn-primary min-h-10 px-4 text-sm">
          Back to Path
        </Link>
      </section>
    );
  }

  // Hide word_family for A1 stages per specification
  if (stage.level === "A1" && unit.kind === "word_family") {
    return (
      <section className="surface-card space-y-4 p-6">
        <h1 className="text-xl font-semibold">Word families unlock at A2</h1>
        <p className="text-sm text-muted-foreground">
          Affix drills (-able, -er, -ful, -less) start at level A2 and are hidden during A1.
        </p>
        <Link to="/path" className="btn btn-primary min-h-10 px-4 text-sm">
          Back to Path
        </Link>
      </section>
    );
  }

  const visibleUnits = stage.units.filter(
    (u) => !(stage.level === "A1" && u.kind === "word_family"),
  );
  const currentIdx = visibleUnits.findIndex((u) => u.id === unit.id);
  const nextUnit = isDailyFsrs
    ? (visibleUnits.find((u) => !state.completedUnitIds.includes(u.id)) ?? null)
    : currentIdx >= 0
      ? (visibleUnits[currentIdx + 1] ?? null)
      : null;

  function handleUnitComplete(scorePct?: number) {
    if (!unit) return;
    const nextState = completeStageUnit(unit.id, unit.estimatedMin, scorePct);
    syncLearningPathCache(qc, nextState);
    setJustCompleted(scorePct ?? 100);
  }

  function handleArabicToggle(checked: boolean) {
    const next = toggleArabicHints(checked);
    syncLearningPathCache(qc, next);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${stage.id} · ${unit.skillFocus} · ${unit.estimatedMin} min`}
        title={unit.title}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={state.showArabicHints}
                onCheckedChange={handleArabicToggle}
                aria-label="Show Arabic hints"
              />
              <span>Arabic hints</span>
            </label>
            <Link
              to="/path/stage/$stageId"
              params={{ stageId: stage.id }}
              className="btn btn-secondary min-h-10 px-4 text-sm"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Stage
            </Link>
          </div>
        }
      />

      {justCompleted !== null && (
        <div
          role="status"
          className="surface-card flex flex-wrap items-center justify-between gap-3 p-4"
        >
          <div className="flex items-center gap-2 text-sm font-medium">
            <CheckCircle2 className="size-5 text-brand-text" aria-hidden="true" />
            <span>Progress saved ({justCompleted}%). Remaining budget updated automatically.</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/path" className="btn btn-secondary min-h-9 px-3 text-xs">
              Back to Path
            </Link>
            {nextUnit && (
              <Button
                variant="unstyled"
                size="content"
                onClick={() => {
                  setJustCompleted(null);
                  void navigate({
                    to: "/path/unit/$unitId",
                    params: { unitId: nextUnit.id },
                  });
                }}
                className="btn btn-primary min-h-9 px-4 text-xs"
              >
                Next: {nextUnit.title}
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      )}

      <Suspense fallback={<UnitPlayerSkeleton />}>
        {unit.kind === "grammar_rule" && (
          <GrammarUnitView
            unit={unit}
            showArabicHints={state.showArabicHints}
            stageCode={stage.id}
            currentUnitText={`${stage.title}: ${unit.title}`}
            onComplete={handleUnitComplete}
          />
        )}
        {unit.kind === "personal_words" && (
          <WordsUnitView
            unit={unit}
            showArabicHints={state.showArabicHints}
            onComplete={handleUnitComplete}
          />
        )}
        {unit.kind === "listening_guided" && (
          <ListeningUnitView
            unit={unit}
            showArabicHints={state.showArabicHints}
            onComplete={handleUnitComplete}
          />
        )}
        {unit.kind === "shadowing" && (
          <ShadowingUnitView
            unit={unit}
            stageCode={stage.id}
            currentUnitText={`${stage.title}: ${unit.title}`}
            onComplete={handleUnitComplete}
          />
        )}
        {unit.kind === "listening_final" && (
          <ListeningFinalUnitView unit={unit} onComplete={handleUnitComplete} />
        )}
        {unit.kind === "blocks" && (
          <BlocksUnitView
            unit={unit}
            showArabicHints={state.showArabicHints}
            onComplete={handleUnitComplete}
          />
        )}
        {unit.kind === "reading" && (
          <ReadingUnitView
            unit={unit}
            showArabicHints={state.showArabicHints}
            onComplete={handleUnitComplete}
          />
        )}
        {unit.kind === "writing" && (
          <WritingUnitView
            unit={unit}
            showArabicHints={state.showArabicHints}
            stageCode={stage.id}
            currentUnitText={`${stage.title}: ${unit.title}`}
            onComplete={handleUnitComplete}
          />
        )}
        {unit.kind === "word_family" && (
          <WordFamilyUnitView unit={unit} onComplete={handleUnitComplete} />
        )}
        {unit.kind.startsWith("stage_test_") && (
          <StageTestUnitView unit={unit} onComplete={handleUnitComplete} />
        )}
        {unit.kind === "fsrs_review" && <FsrsReviewUnitView onComplete={handleUnitComplete} />}
      </Suspense>
    </div>
  );
}
