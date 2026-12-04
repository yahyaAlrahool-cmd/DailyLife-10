import {
  buildAiCacheKey,
  createMemoryAiQuotaStorage,
  DEFAULT_AI_DAILY_LIMIT,
  runWithAiQuota,
  TUTOR_RESTING_MESSAGE,
} from "@/lib/path/ai-quota";
import { evaluateShadowingAttempt } from "@/lib/path/shadowing";
import {
  askMockTutorWhiteboard,
  buildCompactLearnerSummary,
  correctWritingMock,
  getAiQuotaSnapshot,
  getLearningPathState,
  simulateAi429Cooldown,
} from "@/services/learningPath";
import type { AiQuotaState, BoardCard, LearnerSummaryForAi } from "@/services/learningPath.schemas";
import {
  tutorChatResponseSchema,
  tutorSpeakingFeedbackResponseSchema,
  tutorWritingCorrectionResponseSchema,
  type TutorChatInput,
  type TutorChatResponse,
  type TutorServiceEnvelope,
  type TutorSpeakingFeedbackResponse,
  type TutorWhiteboardResponse,
  type TutorWritingCorrectionResponse,
} from "@/services/tutor.schemas";
import {
  tutorChatFn,
  tutorCorrectWritingFn,
  tutorQuotaStatusFn,
  tutorSpeakingFeedbackFn,
  tutorWhiteboardFn,
} from "@/services/tutor.rpc";

export const TUTOR_QUOTA_ADAPTER_NOTICE =
  "Server counter resets on restart (replace with DB later).";

export function isLiveAiTutorEnabled(): boolean {
  const flag = import.meta.env["VITE_ENABLE_LIVE_AI_TUTOR"];
  return flag === "true" || flag === true;
}

const localChatAndSpeakingQuotaStorage = createMemoryAiQuotaStorage();

function buildSummaryForStage(stageCode?: string): LearnerSummaryForAi {
  const state = getLearningPathState();
  const base = buildCompactLearnerSummary(state);
  if (!stageCode || stageCode === base.stageCode) return base;
  return { ...base, stageCode };
}

function buildLocalChatFallback(input: {
  message: string;
  summary: LearnerSummaryForAi;
}): TutorChatResponse {
  const cleanMsg = input.message.trim();
  const lower = cleanMsg.toLowerCase();
  const stage = input.summary.stageCode;
  const target = input.summary.targetWords.slice(0, 3);

  if (lower.includes("whiteboard") || lower.includes("explain") || lower.includes("rule")) {
    return tutorChatResponseSchema.parse({
      replyText: `Here is a Stage ${stage} whiteboard tip for your question.`,
      followUpQuestion: `Would you like to write one sentence for Stage ${stage}?`,
      suggestedWords: target,
      cards: [
        {
          id: `local-chat-card-${Date.now()}`,
          kind: "explanation",
          title: `Stage ${stage} Practice Guide`,
          ruleSummary:
            "Keep sentences concise (Subject + Verb + Object) and practice one target word in context.",
          examples: [
            {
              en: "Could you explain that example one more time, please?",
              highlight: "Could you",
              note: "Polite classroom question",
            },
          ],
          arabicHint: null,
        } satisfies BoardCard,
      ],
    });
  }

  return tutorChatResponseSchema.parse({
    replyText: `Great effort at Stage ${stage}! Let's practice "${target[0] ?? "everyday phrases"}" in a short, clear sentence.`,
    followUpQuestion: `Can you ask or answer one question using "${target[0] ?? "please"}"?`,
    suggestedWords: target,
    cards: [],
  });
}

