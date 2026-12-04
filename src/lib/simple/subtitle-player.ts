import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { StorySentence } from "@/lib/simple/schemas";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { resolveMediaUrl } from "@/lib/simple/media-and-mock";
import { logPerfEvent } from "@/lib/simple/perf-logger";
import {
  PAUSE_BETWEEN_SENTENCES_MS,
  estimateSentenceDurationMs,
  estimateTtsTimeline,
  findSentenceIndexAtMs,
  resolveSentenceTimings,
  type TimedSentence,
} from "@/lib/simple/subtitle-timing";

export type SubtitlePlaybackStatus = "idle" | "playing" | "paused" | "finished";

export interface SubtitleAudioLike {
  src: string;
  playbackRate: number;
  currentTime: number;
  duration: number;
  play: () => Promise<void>;
  pause: () => void;
  addEventListener: (type: string, cb: () => void) => void;
  removeEventListener: (type: string, cb: () => void) => void;
}

export interface SubtitleUtteranceLike {
  text: string;
  lang: string;
  rate: number;
  voice?: SpeechSynthesisVoice | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((evt?: { error?: string }) => void) | null;
}

export interface SubtitleSpeechSynthesisLike {
  speak: (utterance: SubtitleUtteranceLike) => void;
  cancel: () => void;
  speaking?: boolean;
  pending?: boolean;
  paused?: boolean;
  pause?: () => void;
  resume?: () => void;
  getVoices?: () => SpeechSynthesisVoice[];
}

export interface SubtitlePlayerSnapshot {
  status: SubtitlePlaybackStatus;
  activeIndex: number;
  elapsedMs: number;
  totalMs: number;
  totalDurationSec: number;
  progressRatio: number;
  timedSentences: TimedSentence[];
  warning: string | null;
  usingRealAudio: boolean;
  audioUnavailable: boolean;
}

export interface SubtitleTimeSnapshot {
  activeIndex: number;
  elapsedMs: number;
  totalMs: number;
  totalDurationSec: number;
  progressRatio: number;
}

export interface PlaybackTelemetrySnapshot {
  status: SubtitlePlaybackStatus;
  elapsedMs: number;
  totalMs: number;
  rate: number;
  activeIndex: number;
  sentenceCount: number;
}

type TelemetryListener = (snap: PlaybackTelemetrySnapshot | null) => void;
const telemetryListeners = new Set<TelemetryListener>();
let latestTelemetry: PlaybackTelemetrySnapshot | null = null;

function publishTelemetry(snap: PlaybackTelemetrySnapshot | null): void {
  latestTelemetry = snap;
  telemetryListeners.forEach((cb) => cb(snap));
}

export function subscribeSubtitleTelemetry(listener: TelemetryListener): () => void {
  telemetryListeners.add(listener);
  listener(latestTelemetry);
  return () => {
    telemetryListeners.delete(listener);
  };
}

export interface SubtitlePlayerOptions {
  sentences: readonly StorySentence[];
  audioUrl: string | null;
  explicitDurationSec?: number | null;
  rate?: number;
  initialIndex?: number;
  now?: () => number;
  createAudio?: (url: string) => SubtitleAudioLike;
  getSpeechSynthesis?: () => SubtitleSpeechSynthesisLike | null;
  createUtterance?: (text: string) => SubtitleUtteranceLike;
  onSentenceChange?: (index: number, total: number) => void;
  onAudioUnavailable?: (reason: string) => void;
}

function clampIndex(idx: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.floor(idx)));
}

