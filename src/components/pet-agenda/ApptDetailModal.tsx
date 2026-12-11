import { Bell, Clock, Phone, Scissors, StickyNote, User } from "lucide-react";
import { Modal } from "../ui";
import ApptActions from "./ApptActions";
import RecordSummary from "./RecordSummary";
import { apptDuration, fmtLong, fmtPhone, money, spDate, spTime, SPECIES_EMOJI, SIZE_LABEL, STATUS, fmtShort } from "./api";
import type { PetAppointment } from "./types";

const NLABEL: Record<string, string> = { confirmation: "Confirmação", reminder: "Lembrete", ready: "Pronto", cancelled: "Cancelamento", rescheduled: "Remarcação", thanks: "Agradecimento" };

export default function ApptDetailModal({ appt, onClose, onChanged, onReschedule, onRecord }: {
  appt: PetAppointment; onClose: () => void; onChanged: () => void; onReschedule: (a: PetAppointment) => void; onRecord: (a: PetAppointment) => void;
}) {
  const st = STATUS[appt.status];
  const p = appt.patient;
  const row = (icon: React.ReactNode, text: React.ReactNode) => <div className="flex items-start gap-2.5 text-sm text-slate-700"><span className="mt-0.5 text-slate-400">{icon}</span><span className="min-w-0">{text}</span></div>;
  const alert = [p?.allergies && `Alergias: ${p.allergies}`, p?.notes].filter(Boolean).join(" · ");
  return (
    <Modal isOpen onClose={onClose} size="sm" mobileStyle="bottom-sheet" title={`${p ? SPECIES_EMOJI[p.species] : "🐾"} ${p?.pet_name ?? "Agendamento"}`}
      subtitle={p ? `${p.breed ? p.breed + " · " : ""}Porte ${SIZE_LABEL[p.size].toLowerCase()}` : undefined}>
      <div className="space-y-4">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${st.chip}`}><span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />{st.label}</span>
        <div className="space-y-2.5">
          {row(<Clock size={15} />, <><strong>{fmtLong(spDate(appt.start_at))}</strong><br />{spTime(appt.start_at)} – {spTime(appt.end_at)} ({apptDuration(appt)} min)</>)}
          {row(<Scissors size={15} />, <>{appt.service?.name} · <strong>{money(appt.price)}</strong>{appt.professional && <> · com {appt.professional.name}</>}</>)}
          {p && row(<User size={15} />, p.tutor_name)}
          {p && row(<Phone size={15} />, fmtPhone(p.tutor_phone))}
          {appt.notes && row(<StickyNote size={15} />, appt.notes)}
          {alert && row(<StickyNote size={15} className="text-amber-500" />, <span className="text-amber-800">{alert}</span>)}
        </div>
        {(appt.before_photo_url || appt.after_photo_url) && (
          <div className="grid grid-cols-2 gap-2">
            {[["Antes", appt.before_photo_url], ["Depois", appt.after_photo_url]].map(([l, u]) => u && <figure key={l}><img src={u} alt={`Foto ${l}`} className="aspect-[4/3] w-full rounded-xl object-cover" /><figcaption className="mt-0.5 text-center text-[11px] text-slate-400">{l}</figcaption></figure>)}
          </div>
        )}
        <RecordSummary r={appt.record} />
        <p className="text-xs text-slate-400">Origem: {appt.source === "public" ? "página de agendamento" : "painel"}</p>
        <ApptActions appt={appt} onChanged={() => { onChanged(); onClose(); }} onReschedule={onReschedule} onRecord={onRecord} />
        {!!appt.notifications?.length && (
          <div className="border-t border-slate-100 pt-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400"><Bell size={12} /> Mensagens enviadas</p>
            <ul className="space-y-1 text-xs text-slate-600">
              {[...appt.notifications].reverse().map((n, i) => (
                <li key={i} className="flex items-center justify-between gap-2"><span>{NLABEL[n.type] ?? n.type} · {n.via === "whatsapp" ? "WhatsApp" : "link"}</span><span className={n.ok ? "text-emerald-600" : "text-rose-600"}>{n.ok ? "ok" : "falhou"} · {fmtShort(spDate(n.at))} {spTime(n.at)}</span></li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
