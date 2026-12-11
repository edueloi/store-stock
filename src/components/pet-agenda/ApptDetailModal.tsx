import { Bell, CalendarClock, CalendarDays, ClipboardList, MessageCircle, MoreHorizontal, Phone, Scissors, StickyNote, User, UserX, XCircle } from "lucide-react";
import { Alert, Badge, Button, IconButton, PanelCard } from "../ui";
import Drawer from "../ui/Drawer";
import { DropdownMenu } from "../ui/Dropdown";
import RecordSummary from "./RecordSummary";
import { NOTIFY_OPTIONS, canRecordStatus, canRescheduleStatus, useApptActions } from "./ApptActions";
import { SIZE_LABEL, fmtPhone, spDate, spTime } from "./api";
import { ACTIVE_STATUSES, InfoRow, NEXT_STEP, PetAvatar, StatusBadge, StatusStepper, apptDuration, fmtDayLong, fmtDayMid, fmtDuration, fmtMoney, fmtRelDay, fmtTimeRange, useMediaQuery } from "./shared";
import type { PetAppointment } from "./types";

const NLABEL: Record<string, string> = { confirmation: "Confirmação", reminder: "Lembrete", ready: "Pronto", cancelled: "Cancelamento", rescheduled: "Remarcação", thanks: "Agradecimento" };