function defaultPerfNow(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

export class SubtitlePlayerController {
  private sentences: readonly StorySentence[];
  private audioUrl: string | null;
  private explicitDurationSec: number | null;
  private rate: number;
  private status: SubtitlePlaybackStatus = "idle";
  private activeIndex: number;
  private settledElapsedMs = 0;
  private elapsedMs = 0;
  private audioDurationSec: number | null = null;
  private measuredMsByIdx: Record<number, number> = {};
  private warning: string | null = null;
  private usingRealAudio = false;
  private usingSilentFallback = false;
  private audioUnavailable = false;
  private singleSentenceOnly = false;
  private hasPendingUtterance = false;

  private audioEl: SubtitleAudioLike | null = null;
  private audioCleanup: (() => void) | null = null;
  private pauseGapTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private startWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private silentAdvanceTimer: ReturnType<typeof setTimeout> | null = null;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private activeUtteranceStartMs: number | null = null;
  private gapStartMs: number | null = null;
  private runToken = 0;
  private destroyed = false;

  private readonly now: () => number;
  private readonly createAudio: (url: string) => SubtitleAudioLike;
  private readonly getSpeechSynthesis: () => SubtitleSpeechSynthesisLike | null;
  private readonly createUtterance: (text: string) => SubtitleUtteranceLike;
  private readonly onSentenceChange?: (index: number, total: number) => void;
  private readonly onAudioUnavailable?: (reason: string) => void;
  private listeners = new Set<() => void>();
  private structuralListeners = new Set<() => void>();
  private timeListeners = new Set<() => void>();
  private cachedStructuralSnapshot: SubtitlePlayerSnapshot | null = null;
  private cachedTimeSnapshot: SubtitleTimeSnapshot | null = null;

  constructor(options: SubtitlePlayerOptions) {
    this.sentences = options.sentences;
    this.audioUrl = resolveMediaUrl(options.audioUrl);
    this.explicitDurationSec = options.explicitDurationSec ?? null;
    this.rate = options.rate ?? 1;
    this.activeIndex = clampIndex(options.initialIndex ?? 0, this.sentences.length);
    this.now = options.now ?? defaultPerfNow;
    this.createAudio =
      options.createAudio ?? ((url) => new Audio(url) as unknown as SubtitleAudioLike);
    this.getSpeechSynthesis =
      options.getSpeechSynthesis ??
      (() =>
        typeof window !== "undefined" && "speechSynthesis" in window
          ? (window.speechSynthesis as unknown as SubtitleSpeechSynthesisLike)
          : null);
    this.createUtterance =
      options.createUtterance ??
      ((text) => new SpeechSynthesisUtterance(text) as unknown as SubtitleUtteranceLike);
    if (options.onSentenceChange) {
      this.onSentenceChange = options.onSentenceChange;
    }
    if (options.onAudioUnavailable) {
      this.onAudioUnavailable = options.onAudioUnavailable;
    }

    const initialTimeline = this.computeBaseTimeline();
    const initialMs = initialTimeline.timed[this.activeIndex]?.resolvedStartMs ?? 0;
    this.settledElapsedMs = initialMs;
    this.elapsedMs = initialMs;

    if (this.audioUrl && typeof window !== "undefined") {
      this.initAudioElement(this.audioUrl);
    }
    // Pre-warm voice lookup without calling speak/cancel
    audioManager.getPreferredVoice();
  }

  revive(): void {
    if (!this.destroyed) return;
    this.destroyed = false;
    this.runToken += 1;
    if (this.audioUrl && !this.audioEl && typeof window !== "undefined") {
      this.initAudioElement(this.audioUrl);
    }
  }

  private initAudioElement(url: string): void {
    try {
      const el = this.createAudio(url);
      this.audioEl = el;
      this.usingRealAudio = true;

      const onMetadata = () => {
        if (this.destroyed) return;
        if (Number.isFinite(el.duration) && el.duration > 0) {
          this.audioDurationSec = el.duration;
          this.emit();
        }
      };

      const onTimeUpdate = () => {
        if (this.destroyed || this.status !== "playing") return;
        const ms = Math.max(0, Math.round(el.currentTime * 1000));
        this.settledElapsedMs = ms;
        this.elapsedMs = ms;
        const { timed } = this.computeTimeline();
        const nextIdx = clampIndex(findSentenceIndexAtMs(timed, ms), this.sentences.length);
        if (nextIdx !== this.activeIndex) {
          this.activeIndex = nextIdx;
          this.onSentenceChange?.(nextIdx, this.sentences.length);
        }
        this.emit();
      };

      const onEnded = () => {
        if (this.destroyed) return;
        const { totalMs } = this.computeTimeline();
        this.status = "finished";
        this.activeIndex = clampIndex(this.sentences.length - 1, this.sentences.length);
        this.settledElapsedMs = totalMs;
        this.elapsedMs = totalMs;
        this.emit();
      };

      const onError = () => {
        if (this.destroyed) return;
        this.teardownAudio();
        this.usingRealAudio = false;
        this.warning = "Audio file unavailable — using browser voice.";
        if (this.status === "playing") {
          this.speakSentenceAt(this.activeIndex, this.runToken);
        } else {
          this.emit();
        }
      };

      el.addEventListener("loadedmetadata", onMetadata);
      el.addEventListener("timeupdate", onTimeUpdate);
      el.addEventListener("ended", onEnded);
      el.addEventListener("error", onError);

      this.audioCleanup = () => {
        el.removeEventListener("loadedmetadata", onMetadata);
        el.removeEventListener("timeupdate", onTimeUpdate);
        el.removeEventListener("ended", onEnded);
        el.removeEventListener("error", onError);
      };
    } catch {
      this.usingRealAudio = false;
      this.audioEl = null;
    }
  }

  private teardownAudio(): void {
    if (this.audioCleanup) {
      this.audioCleanup();
      this.audioCleanup = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
      } catch {
        // ignore
      }
      this.audioEl = null;
    }
  }

  private computeLiveElapsedMs(): number {
    if (this.usingRealAudio && this.audioEl) {
      return Math.max(0, Math.round(this.audioEl.currentTime * 1000));
    }
    if (this.status !== "playing") {
      return Math.max(0, Math.round(this.elapsedMs));
    }
    const delta =
      this.activeUtteranceStartMs !== null
        ? Math.max(0, this.now() - this.activeUtteranceStartMs)
        : this.gapStartMs !== null
          ? Math.max(0, this.now() - this.gapStartMs)
          : 0;
    return Math.max(0, Math.round(this.settledElapsedMs + delta));
  }

  private computeBaseTimeline(): {
    timed: TimedSentence[];
    totalMs: number;
    totalDurationSec: number;
  } {
    if (this.usingRealAudio) {
      const realDuration = this.audioDurationSec ?? this.explicitDurationSec;
      if (realDuration && realDuration > 0) {
        const timed = resolveSentenceTimings(this.sentences, realDuration);
        const lastEnd = timed.at(-1)?.resolvedEndMs ?? Math.round(realDuration * 1000);
        return {
          timed,
          totalMs: lastEnd,
          totalDurationSec: Math.max(1, Math.round(lastEnd / 1000)),
        };
      }
    }
    return estimateTtsTimeline(this.sentences, this.rate, this.measuredMsByIdx);
  }

  private computeTimeline(): {
    timed: TimedSentence[];
    totalMs: number;
    totalDurationSec: number;
    elapsedMs: number;
  } {
    const base = this.computeBaseTimeline();
    const currentElapsed = this.computeLiveElapsedMs();

    if (this.usingRealAudio) {
      const clampedElapsed = Math.min(base.totalMs, currentElapsed);
      return {
        ...base,
        elapsedMs: clampedElapsed,
      };
    }

    const safeIdx = clampIndex(this.activeIndex, this.sentences.length);
    let remainingAfterActiveMs = 0;
    for (let i = safeIdx + 1; i < this.sentences.length; i++) {
      remainingAfterActiveMs += estimateSentenceDurationMs(this.sentences[i]!.text, this.rate);
    }

    const totalMs =
      this.status === "finished"
        ? Math.max(1000, currentElapsed)
        : Math.max(base.totalMs, currentElapsed + remainingAfterActiveMs);

    return {
      timed: base.timed,
      totalMs,
      totalDurationSec: Math.max(1, Math.round(totalMs / 1000)),
      elapsedMs: Math.min(totalMs, currentElapsed),
    };
  }

  getSnapshot(): SubtitlePlayerSnapshot {
    const { timed, totalMs, totalDurationSec, elapsedMs } = this.computeTimeline();
    const progressRatio = totalMs > 0 ? Math.min(1, Math.max(0, elapsedMs / totalMs)) : 0;
    return {
      status: this.status,
      activeIndex: clampIndex(this.activeIndex, this.sentences.length),
      elapsedMs,
      totalMs,
      totalDurationSec,
      progressRatio,
      timedSentences: timed,
      warning: this.warning,
      usingRealAudio: this.usingRealAudio,
      audioUnavailable: this.audioUnavailable,
    };
  }

  getStructuralSnapshot = (): SubtitlePlayerSnapshot => {
    const next = this.getSnapshot();
    const prev = this.cachedStructuralSnapshot;
    if (
      prev &&
      prev.status === next.status &&
      prev.activeIndex === next.activeIndex &&
      prev.warning === next.warning &&
      prev.usingRealAudio === next.usingRealAudio &&
      prev.audioUnavailable === next.audioUnavailable &&
      prev.totalDurationSec === next.totalDurationSec &&
      prev.timedSentences.length === next.timedSentences.length
    ) {
      return prev;
    }
    this.cachedStructuralSnapshot = next;
    return next;
  };

  getTimeSnapshot = (): SubtitleTimeSnapshot => {
    if (this.cachedTimeSnapshot) {
      return this.cachedTimeSnapshot;
    }
    const { totalMs, totalDurationSec, elapsedMs } = this.computeTimeline();
    const activeIndex = clampIndex(this.activeIndex, this.sentences.length);
    const progressRatio = totalMs > 0 ? Math.min(1, Math.max(0, elapsedMs / totalMs)) : 0;
    const next: SubtitleTimeSnapshot = {
      activeIndex,
      elapsedMs,
      totalMs,
      totalDurationSec,
      progressRatio,
    };
    this.cachedTimeSnapshot = next;
    return next;
  };

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeStructural = (listener: () => void): (() => void) => {
    this.structuralListeners.add(listener);
    return () => {
      this.structuralListeners.delete(listener);
    };
  };

  subscribeTime = (listener: () => void): (() => void) => {
    this.timeListeners.add(listener);
    return () => {
      this.timeListeners.delete(listener);
    };
  };

  private emit(): void {
    const { elapsedMs, totalMs } = this.computeTimeline();
    publishTelemetry({
      status: this.status,
      elapsedMs,
      totalMs,
      rate: this.rate,
      activeIndex: clampIndex(this.activeIndex, this.sentences.length),
      sentenceCount: this.sentences.length,
    });
    if (this.structuralListeners.size > 0) {
      const prevStructural = this.cachedStructuralSnapshot;
      const nextStructural = this.getStructuralSnapshot();
      if (nextStructural !== prevStructural) {
        this.structuralListeners.forEach((cb) => cb());
      }
    }
    this.cachedTimeSnapshot = null;
    if (this.timeListeners.size > 0) {
      this.timeListeners.forEach((cb) => cb());
    }
    this.listeners.forEach((cb) => cb());
  }

  private clearSpeechTimers(): void {
    if (this.pauseGapTimer !== null) {
      clearTimeout(this.pauseGapTimer);
      this.pauseGapTimer = null;
    }
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.startWatchdogTimer !== null) {
      clearTimeout(this.startWatchdogTimer);
      this.startWatchdogTimer = null;
    }
    if (this.silentAdvanceTimer !== null) {
      clearTimeout(this.silentAdvanceTimer);
      this.silentAdvanceTimer = null;
    }
    if (this.keepAliveTimer !== null) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
    this.activeUtteranceStartMs = null;
    this.gapStartMs = null;
  }

  private cancelSpeech(): void {
    this.clearSpeechTimers();
    const synth = this.getSpeechSynthesis();
    const shouldCancel =
      this.hasPendingUtterance || Boolean(synth && (synth.speaking || synth.pending));
    this.hasPendingUtterance = false;
    if (synth && shouldCancel) {
      try {
        synth.cancel();
        audioManager.reportDiagnostics({ speaking: false, lastUtteranceEvent: "canceled" });
      } catch {
        // ignore
      }
    }
  }

  setRate(nextRate: number): void {
    if (this.rate === nextRate) return;
    this.rate = nextRate;
    if (this.audioEl) {
      this.audioEl.playbackRate = nextRate;
    }
    if (this.status === "playing" && !this.usingRealAudio && !this.destroyed) {
      // Restart the current sentence from its beginning at the new rate, keeping index
      this.runToken += 1;
      const token = this.runToken;
      this.cancelSpeech();
      this.elapsedMs = Math.round(this.settledElapsedMs);
      this.emit();
      this.speakSentenceAt(this.activeIndex, token);
      return;
    }
    this.emit();
  }

  play(fromIndex?: number, singleSentence = false): void {
    if (this.destroyed || this.sentences.length === 0) return;

    audioManager.stop();
    this.warning = null;
    this.usingSilentFallback = false;
    this.audioUnavailable = false;
    this.singleSentenceOnly = singleSentence;

    const wasFinished = this.status === "finished";
    if (fromIndex !== undefined) {
      this.activeIndex = clampIndex(fromIndex, this.sentences.length);
      const { timed } = this.computeBaseTimeline();
      const targetStartMs = timed[this.activeIndex]?.resolvedStartMs ?? 0;
      this.settledElapsedMs = targetStartMs;
      this.elapsedMs = targetStartMs;
    } else if (wasFinished) {
      this.activeIndex = 0;
      this.measuredMsByIdx = {};
      this.settledElapsedMs = 0;
      this.elapsedMs = 0;
    } else if (this.status === "idle") {
      const { timed } = this.computeBaseTimeline();
      const targetStartMs = timed[this.activeIndex]?.resolvedStartMs ?? 0;
      this.settledElapsedMs = targetStartMs;
      this.elapsedMs = targetStartMs;
    } else if (this.status === "paused") {
      this.settledElapsedMs = this.elapsedMs;
    }

    this.status = "playing";
    this.runToken += 1;
    const token = this.runToken;
    this.onSentenceChange?.(this.activeIndex, this.sentences.length);
    this.emit();

    if (this.usingRealAudio && this.audioEl) {
      this.audioEl.playbackRate = this.rate;
      this.audioEl.currentTime = this.settledElapsedMs / 1000;
      void this.audioEl.play().catch(() => {
        if (this.destroyed || token !== this.runToken) return;
        this.teardownAudio();
        this.usingRealAudio = false;
        this.warning = "Browser voice fallback active.";
        this.speakSentenceAt(this.activeIndex, token);
      });
      return;
    }

    this.speakSentenceAt(this.activeIndex, token);
  }

  playSingleSentence(index?: number): void {
    const target = index !== undefined ? index : this.activeIndex;
    this.play(target, true);
  }

  replay(): void {
    this.measuredMsByIdx = {};
    this.settledElapsedMs = 0;
    this.elapsedMs = 0;
    this.play(0, false);
  }

  pause(): void {
    if (this.destroyed || this.status !== "playing") return;
    const captured = this.computeLiveElapsedMs();
    this.runToken += 1;
    this.singleSentenceOnly = false;
    this.cancelSpeech();
    if (this.audioEl) {
      try {
        this.audioEl.pause();
      } catch {
        // ignore
      }
    }
    this.settledElapsedMs = captured;
    this.elapsedMs = captured;
    this.status = "paused";
    this.emit();
  }

  togglePlayPause(): void {
    if (this.status === "playing") {
      this.pause();
    } else {
      this.play();
    }
  }

  jumpToSentence(index: number): void {
    if (this.destroyed || this.sentences.length === 0) return;
    const nextIdx = clampIndex(index, this.sentences.length);
    const wasPlaying = this.status === "playing";
    this.runToken += 1;
    this.singleSentenceOnly = false;
    this.cancelSpeech();

    this.activeIndex = nextIdx;
    const { timed } = this.computeBaseTimeline();
    const startMs = timed[nextIdx]?.resolvedStartMs ?? 0;
    this.settledElapsedMs = startMs;
    this.elapsedMs = startMs;
    this.onSentenceChange?.(nextIdx, this.sentences.length);

    if (wasPlaying) {
      this.play(nextIdx);
      return;
    }

    if (this.usingRealAudio && this.audioEl) {
      this.audioEl.currentTime = startMs / 1000;
    }
    if (this.status === "finished") {
      this.status = "paused";
    }
    this.emit();
  }

  private activateSilentFallback(reason: string, idx: number, token: number): void {
    if (this.destroyed || token !== this.runToken || this.status !== "playing") return;
    logPerfEvent("subtitle:fallback", `${reason} @ sentence ${idx + 1}`);
    const firstActivation = !this.audioUnavailable;
    this.usingSilentFallback = true;
    this.audioUnavailable = true;
    this.warning = "Audio unavailable — following silent timer.";
    audioManager.reportDiagnostics({
      speaking: false,
      lastUtteranceEvent: "silent-fallback",
      lastUtteranceError: reason,
    });
    if (firstActivation) {
      this.onAudioUnavailable?.(reason);
    }
    this.emit();
    this.runSilentSentence(idx, token);
  }

  private runSilentSentence(idx: number, token: number): void {
    if (this.destroyed || token !== this.runToken || this.status !== "playing") return;
    const sentence = this.sentences[idx];
    if (!sentence) {
      this.elapsedMs = Math.round(this.settledElapsedMs);
      this.status = "finished";
      this.emit();
      return;
    }

    this.clearSpeechTimers();
    this.activeUtteranceStartMs = this.now();

    const durationMs = this.singleSentenceOnly
      ? Math.max(
          800,
          estimateSentenceDurationMs(sentence.text, this.rate) - PAUSE_BETWEEN_SENTENCES_MS,
        )
      : estimateSentenceDurationMs(sentence.text, this.rate);

    this.tickTimer = setInterval(() => {
      if (this.destroyed || token !== this.runToken || this.activeUtteranceStartMs === null) {
        return;
      }
      const delta = Math.max(0, this.now() - this.activeUtteranceStartMs);
      this.elapsedMs = Math.round(this.settledElapsedMs + delta);
      this.emit();
    }, 100);

    this.silentAdvanceTimer = setTimeout(() => {
      if (this.destroyed || token !== this.runToken || this.status !== "playing") return;
      const startMs = this.activeUtteranceStartMs;
      const elapsedForLine = startMs !== null ? Math.max(0, this.now() - startMs) : durationMs;
      this.clearSpeechTimers();
      this.settledElapsedMs += elapsedForLine;
      this.elapsedMs = Math.round(this.settledElapsedMs);
      this.measuredMsByIdx[idx] = Math.max(300, Math.round(elapsedForLine));

      if (this.singleSentenceOnly) {
        this.singleSentenceOnly = false;
        this.status = "paused";
        this.emit();
        return;
      }

      if (idx >= this.sentences.length - 1) {
        this.status = "finished";
        this.activeIndex = clampIndex(this.sentences.length - 1, this.sentences.length);
        this.emit();
        return;
      }

      const nextIdx = clampIndex(idx + 1, this.sentences.length);
      this.activeIndex = nextIdx;
      this.onSentenceChange?.(nextIdx, this.sentences.length);
      this.emit();
      this.runSilentSentence(nextIdx, token);
    }, durationMs);
  }

  private speakSentenceAt(idx: number, token: number): void {
    if (this.destroyed || token !== this.runToken || this.status !== "playing") return;
    if (this.usingSilentFallback) {
      this.runSilentSentence(idx, token);
      return;
    }
    const sentence = this.sentences[idx];
    if (!sentence) {
      this.elapsedMs = Math.round(this.settledElapsedMs);
      this.status = "finished";
      this.emit();
      return;
    }

    const synth = this.getSpeechSynthesis();
    if (!synth) {
      this.activateSilentFallback("SpeechSynthesis unavailable", idx, token);
      return;
    }

    if (this.hasPendingUtterance || synth.speaking || synth.pending) {
      this.cancelSpeech();
    } else {
      this.clearSpeechTimers();
    }

    const utterance = this.createUtterance(sentence.text);
    const preferredVoice = audioManager.getPreferredVoice();
    if (preferredVoice) {
      try {
        utterance.voice = preferredVoice;
      } catch {
        // ignore mocked utterances without writable voice
      }
      utterance.lang = preferredVoice.lang || "en-US";
    } else {
      utterance.lang = "en-US";
    }
    utterance.rate = this.rate;

    // Watchdog in case Chrome silently drops onstart (e.g. 0 OS voices or autoplay block)
    this.startWatchdogTimer = setTimeout(() => {
      if (this.destroyed || token !== this.runToken || this.status !== "playing") return;
      if (this.activeUtteranceStartMs !== null) return;
      logPerfEvent("subtitle:watchdog", `onstart timeout @ sentence ${idx + 1}`, 850);
      this.hasPendingUtterance = false;
      try {
        synth.cancel();
      } catch {
        // ignore
      }
      this.activateSilentFallback("onstart timeout", idx, token);
    }, 850);

    utterance.onstart = () => {
      if (this.destroyed || token !== this.runToken || this.status !== "playing") return;
      if (this.startWatchdogTimer !== null) {
        clearTimeout(this.startWatchdogTimer);
        this.startWatchdogTimer = null;
      }
      audioManager.reportDiagnostics({
        speaking: true,
        lastUtteranceEvent: "onstart",
        lastUtteranceError: null,
      });
      this.activeUtteranceStartMs = this.now();
      this.clearTickOnly();
      this.tickTimer = setInterval(() => {
        if (this.destroyed || token !== this.runToken || this.activeUtteranceStartMs === null) {
          return;
        }
        const delta = Math.max(0, this.now() - this.activeUtteranceStartMs);
        this.elapsedMs = Math.round(this.settledElapsedMs + delta);
        this.emit();
      }, 100);

      if (this.keepAliveTimer === null && synth.pause && synth.resume) {
        this.keepAliveTimer = setInterval(() => {
          if (this.destroyed || token !== this.runToken) return;
          try {
            if (synth.speaking && !synth.paused) {
              synth.pause?.();
              synth.resume?.();
            }
          } catch {
            // ignore
          }
        }, 10_000);
      }
    };

    const finishSentence = (wasError: boolean, errorCode?: string) => {
      if (this.destroyed || token !== this.runToken || this.status !== "playing") return;
      const utteranceStart = this.activeUtteranceStartMs;
      this.hasPendingUtterance = false;
      this.clearSpeechTimers();

      if (wasError) {
        this.elapsedMs = this.computeLiveElapsedMs();
        this.settledElapsedMs = this.elapsedMs;
        this.activateSilentFallback(errorCode ?? "synthesis-error", idx, token);
        return;
      }

      const spokenMs = utteranceStart !== null ? Math.max(0, this.now() - utteranceStart) : 0;
      this.settledElapsedMs += spokenMs;
      this.elapsedMs = Math.round(this.settledElapsedMs);

      const gapToRecord = this.singleSentenceOnly ? 0 : PAUSE_BETWEEN_SENTENCES_MS;
      if (utteranceStart !== null) {
        this.measuredMsByIdx[idx] = Math.max(300, Math.round(spokenMs + gapToRecord));
      }

      if (this.singleSentenceOnly) {
        this.singleSentenceOnly = false;
        this.status = "paused";
        this.emit();
        return;
      }

      if (idx >= this.sentences.length - 1) {
        this.status = "finished";
        this.activeIndex = clampIndex(this.sentences.length - 1, this.sentences.length);
        this.emit();
        return;
      }

      this.gapStartMs = this.now();
      this.pauseGapTimer = setTimeout(() => {
        if (this.destroyed || token !== this.runToken || this.status !== "playing") return;
        const actualGap =
          this.gapStartMs !== null
            ? Math.max(0, this.now() - this.gapStartMs)
            : PAUSE_BETWEEN_SENTENCES_MS;
        this.gapStartMs = null;
        this.settledElapsedMs += actualGap;
        this.elapsedMs = Math.round(this.settledElapsedMs);

        const nextIdx = clampIndex(idx + 1, this.sentences.length);
        this.activeIndex = nextIdx;
        this.onSentenceChange?.(nextIdx, this.sentences.length);
        this.emit();
        this.speakSentenceAt(nextIdx, token);
      }, PAUSE_BETWEEN_SENTENCES_MS);
    };

    utterance.onend = () => {
      if (this.destroyed || token !== this.runToken) return;
      audioManager.reportDiagnostics({ speaking: false, lastUtteranceEvent: "onend" });
      finishSentence(false);
    };
    utterance.onerror = (evt) => {
      if (this.destroyed || token !== this.runToken) return;
      const code = evt?.error ?? "unknown";
      if (code === "canceled" || code === "interrupted") {
        this.hasPendingUtterance = false;
        audioManager.reportDiagnostics({ speaking: false, lastUtteranceEvent: code });
        return;
      }
      audioManager.reportDiagnostics({
        speaking: false,
        lastUtteranceEvent: "onerror",
        lastUtteranceError: code,
      });
      finishSentence(true, code);
    };

    try {
      if (synth.paused && typeof synth.resume === "function") {
        try {
          synth.resume();
        } catch {
          // ignore
        }
      }
      this.hasPendingUtterance = true;
      audioManager.reportDiagnostics({
        speaking: Boolean(synth.speaking),
        lastUtteranceEvent: "speak-called",
        lastUtteranceError: null,
      });
      synth.speak(utterance);
    } catch {
      finishSentence(true, "speak-threw");
    }
  }

  private clearTickOnly(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.runToken += 1;
    this.cancelSpeech();
    this.teardownAudio();
    this.listeners.clear();
    this.structuralListeners.clear();
    this.timeListeners.clear();
    publishTelemetry(null);
  }
}

