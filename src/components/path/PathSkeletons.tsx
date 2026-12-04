export function PathDashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading learning path">
      <div className="surface-card h-36 bg-surface/70 p-6" />
      <div className="surface-card h-20 bg-surface/70 p-5" />
      <div className="surface-card h-20 bg-surface/70 p-4" />
      <div className="flex gap-2">
        <div className="h-10 w-20 rounded-md bg-surface/70" />
        <div className="h-10 w-20 rounded-md bg-surface/70" />
        <div className="h-10 w-20 rounded-md bg-surface/70" />
        <div className="h-10 w-20 rounded-md bg-surface/70" />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        <div className="surface-card h-44 bg-surface/70" />
        <div className="surface-card h-44 bg-surface/70" />
        <div className="surface-card h-44 bg-surface/70" />
        <div className="surface-card h-44 bg-surface/70" />
      </div>
    </div>
  );
}

export function StageDetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading stage syllabus">
      <div className="h-16 w-2/3 rounded-md bg-surface/70" />
      <div className="surface-card h-24 bg-surface/70 p-5" />
      <div className="space-y-3">
        <div className="surface-card h-16 bg-surface/70" />
        <div className="surface-card h-16 bg-surface/70" />
        <div className="surface-card h-16 bg-surface/70" />
      </div>
    </div>
  );
}

export function UnitPlayerSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading learning unit">
      <div className="h-16 w-2/3 rounded-md bg-surface/70" />
      <div className="surface-card h-72 bg-surface/70 p-6" />
    </div>
  );
}

export function TodaySkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading study overview">
      <div className="h-14 w-1/2 rounded-md bg-surface/70" />
      <div className="surface-card h-64 bg-surface/70" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="h-44 rounded-md bg-surface/70" />
        <div className="h-44 rounded-md bg-surface/70" />
        <div className="h-44 rounded-md bg-surface/70" />
      </div>
    </div>
  );
}
