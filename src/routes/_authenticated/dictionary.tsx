import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoadingRecords, RecordsError, MissingRecords } from "@/components/data/QueryStates";

const DictionaryRecords = lazy(() =>
  import("@/components/data/LearningRecords").then((m) => ({ default: m.DictionaryRecords })),
);

export const Route = createFileRoute("/_authenticated/dictionary")({
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s["q"] === "string" ? s["q"].slice(0, 200) : "",
  }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: async ({ context, deps }) => {
    const { dictionaryOptions } = await import("@/services/queries");
    await context.queryClient.ensureQueryData(dictionaryOptions(context.user.id, deps.q));
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Dictionary — Daily Hour" },
      { name: "description", content: "Dictionary in Daily Hour, your daily English practice." },
      { property: "og:title", content: "Dictionary — Daily Hour" },
      { property: "og:description", content: "Dictionary in Daily Hour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DictionaryPage,
});

function DictionaryPage() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <Suspense fallback={<LoadingRecords />}>
      <DictionaryRecords
        q={q}
        onSearch={(nextQ) => {
          void navigate({ search: { q: nextQ } });
        }}
      />
    </Suspense>
  );
}
