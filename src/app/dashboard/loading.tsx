// Se ve mientras llega la informacion de cada pantalla del menu (todas consultan la base de datos)
export default function DashboardLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <span className="sr-only">Cargando…</span>
      <div className="h-24 animate-pulse rounded-2xl bg-white shadow-sm motion-reduce:animate-none" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="h-32 animate-pulse rounded-2xl bg-white shadow-sm motion-reduce:animate-none" />
        <div className="hidden h-32 animate-pulse rounded-2xl bg-white shadow-sm motion-reduce:animate-none md:block" />
      </div>
      <div className="space-y-3 rounded-3xl bg-white p-6 shadow-sm">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-9 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}
