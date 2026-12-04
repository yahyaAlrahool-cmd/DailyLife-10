import { Suspense, lazy } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LoadingRecords, MissingRecords, RecordsError } from "@/components/data/QueryStates";
import { PathDashboardSkeleton } from "@/components/path/PathSkeletons";

const PathDashboard = lazy(() =>
  import("@/components/path/PathDashboard").then((m) => ({ default: m.PathDashboard })),
);

export const Route = createFileRoute("/_authenticated/path/")({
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
    meta: [
      { title: "Learning Path — Daily Hour" },
      {
        name: "description",
        content: "Adaptive Learning Path, daily scheduler, and spaced repetition.",
      },
    ],
  }),
  component: LearningPathPage,
});

function LearningPathPage() {
  const { enabled } = Route.useLoaderData();
  if (!enabled) {
    return (
      <section className="surface-card space-y-3 p-6">
        <p className="eyebrow">Feature Flag Off</p>
        <h1 className="text-xl font-semibold">Learning Path preview is disabled</h1>
        <p className="text-sm text-muted-foreground">
          Set <code>VITE_ENABLE_LEARNING_PATH_MOCK=true</code> in your local <code>.env</code> to
          test the Learning Path mock experience.
        </p>
        <Link to="/today" className="btn btn-secondary min-h-10 px-4 text-sm">
          Go to Today
        </Link>
      </section>
    );
  }
  return (
    <Suspense fallback={<PathDashboardSkeleton />}>
      <PathDashboard />
    </Suspense>
  );
}
