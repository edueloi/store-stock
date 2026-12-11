import { useEffect, useState } from "react";
import { CalendarX2, Loader2 } from "lucide-react";
import { Input } from "../ui";
import { api, addDays, fmtShort, dowShort, dowOf, todayStr } from "./api";
import type { Slot } from "./types";

interface Props {
  serviceId: number | null;
  professionalId: number | null;
  date: string;
  onDate: (d: string) => void;
  time: string;
  onPick: (slot: Slot) => void;
}

/** Escolha de data + horários livres (GET /slots). Usado no novo agendamento e na remarcação. */
export default function SlotPicker({ serviceId, professionalId, date, onDate, time, onPick }: Props) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!serviceId || !date) { setSlots([]); return; }
    let alive = true;
    setLoading(true); setError("");
    const q = new URLSearchParams({ service_id: String(serviceId), date });
    if (professionalId) q.set("professional_id", String(professionalId));
    api<{ slots: Slot[] }>(`/slots?${q}`)
      .then((d) => { if (alive) setSlots(d.slots || []); })
      .catch((e) => { if (alive) { setSlots([]); setError(e instanceof Error ? e.message : "Erro ao buscar horários"); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [serviceId, professionalId, date]);

  const today = todayStr();
  const quick = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const groups: [string, Slot[]][] = [
    ["Manhã", slots.filter((s) => s.time < "12:00")],
    ["Tarde", slots.filter((s) => s.time >= "12:00" && s.time < "18:00")],
    ["Noite", slots.filter((s) => s.time >= "18:00")],
  ];

  return (
    <div className="space-y-3">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {quick.map((d, i) => (
          <button key={d} type="button" onClick={() => onDate(d)}
            className={`min-w-[56px] shrink-0 rounded-xl border px-2 py-1.5 text-center transition ${date === d ? "border-blue-600 bg-blue-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"}`}>
            <span className="block text-[10px] font-semibold uppercase opacity-80">{i === 0 ? "Hoje" : dowShort(dowOf(d))}</span>
            <span className="block text-sm font-bold">{fmtShort(d)}</span>
          </button>
        ))}
      </div>
      <Input type="date" label="Data" value={date} min={undefined} onChange={(e) => onDate(e.target.value)} />
      {!serviceId ? (
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">Escolha o serviço para ver os horários.</p>
      ) : loading ? (
        <div className="flex items-center gap-2 p-3 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Buscando horários livres…</div>
      ) : error ? (
        <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>
      ) : slots.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
          <CalendarX2 size={20} className="shrink-0 text-slate-400" /> Nenhum horário livre neste dia. Tente outra data.
        </div>
      ) : (
        <div className="space-y-3" role="radiogroup" aria-label="Horários disponíveis">
          {groups.filter(([, l]) => l.length).map(([name, list]) => (
            <div key={name}>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{name}</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {list.map((s) => (
                  <button key={s.time} type="button" role="radio" aria-checked={time === s.time} onClick={() => onPick(s)}
                    className={`h-10 rounded-lg border text-sm font-semibold transition ${time === s.time ? "border-blue-600 bg-blue-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:border-blue-400 hover:bg-blue-50"}`}>
                    {s.time}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
