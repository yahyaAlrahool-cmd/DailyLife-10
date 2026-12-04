import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import type { StoryPart } from "@/lib/simple/schemas";
import { resolveMediaUrl } from "@/lib/simple/media-and-mock";
import {
  useSubtitleElapsed,
  useSubtitlePlayer,
  type SubtitlePlayerController,
} from "@/lib/simple/subtitle-player";
import { formatMmSs } from "@/lib/simple/session-timer";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";
import { StageColumns } from "@/components/simple/stage/StageColumns";
import { HelperDock } from "@/components/simple/stage/HelperDock";

interface StageStep1ListenProps {
  story: StoryPart;
  audioSpeed: 0.75 | 1 | 1.25;
  initialElapsedMs?: number;
  sessionPaused?: boolean;
  onChangeSpeed: (speed: 0.75 | 1 | 1.25) => void;
  onProgressReport?: (elapsedMs: number) => void;
  onCompleteStep: () => void;
}

const WAVE_HEIGHTS = [
  24, 42, 32, 60, 48, 72, 36, 64, 52, 84, 46, 68, 38, 76, 54, 62, 34, 70, 48, 56, 30, 62, 44, 50,
  28, 54, 38, 46, 26, 40,
];

function ListenWaveform({ controller }: { controller: SubtitlePlayerController }) {
  const { progressRatio } = useSubtitleElapsed(controller);
  return (
    <div
      className="mx-auto my-6 flex h-24 w-full max-w-2xl items-center justify-center gap-1.5 sm:h-28"
      aria-hidden="true"
    >
      {WAVE_HEIGHTS.map((h, i) => {
        const filled = i / WAVE_HEIGHTS.length <= progressRatio;
        return (
          <span
            key={i}
            className="w-2.5 rounded-full transition-colors duration-200 sm:w-3"
            style={{
              height: `${h}%`,
              backgroundColor: filled ? "var(--dh-green)" : "#332e30",
            }}
          />
        );
      })}
    </div>
  );
}

function ListenElapsedCounter({ controller }: { controller: SubtitlePlayerController }) {
  const { elapsedMs } = useSubtitleElapsed(controller);
  return (
    <span className="dh-simple-tabular text-base font-semibold text-[#a8a2a3] lg:text-lg">
      {formatMmSs(elapsedMs / 1000)}
    </span>
  );
}

function ListenDurationCounter({ controller }: { controller: SubtitlePlayerController }) {
  const { totalDurationSec } = useSubtitleElapsed(controller);
  return (
    <span className="dh-simple-tabular text-base font-semibold text-[#a8a2a3] lg:text-lg">
      {formatMmSs(totalDurationSec)}
    </span>
  );
}

function ListenSentenceProgressText({
  controller,
  totalSentences,
}: {
  controller: SubtitlePlayerController;
  totalSentences: number;
}) {
  const { activeIndex, elapsedMs, totalDurationSec } = useSubtitleElapsed(controller);
  return (
    <>
      Sentence {activeIndex + 1} of {totalSentences} · {formatMmSs(elapsedMs / 1000)} /{" "}
      {formatMmSs(totalDurationSec)}
    </>
  );
}

