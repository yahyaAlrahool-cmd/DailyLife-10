import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoadingRecords, RecordsError, MissingRecords } from "@/components/data/QueryStates";

const LegacySessionView = lazy(() =>
  import("@/components/session/LegacySessionView").then((m) => ({
    default: m.LegacySessionView,
  })),
);

export const Route = createFileRoute("/_authenticated/session")({
  loader: async ({ context }) => {
    const [
      { sessionsOptions, accountOptions },
      { listeningOptions },
      { readingOptions },
      { utcDay },
    ] = await Promise.all([
      import("@/services/queries"),
      import("@/services/listening"),
      import("@/services/reading"),
      import("@/services/validation"),
    ]);
    const day = utcDay();
    await Promise.all([
      context.queryClient.ensureQueryData(sessionsOptions(context.user.id)),
      context.queryClient.ensureQueryData(accountOptions(context.user.id)),
      context.queryClient.ensureQueryData(listeningOptions(context.user.id, day)),
    ]);
    const sessions = await context.queryClient.ensureQueryData(sessionsOptions(context.user.id));
    const reading = sessions
      .find((s) => s.status === "in_progress" && s.session_date === day)
      ?.session_steps.find((s) => s.step_type === "reading" && s.status !== "completed");
    if (reading) {
      await context.queryClient.ensureQueryData(readingOptions(context.user.id, reading.id));
    }
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Study session — Daily Hour" },
      {
        name: "description",
        content: "A focused 65-minute cycle: listening, reading, words, speaking and writing.",
      },
      { property: "og:title", content: "Study session — Daily Hour" },
      { property: "og:description", content: "Focused daily English practice in five steps." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <Suspense fallback={<LoadingRecords />}>
      <LegacySessionView />
    </Suspense>
  ),
});
