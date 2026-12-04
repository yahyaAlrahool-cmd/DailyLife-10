import { useEffect, useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  Headphones,
  Home,
  Layers,
  Lock,
  Map as MapIcon,
  MessageSquare,
  Mic,
  RotateCw,
  Scale,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Bar } from "@/lib/app";
import {
  buildLevelCatalog,
  PATH_LEVELS,
  resolvePlacedLevel,
  type StageGridTile,
  type StageIconKind,
} from "@/lib/path-catalog";
import {
  computeTodaySchedule,
  getLearningPathProfileSummary,
  getStageById,
  getStages,
  learningPathQueryOptions,
  setActiveStage,
  syncLearningPathCache,
  toggleArabicHints,
  updateDailyBudget,
} from "@/services/learningPath";
import type { PathLevel, SkillKey } from "@/services/learningPath.schemas";
import { getStageReviewStatus } from "@/lib/path/content-review";
import { DevPathPanel } from "./DevPathPanel";
import { PlacementInviteBanner } from "./PlacementInviteBanner";

const BUDGET_PRESETS = [30, 60, 90, 120, 180, 360] as const;

const SKILL_LABELS: Record<SkillKey, string> = {
  reading: "Reading",
  listening: "Listening",
  grammar: "Grammar",
  vocabulary: "Vocabulary",
  speaking: "Speaking",
  writing: "Writing",
};

const BAND_PROGRESS: Record<string, number> = {
  "pre-A1": 0.14,
  A1: 0.28,
  A2: 0.48,
  B1: 0.68,
  B2: 0.86,
  "B2+": 1,
};

function StageTileIcon({ kind, muted }: { kind: StageIconKind; muted?: boolean }) {
  const cls = `size-6 ${muted ? "text-muted-foreground" : "text-brand-text"}`;
  switch (kind) {
    case "requests":
      return <MessageSquare className={cls} aria-hidden="true" />;
    case "clock":
      return <Clock className={cls} aria-hidden="true" />;
    case "home":
      return <Home className={cls} aria-hidden="true" />;
    case "compass":
      return <Compass className={cls} aria-hidden="true" />;
    case "layers":
      return <Layers className={cls} aria-hidden="true" />;
    case "book":
      return <BookOpen className={cls} aria-hidden="true" />;
    case "briefcase":
      return <Briefcase className={cls} aria-hidden="true" />;
    case "map":
      return <MapIcon className={cls} aria-hidden="true" />;
    case "message":
      return <MessageSquare className={cls} aria-hidden="true" />;
    case "file":
      return <FileText className={cls} aria-hidden="true" />;
    case "wrench":
      return <Wrench className={cls} aria-hidden="true" />;
    case "mic":
      return <Mic className={cls} aria-hidden="true" />;
    case "scale":
      return <Scale className={cls} aria-hidden="true" />;
    case "sliders":
      return <SlidersHorizontal className={cls} aria-hidden="true" />;
    case "headphones":
      return <Headphones className={cls} aria-hidden="true" />;
    case "award":
      return <Award className={cls} aria-hidden="true" />;
  }
}

