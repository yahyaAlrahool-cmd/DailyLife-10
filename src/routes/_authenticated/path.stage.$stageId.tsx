import { Suspense, lazy } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LoadingRecords, MissingRecords, RecordsError } from "@/components/data/QueryStates";
import { StageDetailSkeleton } from "@/components/path/PathSkeletons";

const StageDetailPage = lazy(() =>
  import("@/components/path/StageDetailPage").then((m) => ({ default: m.StageDetailPage })),
);

export const Route = createFileRoute("/_authenticated/path/stage/$stageId")({
  loader: async ({ context }) => {
    const { isLearningPathEnabled, learningPathQueryOptions } =
      await import("@/services/learningPath");
    const enabled = isLearningPathEnabled();
    if (enabled) {
      await context.queryClient.ensureQueryData(learningPathQueryOptions());
    }
    return { enabled };
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [{ title: "Stage Syllabus — Daily Hour" }],
  }),
  component: StageDetailRoute,
});

function StageDetailRoute() {
  const { stageId } = Route.useParams();
  const { enabled } = Route.useLoaderData();

  if (!enabled) {
    return (
      <section className="surface-card space-y-3 p-6">
        <h1 className="text-xl font-semibold">Learning Path preview is disabled</h1>
        <Link to="/today" className="btn btn-secondary min-h-10 px-4 text-sm">
          Back to Today
        </Link>
      </section>
    );
  }

  return (
    <Suspense fallback={<StageDetailSkeleton />}>
      <StageDetailPage stageId={stageId} />
    </Suspense>
  );
}
