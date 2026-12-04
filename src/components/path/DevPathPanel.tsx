import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardCheck, RotateCcw, Unlock, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  completeStageUnit,
  resetMockLearningPath,
  syncLearningPathCache,
  unlockAllMockStages,
  updateDailyBudget,
  type LearningPathState,
} from "@/services/learningPath";
import type { StageUnit } from "@/services/learningPath.schemas";
import { SimpleDevControls } from "@/components/simple/SimpleDevControls";

type DevPathPanelProps = {
  state: LearningPathState;
  continueUnit: StageUnit | undefined;
  onClearNotice: () => void;
};

export function DevPathPanel({ state, continueUnit, onClearNotice }: DevPathPanelProps) {
  const qc = useQueryClient();
  const [minutesInput, setMinutesInput] = useState(() => String(state.dailyBudgetMin));
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setMinutesInput(String(state.dailyBudgetMin));
  }, [state.dailyBudgetMin]);

  if (!import.meta.env.DEV) return null;

  function handleResetMockProgress() {
    const next = resetMockLearningPath();
    syncLearningPathCache(qc, next);
    onClearNotice();
    setStatusMessage("Cleared dh-learning-path-mock-v1 and restored fresh mock progress.");
  }

  function handleUnlockAllStages() {
    const next = unlockAllMockStages();
    syncLearningPathCache(qc, next);
    onClearNotice();
    setStatusMessage("Unlocked all levels (A1–B2) and playable mock stages.");
  }

  function handleCompleteCurrentUnit() {
    if (!continueUnit) return;
    const score = continueUnit.kind.startsWith("stage_test_") ? 90 : undefined;
    const next = completeStageUnit(continueUnit.id, continueUnit.estimatedMin, score);
    syncLearningPathCache(qc, next);
    onClearNotice();
    setStatusMessage(`Completed "${continueUnit.title}".`);
  }

  function handleApplyMinutesOverride() {
    const parsed = Number(minutesInput);
    if (!Number.isFinite(parsed)) return;
    const next = updateDailyBudget(parsed);
    syncLearningPathCache(qc, next);
    setMinutesInput(String(next.dailyBudgetMin));
    setStatusMessage(`Daily minutes overridden to ${next.dailyBudgetMin} min/day.`);
  }

  return (
    <div className="space-y-3">
      <section
        aria-label="DEV ONLY mock controls"
        className="surface-card space-y-3 border-dashed border-primary/50 bg-surface/60 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="size-4 text-brand-text" aria-hidden="true" />
            <span className="font-mono text-xs font-semibold uppercase tracking-wide text-brand-text">
              DEV ONLY · Local Mock Controls
            </span>
          </div>
          <span className="font-mono text-xs text-muted-foreground">
            {state.completedUnitIds.length} units done · {state.minutesStudiedToday}m today
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleResetMockProgress}
            className="min-h-9 gap-1.5 text-xs"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset mock progress
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleUnlockAllStages}
            disabled={state.devUnlockAllStages}
            className="min-h-9 gap-1.5 text-xs"
          >
            <Unlock className="size-3.5" aria-hidden="true" />
            {state.devUnlockAllStages ? "All stages unlocked" : "Unlock all stages"}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleCompleteCurrentUnit}
            disabled={!continueUnit}
            className="min-h-9 gap-1.5 text-xs"
          >
            <Check className="size-3.5" aria-hidden="true" />
            Complete current unit
          </Button>

          <Link
            to="/dev/review"
            className="btn btn-outline min-h-9 gap-1.5 px-3 text-xs"
          >
            <ClipboardCheck className="size-3.5" aria-hidden="true" />
            Content Review
          </Link>

          <div className="flex items-center gap-1.5 sm:ml-auto">
            <label
              htmlFor="dev-daily-minutes-override"
              className="text-xs font-medium text-muted-foreground"
            >
              Daily minutes override
            </label>
            <input
              id="dev-daily-minutes-override"
              type="number"
              min={30}
              max={360}
              step={5}
              value={minutesInput}
              onChange={(e) => setMinutesInput(e.target.value)}
              className="field min-h-9 w-20 px-2 py-1 font-mono text-xs tabular-nums"
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={handleApplyMinutesOverride}
              className="min-h-9 text-xs"
            >
              Apply
            </Button>
          </div>
        </div>

        {statusMessage && (
          <p role="status" className="text-xs text-muted-foreground">
            {statusMessage}
          </p>
        )}
      </section>

      <SimpleDevControls />
    </div>
  );
}
