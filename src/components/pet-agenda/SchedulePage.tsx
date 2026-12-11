// Horários & Folgas: horário de funcionamento, regras de agendamento e folgas/bloqueios.
// Horário e regras formam um rascunho salvo pela barra fixa; folgas são ações imediatas (criar/remover).
import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { SectionTitle } from "../ui";
import { api } from "./api";
import { ConfigLoadError, ConfigSaveBar, ConfigSkeleton, useSettingsForm } from "./ConfigShared";
import { ScheduleRules } from "./ScheduleRules";
import TimeOffSection from "./ScheduleTimeOff";
import { WeeklyHoursEditor, weeklyErrors } from "./ScheduleWeeklyHours";
import type { PetProfessional } from "./types";

const KEYS = ["slot_step_min", "min_notice_hours", "max_advance_days", "auto_confirm", "capacity", "cancel_limit_hours", "weekly_hours"] as const;

export default function SchedulePage() {
  const f = useSettingsForm(KEYS);
  const [pros, setPros] = useState<PetProfessional[]>([]);

  useEffect(() => {
    api<PetProfessional[]>("/professionals").then((d) => setPros(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  if (f.error) return <ConfigLoadError title="Não foi possível carregar os horários" message={f.error} onRetry={f.retry} />;
  if (!f.s) return <ConfigSkeleton cards={3} />;
  const s = f.s;

  const weekly = s.weekly_hours || {};
  const blocked = Object.keys(weeklyErrors(weekly)).length > 0 ? "Corrija os horários marcados em vermelho para poder salvar." : undefined;

  return (
    <div className="space-y-4">
      <SectionTitle icon={Clock} title="Horários e folgas" description="Defina quando a loja atende, como o cliente reserva e os dias em que a agenda fica fechada." />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
        <WeeklyHoursEditor value={weekly} onChange={(weekly_hours) => f.patch({ weekly_hours })} />
        <div className="min-w-0 space-y-4">
          <ScheduleRules s={s} patch={f.patch} activePros={pros.filter((p) => p.is_active).length} />
          <TimeOffSection pros={pros} weekly={weekly} />
        </div>
      </div>

      <ConfigSaveBar dirty={f.dirty} saving={f.saving} blockedReason={blocked} onDiscard={f.discard} onSave={() => void f.save("Horários e regras salvos.")} />
    </div>
  );
}
