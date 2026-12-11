import type { ApptRecord } from "./types";

const BEH: Record<string, string> = { calm: "Calmo", agitated: "Agitado", aggressive: "Bravo", fearful: "Medroso" };

export default function RecordSummary({ r }: { r?: ApptRecord | null }) {
  if (!r) return null;
  const rows: [string, string | undefined][] = [
    ["Banho", r.bath_type], ["Tosa", r.grooming_style], ["Pelo", r.coat_condition], ["Pele", r.skin_notes], ["Comportamento", r.behavior ? BEH[r.behavior] ?? r.behavior : undefined],
    ["Produtos", r.products_used], ["Pertences", r.belongings], ["Peso", r.weight_kg ? `${r.weight_kg} kg` : undefined], ["Retorno", r.next_visit_days ? `em ${r.next_visit_days} dias` : undefined], ["Obs.", r.observations],
  ];
  const shown = rows.filter(([, v]) => v);
  if (!shown.length && !r.services_done?.length) return null;
  return (
    <div className="mt-2 space-y-1.5 text-xs text-slate-600">
      {!!r.services_done?.length && <div className="flex flex-wrap gap-1">{r.services_done.map((s) => <span key={s} className="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">{s}</span>)}</div>}
      {shown.map(([k, v]) => <p key={k}><span className="font-semibold text-slate-700">{k}:</span> {v}</p>)}
    </div>
  );
}
