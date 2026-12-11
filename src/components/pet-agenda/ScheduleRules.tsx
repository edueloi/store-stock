// Regras de agendamento: controles agrupados, com ajuda em linguagem simples. Usado por SchedulePage.
import { FilterLineSegmented, PanelCard } from "../ui";
import { SlidersHorizontal } from "lucide-react";
import { addDays, fmtDateBR, fromMin, todayStr } from "./api";
import { LadderStepper, SettingGroup, SettingRow, TouchSwitch, plural, type SettingsView } from "./ConfigShared";

const NOTICE_LADDER = [0, 1, 2, 3, 4, 6, 8, 12, 24, 48, 72] as const;
const ADVANCE_LADDER = [7, 15, 30, 45, 60, 90, 120, 180, 365] as const;
const CANCEL_LADDER = [0, 1, 2, 4, 6, 12, 24, 48, 72] as const;
const CAPACITY_LADDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 50] as const;
const STEP_OPTIONS = [
  { value: 15, label: "15 min" },
  { value: 20, label: "20 min" },
  { value: 30, label: "30 min" },
  { value: 60, label: "1 hora" },
];

/** 1 -> "1 hora", 5 -> "5 horas", 48 -> "48 horas (2 dias)". */
export function fmtHours(n: number) {
  if (n >= 24 && n % 24 === 0) return `${plural(n, "hora", "horas")} (${plural(n / 24, "dia", "dias")})`;
  return plural(n, "hora", "horas");
}

export function ScheduleRules({ s, patch, activePros }: { s: SettingsView; patch: (p: Partial<SettingsView>) => void; activePros: number }) {
  const step = s.slot_step_min;
  const sample = [0, 1, 2].map((i) => fromMin(9 * 60 + i * step)).join(", ");
  const until = fmtDateBR(addDays(todayStr(), s.max_advance_days));

  return (
    <PanelCard icon={SlidersHorizontal} title="Regras de agendamento" description="Como o cliente enxerga e reserva os horários na página de agendamento.">
      <div className="space-y-5">
        <SettingGroup title="Horários oferecidos">
          <SettingRow title="Intervalo entre os horários" hint={<>De quanto em quanto tempo um horário é oferecido. Com {step} min o cliente vê {sample}…</>}>
            <FilterLineSegmented className="max-sm:[&_button]:min-h-11" value={step} options={STEP_OPTIONS} onChange={(v) => patch({ slot_step_min: v })} />
          </SettingRow>
        </SettingGroup>

        <SettingGroup title="Prazos">
          <SettingRow title="Antecedência mínima"
            hint={s.min_notice_hours === 0 ? "O cliente pode reservar um horário para daqui a poucos minutos." : `O cliente só vê horários que começam daqui a ${fmtHours(s.min_notice_hours)} ou mais.`}>
            <LadderStepper label="Antecedência mínima" value={s.min_notice_hours} ladder={NOTICE_LADDER} onChange={(v) => patch({ min_notice_hours: v })}
              format={(v) => (v === 0 ? "Sem antecedência" : fmtHours(v))} mutedAt={0} />
          </SettingRow>
          <SettingRow title="Agendar com até" hint={`O calendário fica aberto até ${until}. Depois dessa data o cliente ainda não consegue reservar.`}>
            <LadderStepper label="Prazo máximo para agendar" value={s.max_advance_days} ladder={ADVANCE_LADDER} onChange={(v) => patch({ max_advance_days: v })}
              format={(v) => plural(v, "dia", "dias")} />
          </SettingRow>
          <SettingRow title="Cancelamento pelo cliente"
            hint={s.cancel_limit_hours === 0 ? "O tutor pode cancelar pelo link a qualquer momento." : `O tutor cancela pelo link até ${fmtHours(s.cancel_limit_hours)} antes do horário. Depois disso, precisa falar com a loja.`}>
            <LadderStepper label="Prazo para cancelar" value={s.cancel_limit_hours} ladder={CANCEL_LADDER} onChange={(v) => patch({ cancel_limit_hours: v })}
              format={(v) => (v === 0 ? "A qualquer momento" : `Até ${v} h antes`)} />
          </SettingRow>
        </SettingGroup>

        <SettingGroup title="Capacidade e confirmação">
          <SettingRow title="Pets atendidos ao mesmo tempo"
            hint={activePros > 0
              ? `Não se aplica: você tem ${plural(activePros, "profissional ativo", "profissionais ativos")} e cada um atende um pet por vez, seguindo a própria agenda.`
              : "Quantos pets cabem no mesmo horário. Vale porque você ainda não cadastrou profissionais."}>
            <LadderStepper label="Pets ao mesmo tempo" value={s.capacity} ladder={CAPACITY_LADDER} onChange={(v) => patch({ capacity: v })}
              format={(v) => plural(v, "pet por vez", "pets por vez")} disabled={activePros > 0} />
          </SettingRow>
          <SettingRow inline title="Confirmar agendamentos automaticamente"
            hint={s.auto_confirm ? "O horário já nasce confirmado e o tutor recebe a confirmação na hora." : "Cada novo agendamento fica como Pendente até você confirmar na agenda."}>
            <TouchSwitch checked={s.auto_confirm} aria-label="Confirmar agendamentos automaticamente" onCheckedChange={(v) => patch({ auto_confirm: v })} />
          </SettingRow>
        </SettingGroup>
      </div>
    </PanelCard>
  );
}