function buildLocalSpeakingFeedback(input: {
  targetSentence: string;
  spokenTranscript: string;
  attemptNumber: number;
  maxAttempts: number;
  passThresholdPct: number;
}): TutorSpeakingFeedbackResponse {
  const evalRes = evaluateShadowingAttempt({
    targetSentence: input.targetSentence,
    spokenTranscript: input.spokenTranscript,
    attemptNumber: input.attemptNumber,
    maxAttempts: input.maxAttempts,
    passThresholdPct: input.passThresholdPct,
  });

  const missingWords = evalRes.wordDiffs
    .filter((d) => d.status === "missing" || d.status === "substituted")
    .map((d) => d.expected)
    .filter((w): w is string => Boolean(w));

  const tips: string[] = [
    evalRes.passed
      ? "Clear pace and strong word match — ready for the next sentence."
      : "Slow down slightly and pronounce each word ending cleanly.",
  ];
  if (missingWords.length > 0) {
    tips.push(`Focus on: ${missingWords.slice(0, 4).join(", ")}.`);
  }

  return tutorSpeakingFeedbackResponseSchema.parse({
    score: evalRes.similarityPct,
    wordDiffs: evalRes.wordDiffs,
    tips,
  });
}

export async function requestTutorChat(input: {
  message: string;
  history?: TutorChatInput["history"];
  stageCode?: string;
  currentUnitText?: string;
}): Promise<TutorServiceEnvelope<TutorChatResponse>> {
  const summary = buildSummaryForStage(input.stageCode);

  if (isLiveAiTutorEnabled()) {
    try {
      return await tutorChatFn({
        data: {
          message: input.message,
          history: (input.history ?? []).slice(-6),
          summary,
          currentUnitText: input.currentUnitText?.slice(0, 1500),
          scopeKey: summary.stageCode,
        },
      });
    } catch {
      // Transport / SSR fallback to prepared mock response
    }
  }

  const cacheKey = buildAiCacheKey({
    kind: "tutor_chat",
    stageCode: summary.stageCode,
    promptOrInput: input.message,
    summaryHash: summary.weakSkills.join(","),
  });
  const res = await runWithAiQuota<TutorChatResponse>({
    storage: localChatAndSpeakingQuotaStorage,
    cacheKey,
    dailyLimit: DEFAULT_AI_DAILY_LIMIT,
    execute: async () => ({
      ok: true,
      data: buildLocalChatFallback({ message: input.message, summary }),
    }),
  });

  if (res.status === "resting") {
    return {
      status: "resting",
      data: buildLocalChatFallback({ message: input.message, summary }),
      quota: res.quota,
      fromCache: false,
      usedMock: true,
      fallbackMessage: res.fallbackMessage,
    };
  }

  return {
    status: "ok",
    data: res.data,
    quota: res.quota,
    fromCache: res.fromCache,
    usedMock: true,
  };
}

export async function requestTutorWhiteboard(input: {
  prompt: string;
  stageCode?: string;
  currentUnitText?: string;
}): Promise<TutorServiceEnvelope<TutorWhiteboardResponse>> {
  const summary = buildSummaryForStage(input.stageCode);

  if (isLiveAiTutorEnabled()) {
    try {
      return await tutorWhiteboardFn({
        data: {
          prompt: input.prompt,
          summary,
          currentUnitText: input.currentUnitText?.slice(0, 1500),
          scopeKey: summary.stageCode,
        },
      });
    } catch {
      // Fall through to deterministic mock whiteboard
    }
  }

  const res = await askMockTutorWhiteboard(input.prompt);
  if (res.status === "resting") {
    return {
      status: "resting",
      data: {
        replyText: res.fallbackMessage,
        cards: [],
      },
      quota: res.quota,
      fromCache: false,
      usedMock: true,
      fallbackMessage: res.fallbackMessage,
    };
  }
  return {
    status: "ok",
    data: {
      replyText: res.replyText,
      cards: res.cards,
    },
    quota: res.quota,
    fromCache: res.fromCache,
    usedMock: true,
  };
}