export function useSubtitleElapsed(controller: SubtitlePlayerController): SubtitleTimeSnapshot {
  return useSyncExternalStore(
    controller.subscribeTime,
    controller.getTimeSnapshot,
    controller.getTimeSnapshot,
  );
}

export function useSubtitlePlayer(options: {
  sentences: readonly StorySentence[];
  audioUrl: string | null;
  explicitDurationSec?: number | null;
  rate: number;
  initialIndex?: number;
  paused?: boolean;
  trackElapsed?: boolean;
  onSentenceChange?: (index: number, total: number) => void;
  onAudioUnavailable?: (reason: string) => void;
}) {
  const trackElapsed = options.trackElapsed ?? true;
  const onSentenceChangeRef = useRef(options.onSentenceChange);
  onSentenceChangeRef.current = options.onSentenceChange;
  const onAudioUnavailableRef = useRef(options.onAudioUnavailable);
  onAudioUnavailableRef.current = options.onAudioUnavailable;

  const controller = useMemo(
    () =>
      new SubtitlePlayerController({
        sentences: options.sentences,
        audioUrl: options.audioUrl,
        explicitDurationSec: options.explicitDurationSec ?? null,
        rate: options.rate,
        initialIndex: options.initialIndex ?? 0,
        onSentenceChange: (idx, total) => onSentenceChangeRef.current?.(idx, total),
        onAudioUnavailable: (reason) => onAudioUnavailableRef.current?.(reason),
      }),
    [options.sentences, options.audioUrl, options.explicitDurationSec],
  );

  const [snapshot, setSnapshot] = useState<SubtitlePlayerSnapshot>(() =>
    trackElapsed ? controller.getSnapshot() : controller.getStructuralSnapshot(),
  );

  useEffect(() => {
    controller.revive();
    setSnapshot(trackElapsed ? controller.getSnapshot() : controller.getStructuralSnapshot());
    const unsub = trackElapsed
      ? controller.subscribe(() => {
          setSnapshot(controller.getSnapshot());
        })
      : controller.subscribeStructural(() => {
          setSnapshot(controller.getStructuralSnapshot());
        });
    return () => {
      unsub();
      controller.destroy();
    };
  }, [controller, trackElapsed]);

  useEffect(() => {
    controller.setRate(options.rate);
  }, [controller, options.rate]);

  useEffect(() => {
    if (options.paused && controller.getSnapshot().status === "playing") {
      controller.pause();
    }
  }, [controller, options.paused]);

  const actions = useMemo(
    () => ({
      play: (fromIndex?: number) => controller.play(fromIndex, false),
      playSingleSentence: (index?: number) => controller.playSingleSentence(index),
      pause: () => controller.pause(),
      replay: () => controller.replay(),
      togglePlayPause: () => controller.togglePlayPause(),
      jumpToSentence: (idx: number) => controller.jumpToSentence(idx),
    }),
    [controller],
  );

  return {
    ...snapshot,
    ...actions,
    controller,
  };
}
