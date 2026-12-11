import { Badge, DetailField } from "../ui";
import type { ApptRecord } from "./types";

const BEH: Record<string, string> = { calm: "Calmo", agitated: "Agitado", aggressive: "Bravo", fearful: "Medroso" };

/** Resumo do registro do atendimento (banho/tosa): serviços feitos em selos + campos preenchidos. Retorna null quando vazio. */
export default function RecordSummary({ r }: { r?: ApptRecord | null }) {
  if (!r) return null;
  const rows: [string, string | undefined][] = [
    ["Banho", r.bath_type], ["Tosa", r.grooming_style], ["Pelo", r.coat_condition], ["Pele", r.skin_notes], ["Comportamento", r.behavior ? BEH[r.behavior] ?? r.behavior : undefined],
    ["Produtos", r.products_used], ["Pertences", r.belongings], ["Peso", r.weight_kg ? `${String(r.weight_kg).replace(".", ",")} kg` : undefined],
    ["Retorno sugerido", r.next_visit_days ? `em ${r.next_visit_days} dias` : undefined], ["Observações", r.observations],
  ];
  const shown = rows.filter(([, v]) => v);
  if (!shown.length && !r.services_done?.length) return null;
  return (
    <div className="space-y-2">
      {!!r.services_done?.length && <div className="flex flex-wrap gap-1.5">{r.services_done.map((s) => <Badge key={s} color="primary" size="md">{s}</Badge>)}</div>}
      {shown.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {shown.map(([k, v]) => <DetailField key={k} label={k} value={v} className={k === "Observações" ? "sm:col-span-2" : undefined} />)}
        </dl>
      )}
    </div>
  );
}