export function StageStep1Listen({
  story,
  audioSpeed,
  initialElapsedMs = 0,
  sessionPaused = false,
  onChangeSpeed,
  onProgressReport,
  onCompleteStep,
}: StageStep1ListenProps) {
  const [showSettings, setShowSettings] = useState(false);

  const initialSentenceIndex = useMemo(() => {
    if (initialElapsedMs <= 0 || story.sentences.length === 0) return 0;
    const avgMsPerWord = 1000 / (2.5 * audioSpeed);
    let cursor = 0;
    for (let i = 0; i < story.sentences.length; i += 1) {
      const s = story.sentences[i]!;
      const words = Math.max(1, s.text.trim().split(/\s+/).length);
      const dur = words * avgMsPerWord + 300;
      if (initialElapsedMs < cursor + dur) return i;
      cursor += dur;
    }
    return 0;
  }, [initialElapsedMs, story.sentences, audioSpeed]);

  const player = useSubtitlePlayer({
    sentences: story.sentences,
    audioUrl: story.audioUrl,
    explicitDurationSec: story.durationSec ?? null,
    rate: audioSpeed,
    initialIndex: initialSentenceIndex,
    paused: sessionPaused,
    trackElapsed: false,
    onAudioUnavailable: () => toast.info("Audio unavailable"),
  });

  const controllerRef = useRef(player.controller);
  controllerRef.current = player.controller;

  useEffect(() => {
    onProgressReport?.(Math.round(controllerRef.current.getTimeSnapshot().elapsedMs));
  }, [player.activeIndex, player.status]);

  useEffect(() => {
    return () => {
      onProgressReport?.(Math.round(controllerRef.current.getTimeSnapshot().elapsedMs));
    };
  }, []);

  const coverSrc = resolveMediaUrl(story.coverUrl ?? story.pages[0]?.imageUrl);
  const totalSentences = Math.max(1, player.timedSentences.length);
  const isPlaying = player.status === "playing";
  const footerCenterNode = useMemo(
    () => (
      <ListenSentenceProgressText controller={player.controller} totalSentences={totalSentences} />
    ),
    [player.controller, totalSentences],
  );

  useRegisterSessionFooter(
    {
      backDisabled: true,
      onBack: null,
      primaryLabel: "Start typing",
      onPrimary: () => {
        player.pause();
        onProgressReport?.(Math.round(player.controller.getTimeSnapshot().elapsedMs));
        onCompleteStep();
      },
      centerStatNode: footerCenterNode,
    },
    [footerCenterNode, onCompleteStep],
  );

  return (
    <StageColumns
      layout="cover-left"
      side={
        <div className="relative flex min-h-[160px] w-full flex-col justify-between overflow-hidden rounded-[24px] border border-[#2b2728] bg-[#164a41] p-5 lg:h-[clamp(300px,54vh,480px)] lg:p-6">
          {coverSrc ? (
            <>
              <img
                src={coverSrc}
                alt=""
                aria-hidden="true"
                width={640}
                height={480}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(15, 13, 14, 0.16), rgba(15, 13, 14, 0.88))",
                }}
              />
            </>
          ) : (
            <>
              <div className="mx-auto mt-4 size-16 rounded-full bg-[#ffb454]" aria-hidden="true" />
              <div className="-mx-6 -mb-6 h-28 rounded-t-full bg-[#217a65]/80" aria-hidden="true" />
            </>
          )}
          <div className="relative z-10 mt-auto space-y-1 pt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#2fd37a]">
              {story.level} · Part {story.partNumber}
            </p>
            <p className="text-xl font-extrabold text-[#f4f1f0] lg:text-2xl">{story.title}</p>
            <p className="text-xs text-[#a8a2a3]">{story.sentences.length} sentences</p>
          </div>
        </div>
      }
      main={
        <div
          className={`dh-fade-up flex h-full min-h-0 flex-col justify-between gap-3 ${
            showSettings ? "lg:pr-[372px]" : ""
          }`}
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full border border-[#2b2728] bg-[#1b1819] px-3.5 py-1.5 text-xs font-semibold text-[#a8a2a3]">
              Step A · Just listen
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => player.replay()}
                className="dh-simple-btn dh-simple-btn-surface min-h-[48px] px-4 text-sm"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className="dh-simple-btn dh-simple-btn-surface min-h-[48px] px-4 text-sm"
                aria-expanded={showSettings}
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                <span>Speed</span>
              </button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-2 pb-[4vh] text-center sm:px-6">
            <h2 className="text-3xl font-extrabold tracking-tight text-[#f4f1f0] lg:text-5xl">
              Listen to the whole story
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-[#a8a2a3] sm:text-base lg:text-lg">
              The text is hidden on purpose. Just listen.
            </p>

            {player.warning && (
              <p
                role="status"
                className="mx-auto mt-3 max-w-md rounded-xl border border-[#ffb454]/40 bg-[#ffb454]/10 px-3 py-2 text-xs text-[#ffb454]"
              >
                {player.warning}
              </p>
            )}

            <ListenWaveform controller={player.controller} />

            <div className="flex items-center justify-center gap-6">
              <ListenElapsedCounter controller={player.controller} />

              <button
                type="button"
                onClick={() => player.togglePlayPause()}
                aria-label={isPlaying ? "Pause audio" : "Play story audio"}
                aria-pressed={isPlaying}
                className={`flex size-20 items-center justify-center rounded-full bg-[#2fd37a] text-[#072213] shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.98] ${
                  isPlaying ? "dh-mic-pulse" : ""
                }`}
              >
                {isPlaying ? (
                  <Pause className="size-8 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="ml-0.5 size-8 fill-current" aria-hidden="true" />
                )}
              </button>

              <ListenDurationCounter controller={player.controller} />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {([0.75, 1, 1.25] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  data-active={audioSpeed === rate}
                  onClick={() => onChangeSpeed(rate)}
                  className="dh-simple-pill min-h-[44px] px-5 text-sm"
                >
                  {rate}x
                </button>
              ))}
              <span className="dh-simple-tabular rounded-full border border-[#2b2728] bg-[#1b1819] px-4 py-2 text-xs font-semibold text-[#f4f1f0]">
                {footerCenterNode}
              </span>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => player.replay()}
                className="dh-simple-btn dh-simple-btn-surface"
              >
                Listen again
              </button>
              <button
                type="button"
                onClick={() => {
                  player.pause();
                  onProgressReport?.(Math.round(player.controller.getTimeSnapshot().elapsedMs));
                  onCompleteStep();
                }}
                className="dh-simple-btn dh-simple-btn-primary"
              >
                Start typing
              </button>
            </div>
          </div>

          <HelperDock
            title="Listening settings"
            stepKey="step-1"
            open={showSettings}
            onOpenChange={setShowSettings}
          >
            <div className="space-y-2.5 text-xs">
              <p className="font-semibold text-[#a8a2a3]">Playback speed</p>
              <div className="flex gap-2">
                {([0.75, 1, 1.25] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    data-active={audioSpeed === rate}
                    onClick={() => onChangeSpeed(rate)}
                    className="dh-simple-pill min-h-[38px] px-3 text-xs"
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          </HelperDock>
        </div>
      }
    />
  );
}
