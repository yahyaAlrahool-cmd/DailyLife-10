import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoadingRecords, RecordsError, MissingRecords } from "@/components/data/QueryStates";

const PhrasesRecords = lazy(() =>
  import("@/components/data/LearningRecords").then((m) => ({ default: m.PhrasesRecords })),
);

export const Route = createFileRoute("/_authenticated/phrases")({
  loader: async ({ context }) => {
    const { phrasesOptions } = await import("@/services/queries");
    await context.queryClient.ensureQueryData(phrasesOptions(context.user.id));
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Phrases — Daily Hour" },
      { name: "description", content: "Phrases in Daily Hour, your daily English practice." },
      { property: "og:title", content: "Phrases — Daily Hour" },
      { property: "og:description", content: "Phrases in Daily Hour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <Suspense fallback={<LoadingRecords />}>
      <PhrasesRecords />
    </Suspense>
  ),
});