export async function requestWritingCorrection(input: {
  draft: string;
  targetBlocks: readonly string[];
  minWords: number;
  stageCode?: string;
  currentUnitText?: string;
}): Promise<
  TutorServiceEnvelope<TutorWritingCorrectionResponse> & {
    quota: AiQuotaState;
  }
> {
  const summary = buildSummaryForStage(input.stageCode);

  if (isLiveAiTutorEnabled()) {
    try {
      return await tutorCorrectWritingFn({
        data: {
          draft: input.draft,
          targetBlocks: [...input.targetBlocks].slice(0, 8),
          minWords: input.minWords,
          summary,
          currentUnitText: input.currentUnitText?.slice(0, 1500),
          scopeKey: summary.stageCode,
        },
      });
    } catch {
      // Fall through to deterministic mock writing checker
    }
  }

  const res = await correctWritingMock({
    draft: input.draft,
    targetBlocks: input.targetBlocks,
    minWords: input.minWords,
  });

  if (res.status === "resting") {
    const emptyFallback = tutorWritingCorrectionResponseSchema.parse({
      correctedText: input.draft.trim() || "Review the model answer below.",
      errors: [],
      rewriteTask: TUTOR_RESTING_MESSAGE,
      praise: TUTOR_RESTING_MESSAGE,
      passedRubric: false,
    });
    return {
      status: "resting",
      data: emptyFallback,
      quota: res.quota,
      fromCache: false,
      usedMock: true,
      fallbackMessage: res.fallbackMessage,
    };
  }

  const mapped = tutorWritingCorrectionResponseSchema.parse({
    correctedText: res.correction.correctedText,
    errors: res.correction.issues.map((iss) => ({
      original: iss.span,
      fixed: iss.fix,
      reason: iss.reason,
      type: "grammar",
    })),
    rewriteTask:
      res.correction.issues.length === 0
        ? "Rewrite your paragraph once more from memory to reinforce clean phrasing."
        : `Fix the ${res.correction.issues.length} highlighted point${res.correction.issues.length === 1 ? "" : "s"} and rewrite cleanly.`,
    praise: res.correction.praise,
    passedRubric: res.correction.passedRubric,
  });

  return {
    status: "ok",
    data: mapped,
    quota: res.quota,
    fromCache: res.fromCache,
    usedMock: true,
  };
}

export async function requestSpeakingFeedback(input: {
  targetSentence: string;
  spokenTranscript: string;
  attemptNumber: number;
  maxAttempts: number;
  passThresholdPct: number;
  stageCode?: string;
  currentUnitText?: string;
}): Promise<TutorServiceEnvelope<TutorSpeakingFeedbackResponse>> {
  const summary = buildSummaryForStage(input.stageCode);

  if (isLiveAiTutorEnabled()) {
    try {
      return await tutorSpeakingFeedbackFn({
        data: {
          targetSentence: input.targetSentence,
          spokenTranscript: input.spokenTranscript,
          attemptNumber: input.attemptNumber,
          maxAttempts: input.maxAttempts,
          passThresholdPct: input.passThresholdPct,
          summary,
          currentUnitText: input.currentUnitText?.slice(0, 1500),
          scopeKey: summary.stageCode,
        },
      });
    } catch {
      // Fall through to local evaluation
    }
  }

  const fallback = buildLocalSpeakingFeedback(input);
  return {
    status: "ok",
    data: fallback,
    quota: getAiQuotaSnapshot(),
    fromCache: false,
    usedMock: true,
  };
}

export async function fetchTutorQuotaStatus(stageCode?: string): Promise<AiQuotaState> {
  if (isLiveAiTutorEnabled()) {
    try {
      return await tutorQuotaStatusFn({ data: { scopeKey: stageCode ?? "default-learner" } });
    } catch {
      // Fall back to local snapshot
    }
  }
  return getAiQuotaSnapshot();
}

export { getAiQuotaSnapshot, simulateAi429Cooldown, TUTOR_RESTING_MESSAGE };
