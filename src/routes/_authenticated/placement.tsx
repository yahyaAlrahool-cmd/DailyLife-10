import { Suspense, lazy } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LoadingRecords, MissingRecords, RecordsError } from "@/components/data/QueryStates";
import { UnitPlayerSkeleton } from "@/components/path/PathSkeletons";

const PlacementRunner = lazy(() =>
  import("@/components/path/PlacementRunner").then((m) => ({ default: m.PlacementRunner })),
);

export const Route = createFileRoute("/_authenticated/placement")({
  loader: async () => {
    const { isLearningPathEnabled } = await import("@/services/learningPath");
    return { enabled: isLearningPathEnabled() };
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Placement Test — Daily Hour" },
      {
        name: "description",
        content:
          "Adaptive CEFR placement test across reading, listening, grammar, vocabulary, writing, and speaking.",
      },
    ],
  }),
  component: PlacementPage,
});

function PlacementPage() {
  const { enabled } = Route.useLoaderData();
  if (!enabled) {
    return (
      <section className="surface-card space-y-3 p-6">
        <h1 className="text-xl font-semibold">Placement test is behind a feature flag</h1>
        <p className="text-sm text-muted-foreground">
          Enable <code>VITE_ENABLE_LEARNING_PATH_MOCK=true</code> locally to preview placement.
        </p>
        <Link to="/today" className="btn btn-secondary min-h-10 px-4 text-sm">
          Back to Today
        </Link>
      </section>
    );
  }
  return (
    <Suspense fallback={<UnitPlayerSkeleton />}>
      <PlacementRunner />
    </Suspense>
  );
}
