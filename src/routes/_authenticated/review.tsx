import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoadingRecords, RecordsError, MissingRecords } from "@/components/data/QueryStates";

const ReviewRecords = lazy(() =>
  import("@/components/data/LearningRecords").then((m) => ({ default: m.ReviewRecords })),
);

export const Route = createFileRoute("/_authenticated/review")({
  loader: async ({ context }) => {
    const { reviewsOptions } = await import("@/services/queries");
    await context.queryClient.ensureQueryData(reviewsOptions(context.user.id));
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Review — Daily Hour" },
      { name: "description", content: "Review in Daily Hour, your daily English practice." },
      { property: "og:title", content: "Review — Daily Hour" },
      { property: "og:description", content: "Review in Daily Hour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <Suspense fallback={<LoadingRecords />}>
      <ReviewRecords />
    </Suspense>
  ),
});
