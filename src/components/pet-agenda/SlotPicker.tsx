import { useCallback, useEffect, useState } from "react";
import { CalendarX2, Moon, Sun, Sunrise } from "lucide-react";
import { Alert, Button, DatePicker, EmptyState } from "../ui";
import { api, addDays, errMsg, todayStr } from "./api";
import { PageError, Skeleton, fmtDayLong, fmtRelDay, fmtWeekdayShort } from "./shared";
import type { Slot } from "./types";

interface Props {
  serviceId: number | null;
  professionalId: number | null;
  date: string;
  onDate: (d: string) => void;
  time: string;
  onPick: (slot: Slot) => void;
  /** Avisa quando a lista de horários livres do dia foi carregada. */
  onLoaded?: (slots: Slot[]) => void;
}

const PERIODS = [
  { name: "Manhã", icon: Sunrise, test: (t: string) => t < "12:00" },
  { name: "Tarde", icon: Sun, test: (t: string) => t >= "12:00" && t < "18:00" },
  { name: "Noite", icon: Moon, test: (t: string) => t >= "18:00" },
];

/** Escolha de data + horários livres (GET /slots), com chips agrupados em Manhã/Tarde/Noite. Usado no novo agendamento e na remarcação. */
export default function SlotPicker({ serviceId, professionalId, date, onDate, time, onPick, onLoaded }: Props) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!serviceId || !date) { setSlots([]); return; }
    let alive = true;
    setLoading(true); setError("");
    const q = new URLSearchParams({ service_id: String(serviceId), date });
    if (professionalId) q.set("professional_id", String(professionalId));
    api<{ slots: Slot[] }>(`/slots?${q}`)
      .then((d) => { if (alive) { const l = d.slots || []; setSlots(l); onLoaded?.(l); } })
      .catch((e) => { if (alive) { setSlots([]); setError(errMsg(e)); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [serviceId, professionalId, date, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = todayStr();
  const quick = Array.from({ length: 6 }, (_, i) => addDays(today, i));
  const next = useCallback(() => onDate(addDays(date, 1)), [date, onDate]);

  return (
    <div className="space-y-3">
      <div>
        <span className="ds-label mb-1.5 block">Data</span>
        <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6">
          {quick.map((d, i) => (
            <Button key={d} variant={date === d ? "primary" : "outline"} fullWidth className={`h-9 px-1 ${i === 5 ? "hidden sm:inline-flex" : ""}`} aria-pressed={date === d} onClick={() => onDate(d)}>
              {fmtRelDay(d) ?? `${fmtWeekdayShort(d)} ${d.slice(8)}`}
            </Button>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-1 items-center gap-2 sm:grid-cols-[13rem_1fr]">
          <DatePicker value={date} min={today} onChange={(v) => v && onDate(v)} placeholder="Outra data" />
          <p className="text-xs text-slate-500">{fmtDayLong(date)}</p>
        </div>
      </div>

      {!serviceId ? (
        <Alert variant="info">Escolha o serviço para ver os horários livres.</Alert>
      ) : loading ? (
        <div role="status" aria-label="Buscando horários livres" className="grid grid-cols-4 gap-2 sm:grid-cols-6">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : error ? (
        <PageError title="Não foi possível buscar os horários" message={error} onRetry={() => setRetry((n) => n + 1)} />
      ) : slots.length === 0 ? (
        <EmptyState icon={CalendarX2} title="Nenhum horário livre neste dia" description="Tente outro dia ou use encaixe se precisar atender fora das regras."
          action={<Button size="sm" variant="outline" onClick={next}>Ver o dia seguinte</Button>} />
      ) : (
        <div className="space-y-3" role="radiogroup" aria-label="Horários disponíveis">
          {PERIODS.map(({ name, icon: Icon, test }) => {
            const list = slots.filter((s) => test(s.time));
            if (!list.length) return null;
            return (
              <div key={name}>
                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600"><Icon size={14} className="text-slate-400" />{name}<span className="font-normal text-slate-400">· {list.length}</span></p>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {list.map((s) => (
                    <Button key={s.time} role="radio" aria-checked={time === s.time} variant={time === s.time ? "primary" : "outline"} fullWidth className="h-10 tabular-nums" onClick={() => onPick(s)}>{s.time}</Button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