/** Detalhe do agendamento: gaveta lateral no desktop e "bottom sheet" no celular. Nome mantido por compatibilidade. */
export default function ApptDetailModal({ appt, onClose, onChanged, onReschedule, onRecord }: {
  appt: PetAppointment; onClose: () => void; onChanged: () => void; onReschedule: (a: PetAppointment) => void; onRecord: (a: PetAppointment) => void;
}) {
  const mobile = useMediaQuery("(max-width: 639px)");
  const p = appt.patient;
  const a = useApptActions(appt, { onChanged });
  const next = NEXT_STEP[appt.status];
  const date = spDate(appt.start_at);
  const rel = fmtRelDay(date);
  const caution = [p?.allergies && `Alergias: ${p.allergies}`, p?.vet_notes, p?.notes].filter(Boolean).join(" · ");
  const notifs = NOTIFY_OPTIONS[appt.status] ?? [];
  const hasPhotos = !!(appt.before_photo_url || appt.after_photo_url);
  const hasRecord = !!(appt.record && (appt.record.services_done?.length || Object.entries(appt.record).some(([k, v]) => k !== "services_done" && v)));

  const danger = [
    { label: "Marcar falta", icon: <UserX size={14} />, variant: "danger" as const, onClick: () => a.askStatus("no_show"), hidden: appt.status !== "confirmed" },
    { label: "Cancelar agendamento", icon: <XCircle size={14} />, variant: "danger" as const, onClick: () => a.askStatus("cancelled"), hidden: !ACTIVE_STATUSES.includes(appt.status) },
  ].filter((i) => !i.hidden);
  const canResched = canRescheduleStatus(appt.status);
  const showRecordBtn = !!next && canRecordStatus(appt.status);
  const hasSecondary = canResched || showRecordBtn || !!p?.tutor_phone || danger.length > 0;

  const footer = (
    <div className="flex w-full flex-col gap-2">
      {next ? (
        <Button size="lg" fullWidth className="h-11 text-sm" variant={next.to === "ready" || next.to === "done" ? "success" : "primary"} loading={a.busy === next.to} onClick={() => a.askStatus(next.to)}>{next.label}</Button>
      ) : canRecordStatus(appt.status) ? (
        <Button size="lg" fullWidth className="h-11 text-sm" iconLeft={<ClipboardList size={16} />} onClick={() => onRecord(appt)}>{hasRecord ? "Editar registro do atendimento" : "Registrar atendimento"}</Button>
      ) : (
        <Button size="lg" fullWidth variant="outline" className="h-11 text-sm" onClick={onClose}>Fechar</Button>
      )}
      {hasSecondary && (
        <div className="flex items-center gap-2">
          {canResched && <Button variant="outline" className="h-10 flex-1" iconLeft={<CalendarClock size={14} />} onClick={() => onReschedule(appt)}>Remarcar</Button>}
          {showRecordBtn && <Button variant="outline" className="h-10 flex-1" iconLeft={<ClipboardList size={14} />} onClick={() => onRecord(appt)}>Registro</Button>}
          {p?.tutor_phone && <Button variant="outline" className="h-10 flex-1" iconLeft={<MessageCircle size={14} />} onClick={a.openWhatsapp}>WhatsApp</Button>}
          {danger.length > 0 && <DropdownMenu placement="top-end" items={danger} trigger={<IconButton aria-label="Mais ações" variant="outline" size="lg"><MoreHorizontal size={16} /></IconButton>} />}
        </div>
      )}
    </div>
  );

  return (
    <Drawer open onClose={onClose} side={mobile ? "bottom" : "right"} width="w-full sm:w-[480px]" title="Agendamento" subtitle={`Código ${appt.code}`} footer={footer}>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <PetAvatar patient={p} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-medium text-slate-900">{p?.pet_name ?? "Pet"}</h2>
            <p className="truncate text-xs text-slate-500">{[p?.breed, p ? `Porte ${SIZE_LABEL[p.size].toLowerCase()}` : ""].filter(Boolean).join(" · ")}</p>
            <div className="mt-1.5"><StatusBadge status={appt.status} size="md" /></div>
          </div>
        </div>

        <StatusStepper status={appt.status} />

        {caution && <Alert variant="warning" title="Atenção com este pet">{caution}</Alert>}

        <PanelCard title="Atendimento" icon={CalendarDays} contentClassName="py-1">
          <InfoRow icon={<CalendarDays size={15} />} label="Quando">
            <span className="font-medium">{rel ? `${rel} · ` : ""}{fmtDayLong(date)}</span>
            <span className="block text-slate-600 tabular-nums">{fmtTimeRange(appt)} · {fmtDuration(apptDuration(appt))}</span>
          </InfoRow>
          <InfoRow icon={<Scissors size={15} />} label="Serviço">
            <span className="font-medium">{appt.service?.name ?? "—"}</span> · <span className="tabular-nums">{fmtMoney(appt.price)}</span>
            {appt.professional && <span className="block text-slate-600">com {appt.professional.name}</span>}
          </InfoRow>
          {appt.notes && <InfoRow icon={<StickyNote size={15} />} label="Observações do agendamento">{appt.notes}</InfoRow>}
        </PanelCard>

        <PanelCard title="Tutor" icon={User} contentClassName="py-1">
          <InfoRow icon={<User size={15} />} label="Nome">{p?.tutor_name ?? "—"}</InfoRow>
          <InfoRow icon={<Phone size={15} />} label="Telefone / WhatsApp">
            <span className="tabular-nums">{p ? fmtPhone(p.tutor_phone) : "—"}</span>
          </InfoRow>
        </PanelCard>

        {hasPhotos && (
          <div className="grid grid-cols-2 gap-2">
            {([["Antes", appt.before_photo_url], ["Depois", appt.after_photo_url]] as const).map(([l, u]) => u && (
              <figure key={l}><img src={u} alt={`Foto ${l.toLowerCase()} do atendimento`} className="aspect-[4/3] w-full rounded-lg border border-slate-200 object-cover" /><figcaption className="mt-1 text-center text-[11px] text-slate-500">{l}</figcaption></figure>
            ))}
          </div>
        )}

        {canRecordStatus(appt.status) && (
          <PanelCard title="Registro do atendimento" icon={ClipboardList}
            action={<Button size="xs" variant="outline" onClick={() => onRecord(appt)}>{hasRecord ? "Editar" : "Preencher"}</Button>}>
            {hasRecord ? <RecordSummary r={appt.record} /> : <p className="text-xs text-slate-500">Ainda sem registro. Anote o que foi feito, produtos usados, comportamento e o retorno sugerido: fica no histórico do pet.</p>}
          </PanelCard>
        )}

        {(notifs.length > 0 || !!appt.notifications?.length) && (
          <PanelCard title="Avisos ao tutor" icon={Bell}>
            {notifs.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {notifs.map((n) => <Button key={n.type} size="sm" variant="outline" iconLeft={<Bell size={14} />} loading={a.busy === n.type} onClick={() => void a.notify(n.type)}>{n.label}</Button>)}
              </div>
            )}
            {!!appt.notifications?.length && (
              <ul className={`divide-y divide-slate-100 ${notifs.length ? "mt-3" : ""}`}>
                {[...appt.notifications].reverse().map((n, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <span className="min-w-0 truncate text-slate-700">{NLABEL[n.type] ?? n.type} · {n.via === "whatsapp" ? "WhatsApp" : "link"}</span>
                    <span className="flex shrink-0 items-center gap-2 tabular-nums text-slate-500">{fmtDayMid(spDate(n.at))}, {spTime(n.at)}<Badge color={n.ok ? "success" : "danger"}>{n.ok ? "enviado" : "falhou"}</Badge></span>
                  </li>
                ))}
              </ul>
            )}
          </PanelCard>
        )}

        <p className="text-[11px] text-slate-400">Criado {appt.source === "public" ? "pela página de agendamento" : "pelo painel"}.</p>
      </div>
      {a.confirmNode}
    </Drawer>
  );
}
