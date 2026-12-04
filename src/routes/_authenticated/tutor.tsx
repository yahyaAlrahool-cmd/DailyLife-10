import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoadingRecords, MissingRecords, RecordsError } from "@/components/data/QueryStates";
import { UnitPlayerSkeleton } from "@/components/path/PathSkeletons";

const TutorPage = lazy(() =>
  import("@/components/path/TutorPage").then((m) => ({ default: m.TutorPage })),
);

export const Route = createFileRoute("/_authenticated/tutor")({
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "AI Tutor — Daily Hour" },
      {
        name: "description",
        content:
          "Level-aware English conversation practice with whiteboard cards, speech recognition, and text-to-speech.",
      },
    ],
  }),
  component: TutorRouteComponent,
});

function TutorRouteComponent() {
  return (
    <Suspense fallback={<UnitPlayerSkeleton />}>
      <TutorPage />
    </Suspense>
  );
}
