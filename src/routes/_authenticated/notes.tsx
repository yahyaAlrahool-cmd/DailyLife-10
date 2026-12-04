import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoadingRecords, RecordsError, MissingRecords } from "@/components/data/QueryStates";

const NotesPage = lazy(() =>
  import("@/components/notes/NotesPage").then((m) => ({ default: m.NotesPage })),
);

export const Route = createFileRoute("/_authenticated/notes")({
  loader: async ({ context }) => {
    const { notesFeedOptions } = await import("@/services/notesFeed");
    await context.queryClient.ensureQueryData(notesFeedOptions(context.user.id));
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Notes — Daily Hour" },
      { name: "description", content: "Notes in Daily Hour, your daily English practice." },
      { property: "og:title", content: "Notes — Daily Hour" },
      { property: "og:description", content: "Notes in Daily Hour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <Suspense fallback={<LoadingRecords />}>
      <NotesPage />
    </Suspense>
  ),
});