export function PathDashboard() {
  const qc = useQueryClient();
  const { data: state } = useQuery(learningPathQueryOptions());
  const placedLevel = state ? resolvePlacedLevel(state) : "A1";
  const [selectedLevel, setSelectedLevel] = useState<PathLevel>(placedLevel);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);

  useEffect(() => {
    setSelectedLevel(placedLevel);
  }, [placedLevel]);

  if (!state) return null;

  const stages = getStages();
  const activeStage = getStageById(state.activeStageId) ?? stages[0];
  const schedule = computeTodaySchedule(state);
  const profileSummary = getLearningPathProfileSummary(state);
  const levelCatalog = buildLevelCatalog(state, stages);
  const activeLevelData = levelCatalog.find((l) => l.level === selectedLevel) ?? levelCatalog[0];

  const nextScheduledUnit = schedule.todayPlan.find((item) => item.type === "unit");
  const fallbackIncompleteUnit = activeStage?.units.find(
    (u) =>
      !(activeStage.level === "A1" && u.kind === "word_family") &&
      !state.completedUnitIds.includes(u.id),
  );
  const continueUnit =
    nextScheduledUnit?.type === "unit" ? nextScheduledUnit.unit : fallbackIncompleteUnit;

  function handleBudgetChange(minutes: number) {
    const next = updateDailyBudget(minutes);
    syncLearningPathCache(qc, next);
  }

  function handleArabicToggle(checked: boolean) {
    const next = toggleArabicHints(checked);
    syncLearningPathCache(qc, next);
  }

  function handleSelectTile(tile: StageGridTile) {
    if (tile.state === "locked") {
      const msg = `Stage ${tile.numberLabel} (${tile.shortTitle}) is locked: ${tile.lockReason ?? "Complete previous stages first"}.`;
      setLockedNotice(msg);
      toast(msg);
      return;
    }
    setLockedNotice(null);
    const next = setActiveStage(tile.id);
    syncLearningPathCache(qc, next);
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const nextIdx = (idx + delta + PATH_LEVELS.length) % PATH_LEVELS.length;
    const target = PATH_LEVELS[nextIdx];
    if (target) {
      setSelectedLevel(target);
      setLockedNotice(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Learning Path</h1>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Switch
            checked={state.showArabicHints}
            onCheckedChange={handleArabicToggle}
            aria-label="Show Arabic hints"
          />
          <span>Arabic hints</span>
        </label>
      </div>

      {/* 1. Top Placement Card OR Compact Skill Profile */}
      {!state.placementAttempt ? (
        <PlacementInviteBanner />
      ) : (
        <section aria-label="Skill profile summary" className="surface-card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Placement profile</p>
              <p className="text-base font-semibold">
                Start at {state.placementAttempt.overallStartStage} · Focus:{" "}
                <span className="text-brand-text">
                  {SKILL_LABELS[state.placementAttempt.reinforcementSkill]}
                </span>
              </p>
            </div>
            <Link
              to="/placement"
              className="btn btn-secondary min-h-9 px-3 text-xs whitespace-nowrap"
            >
              Retake test
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
            {(Object.keys(SKILL_LABELS) as SkillKey[]).map((skill) => {
              const est = state.placementAttempt?.skillProfile[skill];
              return (
                <div key={skill} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{SKILL_LABELS[skill]}</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {est ? est.band : "—"}
                    </span>
                  </div>
                  <Bar value={est ? (BAND_PROGRESS[est.band] ?? 0.25) : 0} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Continue Strip (One Primary Action) */}
      <section
        aria-label="Continue learning"
        className="surface-card flex flex-col justify-between gap-4 border-primary/40 p-5 sm:flex-row sm:items-center"
      >
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-brand-text">
            {activeStage ? `${activeStage.id} · Up next` : "Current step"}
          </p>
          <h2 className="truncate text-lg font-semibold sm:text-xl">
            {continueUnit
              ? continueUnit.title
              : activeStage
                ? `${activeStage.title} completed`
                : "Ready to begin"}
          </h2>
          <p className="text-sm tabular-nums text-muted-foreground">
            {continueUnit
              ? `${continueUnit.estimatedMin} min · ${SKILL_LABELS[continueUnit.skillFocus]}`
              : "Review completed units or open the stage syllabus."}
          </p>
        </div>

        <div className="shrink-0">
          {continueUnit ? (
            <Link
              to="/path/unit/$unitId"
              params={{ unitId: continueUnit.id }}
              className="btn btn-primary min-h-12 w-full px-6 text-base whitespace-nowrap sm:w-auto"
            >
              Continue
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          ) : activeStage ? (
            <Link
              to="/path/stage/$stageId"
              params={{ stageId: activeStage.id }}
              className="btn btn-primary min-h-12 w-full px-6 text-base whitespace-nowrap sm:w-auto"
            >
              Review stage
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </section>

      {/* 3. Compact Daily-Time Control (30-360 min) */}
      <section aria-label="Daily study budget" className="surface-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold">Daily budget</span>
            <span className="font-mono font-semibold tabular-nums text-brand-text">
              {state.dailyBudgetMin} min/day
            </span>
            <span aria-hidden="true" className="text-muted-foreground">
              ·
            </span>
            <span className="tabular-nums text-muted-foreground">
              Stage completes in{" "}
              <strong className="text-foreground">{schedule.daysToCompleteStage}</strong>{" "}
              {schedule.daysToCompleteStage === 1 ? "day" : "days"}
            </span>
            {schedule.plannedBreakMin > 0 && (
              <>
                <span aria-hidden="true" className="text-muted-foreground">
                  ·
                </span>
                <span className="tabular-nums text-xs text-muted-foreground">
                  +{schedule.plannedBreakMin}m break on top
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-1">
            {BUDGET_PRESETS.map((mins) => (
              <Button
                key={mins}
                variant="unstyled"
                size="content"
                onClick={() => handleBudgetChange(mins)}
                className={`min-h-8 rounded-md border px-2.5 text-xs font-semibold tabular-nums transition-colors duration-150 ${
                  state.dailyBudgetMin === mins
                    ? "border-primary bg-primary-soft text-foreground"
                    : "text-muted-foreground hover:bg-surface"
                }`}
              >
                {mins}m
              </Button>
            ))}
          </div>
        </div>

        <Slider
          aria-label="Daily study budget in minutes"
          min={30}
          max={360}
          step={5}
          value={[state.dailyBudgetMin]}
          onValueChange={(vals) => {
            const first = vals[0];
            if (first !== undefined) handleBudgetChange(first);
          }}
        />
      </section>

      {/* 4. Levels A1-B2 Tabs + Numbered Stage Grid */}
      <section aria-label="CEFR levels and stages" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="CEFR levels"
            className="inline-flex flex-wrap gap-1.5 rounded-lg border bg-surface/60 p-1"
          >
            {levelCatalog.map((lvl, idx) => {
              const selected = lvl.level === selectedLevel;
              return (
                <button
                  key={lvl.level}
                  role="tab"
                  type="button"
                  id={`level-tab-${lvl.level}`}
                  aria-selected={selected}
                  aria-controls={`level-panel-${lvl.level}`}
                  aria-label={lvl.unlocked ? `Level ${lvl.label}` : `Level ${lvl.label} (Locked)`}
                  onClick={() => {
                    setSelectedLevel(lvl.level);
                    setLockedNotice(null);
                  }}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-4 text-sm font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-ring ${
                    selected
                      ? "bg-elevated text-foreground shadow-soft"
                      : lvl.unlocked
                        ? "text-muted-foreground hover:text-foreground"
                        : "text-muted-foreground/60 opacity-65 hover:opacity-85"
                  }`}
                >
                  <span>{lvl.label}</span>
                  {!lvl.unlocked && <Lock className="size-3.5 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          {activeLevelData && (
            <p className="text-sm text-muted-foreground">
              {activeLevelData.unlocked
                ? activeLevelData.subtitle
                : `${activeLevelData.subtitle} · Locked (${activeLevelData.lockReason})`}
            </p>
          )}
        </div>

        {lockedNotice && (
          <div
            role="status"
            className="rounded-lg border bg-surface px-4 py-3 text-sm text-muted-foreground"
          >
            {lockedNotice}
          </div>
        )}

        {activeLevelData && (
          <div
            role="tabpanel"
            id={`level-panel-${activeLevelData.level}`}
            aria-labelledby={`level-tab-${activeLevelData.level}`}
            className="grid grid-cols-2 gap-4 pt-3 sm:grid-cols-3 lg:grid-cols-4"
          >
            {activeLevelData.tiles.map((tile) => {
              const markerText = tile.isCurrent
                ? tile.isFirstTouch
                  ? "Get started"
                  : "Continue"
                : null;

              const showDraftBadge =
                import.meta.env.DEV === true &&
                tile.hasPlayableStage &&
                getStageReviewStatus(tile.id) !== "approved";

              const tileBody = (
                <div className="flex h-full flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-sm font-semibold tabular-nums text-muted-foreground">
                        {tile.numberLabel}
                      </span>
                      {showDraftBadge && (
                        <span className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                          Draft
                        </span>
                      )}
                    </div>
                    {tile.state === "locked" && (
                      <Lock className="size-4 text-muted-foreground" aria-label="Locked" />
                    )}
                    {tile.state === "completed" && (
                      <CheckCircle2 className="size-4 text-brand-text" aria-label="Completed" />
                    )}
                    {tile.state === "in_progress" && (
                      <span className="text-xs font-semibold text-brand-text">In progress</span>
                    )}
                    {tile.state === "available" && (
                      <span className="text-xs font-medium text-muted-foreground">Available</span>
                    )}
                  </div>

                  <div className="grid size-12 place-items-center rounded-lg border bg-background/60">
                    <StageTileIcon kind={tile.icon} muted={tile.state === "locked"} />
                  </div>

                  <div className="space-y-1 text-left">
                    <h3 className="font-semibold leading-snug">{tile.shortTitle}</h3>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {tile.state === "locked" && (tile.lockReason ?? "Locked")}
                      {tile.state === "completed" && `${tile.passPct ?? 100}% passed`}
                      {tile.state === "in_progress" &&
                        `${tile.completedUnits} / ${tile.totalUnits} units`}
                      {tile.state === "available" && `${tile.totalUnits} units · Open`}
                    </p>
                  </div>
                </div>
              );

              if (tile.state === "locked" || !tile.hasPlayableStage) {
                return (
                  <div key={tile.id} className="relative">
                    <button
                      type="button"
                      aria-disabled="true"
                      onClick={() => handleSelectTile(tile)}
                      className="surface-card block h-full w-full p-4 text-left opacity-60 transition-opacity duration-150 hover:opacity-80"
                    >
                      {tileBody}
                    </button>
                  </div>
                );
              }

              return (
                <div key={tile.id} className="relative">
                  {markerText && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-3.5 left-4 z-10 rounded-md bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground shadow-soft"
                    >
                      {markerText}
                    </div>
                  )}
                  <Link
                    to="/path/stage/$stageId"
                    params={{ stageId: tile.id }}
                    onClick={() => handleSelectTile(tile)}
                    className={`surface-card block h-full p-4 transition-colors duration-150 hover:bg-elevated ${
                      tile.state === "in_progress"
                        ? "border-primary ring-1 ring-primary/35"
                        : tile.state === "completed"
                          ? "border-primary/40"
                          : ""
                    }`}
                  >
                    {tileBody}
                  </Link>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick daily FSRS review link when cards are due */}
        {schedule.todayPlan.some((p) => p.type === "unit" && p.unit.kind === "fsrs_review") && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-surface/70 px-4 py-3 text-sm">
            <span className="flex items-center gap-2 text-muted-foreground">
              <RotateCw className="size-4 text-brand-text" aria-hidden="true" />
              Spaced review items due today
            </span>
            <Link
              to="/path/unit/$unitId"
              params={{ unitId: "daily-fsrs-review" }}
              className="text-sm font-semibold text-brand-text hover:underline"
            >
              Start FSRS review
            </Link>
          </div>
        )}
        {/* Stage-test skill profile & A1 progress */}
        {Object.keys(profileSummary.perSkillScores).length > 0 && (
          <section
            aria-label="A1 skill scores"
            className="surface-card space-y-3 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs text-muted-foreground">Stage test skill scores</p>
                <p className="text-sm font-semibold">
                  Passed A1 stages: {profileSummary.passedStageIds.length} / 8 · Focus:{" "}
                  <span className="text-brand-text">
                    {profileSummary.weakestSkills.map((s) => SKILL_LABELS[s]).join(", ")}
                  </span>
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
              {(Object.keys(SKILL_LABELS) as SkillKey[]).map((skill) => {
                const metric = profileSummary.perSkillScores[skill];
                return (
                  <div key={skill} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{SKILL_LABELS[skill]}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {metric ? `${metric.avgScorePct}%` : "—"}
                      </span>
                    </div>
                    <Bar value={metric ? metric.avgScorePct / 100 : 0} />
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </section>

      {import.meta.env.DEV && (
        <DevPathPanel
          state={state}
          continueUnit={continueUnit}
          onClearNotice={() => setLockedNotice(null)}
        />
      )}
    </div>
  );
}
