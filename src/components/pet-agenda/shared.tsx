import type { ReactNode } from "react";

export const PALETTE = ["#3b82f6", "#8b5cf6", "#ec4899", "#f43f5e", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#06b6d4", "#64748b"];

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <div>
      <span className="mb-1.5 block text-[13px] font-medium text-slate-700">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {PALETTE.map((c) => (
          <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={value === c} onClick={() => onChange(c)}
            className={`h-8 w-8 rounded-full border-2 transition ${value === c ? "scale-110 border-slate-900" : "border-white shadow ring-1 ring-slate-200"}`} style={{ background: c }} />
        ))}
        <input type="color" aria-label="Cor personalizada" value={value || "#3b82f6"} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-slate-200 bg-white p-0.5" />
      </div>
    </div>
  );
}

export function PageHead({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><h2 className="text-xl font-extrabold text-slate-900">{title}</h2>{subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardsSkeleton({ n = 6 }: { n?: number }) {
  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">{Array.from({ length: n }, (_, i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-100" />)}</div>;
}

export function Chip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ${className}`}>{children}</span>;
}
