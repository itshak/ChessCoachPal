export default function TeacherLoading() {
  return (
    <div data-workspace-loading="true" className="space-y-4 animate-pulse" aria-hidden>
      <div className="h-8 w-48 max-w-full rounded-lg bg-skeleton" />
      <div className="h-4 w-80 max-w-full rounded-lg bg-skeleton" />
      <div className="h-40 rounded-xl bg-skeleton" />
      <div className="h-40 rounded-xl bg-skeleton" />
    </div>
  );
}
