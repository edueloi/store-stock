import { useMemo, useState } from "react";
import { CalendarPlus, PawPrint, SearchX } from "lucide-react";
import { Badge, Button, EmptyState, FilterLine, FilterLineSearch, FilterLineSection, FilterLineSegmented } from "../ui";
import { spDate, todayStr } from "./api";
import ApptCard from "./ApptCard";
import { ACTIVE_STATUSES, fmtDayLong, fmtMoney, fmtRelDay, plural } from "./shared";
import type { PetAppointment } from "./types";

type StatusFilter = "all" | "open" | "done" | "out";
const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "Todos" }, { value: "open", label: "Em aberto" }, { value: "done", label: "Concluídos" }, { value: "out", label: "Cancelados" },
];
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Lista: cartões agrupados por dia, com busca e filtro de situação. */
export default function ListView({ appts, onOpen, onChanged, onReschedule, onRecord, onNew }: {
  appts: PetAppointment[]; onOpen: (a: PetAppointment) => void; onChanged: () => void; onReschedule: (a: PetAppointment) => void; onRecord: (a: PetAppointment) => void; onNew?: () => void;
}) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const today = todayStr();

  const filtered = useMemo(() => {
    const nq = norm(q.trim());
    return appts.filter((a) => {
      if (status === "open" && !ACTIVE_STATUSES.includes(a.status)) return false;
      if (status === "done" && a.status !== "done") return false;
      if (status === "out" && a.status !== "cancelled" && a.status !== "no_show") return false;
      if (!nq) return true;
      return norm([a.patient?.pet_name, a.patient?.tutor_name, a.patient?.tutor_phone, a.service?.name, a.professional?.name].filter(Boolean).join(" ")).includes(nq);
    });
  }, [appts, q, status]);

  const groups = useMemo(() => {
    const m = new Map<string, PetAppointment[]>();
    [...filtered].sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at)).forEach((a) => { const k = spDate(a.start_at); m.set(k, [...(m.get(k) || []), a]); });
    return [...m.entries()];
  }, [filtered]);

  const filtering = q.trim() !== "" || status !== "all";

  return (
    <div className="space-y-4">
      <FilterLine>
        <FilterLineSection grow>
          <FilterLineSearch aria-label="Buscar agendamentos" placeholder="Buscar por pet, tutor, serviço ou profissional…" value={q} onChange={setQ} />
        </FilterLineSection>
        <FilterLineSection align="right">
          <span className="text-xs text-slate-500">{plural(filtered.length, "agendamento", "agendamentos")}</span>
          <FilterLineSegmented<StatusFilter> value={status} onChange={setStatus} options={FILTERS} size="sm" />
        </FilterLineSection>
      </FilterLine>

      {appts.length === 0 ? (
        <EmptyState icon={PawPrint} title="Nenhum agendamento nos próximos 30 dias" description="Quando alguém agendar pela página pública ou você criar um horário, ele aparece aqui."
          action={onNew ? <Button size="sm" iconLeft={<CalendarPlus size={14} />} onClick={onNew}>Novo agendamento</Button> : undefined} />
      ) : groups.length === 0 ? (
        <EmptyState icon={SearchX} title="Nada encontrado" description="Ajuste a busca ou o filtro de situação."
          action={filtering ? <Button size="sm" variant="outline" onClick={() => { setQ(""); setStatus("all"); }}>Limpar filtros</Button> : undefined} />
      ) : (
        groups.map(([day, list]) => {
          const total = list.filter((a) => a.status !== "cancelled" && a.status !== "no_show").reduce((s, a) => s + Number(a.price || 0), 0);
          const rel = fmtRelDay(day);
          return (
            <section key={day} aria-label={fmtDayLong(day)} className="space-y-2">
              <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-slate-900">
                {rel && <Badge color={day === today ? "primary" : "default"}>{rel}</Badge>}
                <span>{fmtDayLong(day)}</span>
                <span className="text-xs font-normal text-slate-500">· {plural(list.length, "atendimento", "atendimentos")}{total > 0 ? ` · ${fmtMoney(total)}` : ""}</span>
              </h3>
              <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
                {list.map((a) => <ApptCard key={a.id} appt={a} timeColumn onOpen={onOpen} onChanged={onChanged} onReschedule={onReschedule} onRecord={onRecord} />)}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
