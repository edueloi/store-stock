import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus, ClipboardList, History, MessageCircle, Pencil, StickyNote, Clock, UserRound, PawPrint } from "lucide-react";
import { Alert, Badge, Button, ContentCard, DetailField, EmptyState, ModalFooter, Modal, PanelCard, StatCard, StatGrid, Tabs } from "../ui";
import { api, errMsg, fmtDateBR, fmtPhone, money, SIZE_LABEL, SPECIES_LABEL, spDate, spTime, waLink } from "./api";
import { CadastrosLoadError, relFuture, relPast } from "./CadastrosUi";
import { STATUS, StatusBadge } from "./shared";
import { BEHAVIOR_LABEL, COAT_LABEL, PetAvatar, PetFlags, petAge, SIZE_HINT } from "./PetsParts";
import type { ApptRecord, PetAppointment, PetPatient } from "./types";

const TABS = [
  { id: "resumo", label: "Resumo", icon: ClipboardList },
  { id: "historico", label: "Histórico", icon: History },
  { id: "obs", label: "Observações", icon: StickyNote },
] as const;
type TabId = (typeof TABS)[number]["id"];

const fieldsClass = "grid grid-cols-1 gap-x-6 sm:grid-cols-2";

function RecordDetails({ r }: { r: ApptRecord }) {
  const rows: [string, string | undefined][] = [
    ["Banho", r.bath_type], ["Tosa", r.grooming_style], ["Pelo", r.coat_condition], ["Pele", r.skin_notes],
    ["Comportamento", r.behavior ? BEHAVIOR_LABEL[r.behavior] ?? r.behavior : undefined], ["Produtos usados", r.products_used], ["Pertences", r.belongings],
    ["Peso", r.weight_kg ? `${String(r.weight_kg).replace(".", ",")} kg` : undefined], ["Retorno sugerido", r.next_visit_days ? `em ${r.next_visit_days} dias` : undefined],
  ];
  const shown = rows.filter(([, v]) => v);
  if (!shown.length && !r.services_done?.length && !r.observations) return null;
  return (
    <div className="mt-2.5 space-y-2 rounded-lg bg-slate-50 p-2.5">
      <p className="text-[11px] font-medium text-slate-500">Registro do atendimento</p>
      {!!r.services_done?.length && <div className="flex flex-wrap gap-1">{r.services_done.map((s) => <Badge key={s} color="primary">{s}</Badge>)}</div>}
      {shown.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
          {shown.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[11px] text-slate-500">{k}</dt><dd className="break-words text-[12px] font-medium text-slate-800">{v}</dd></div>)}
        </dl>
      )}
      {r.observations && <p className="break-words text-[12px] leading-relaxed text-slate-700">{r.observations}</p>}
    </div>
  );
}

function Timeline({ items }: { items: PetAppointment[] }) {
  return (
    <ol className="relative ml-1.5 space-y-3 border-l border-slate-200 pl-4">
      {items.map((a) => {
        const date = spDate(a.start_at);
        return (
          <li key={a.id} className="relative">
            <span className={`absolute -left-[21px] top-3.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${(STATUS[a.status] ?? STATUS.pending).dot}`} aria-hidden />
            <ContentCard padding="sm">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-900">{a.service?.name ?? "Serviço"}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{fmtDateBR(date)} às {spTime(a.start_at)}{a.professional ? ` · ${a.professional.name}` : ""} · <span className="tabular-nums">{money(a.price)}</span></p>
                </div>
                <StatusBadge status={a.status} />
              </div>
              {(a.before_photo_url || a.after_photo_url) && (
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {([["Antes", a.before_photo_url], ["Depois", a.after_photo_url]] as const).map(([label, url]) => url ? (
                    <a key={label} href={url} target="_blank" rel="noreferrer" aria-label={`Abrir foto ${label.toLowerCase()} do atendimento`} className="group relative block overflow-hidden rounded-lg border border-slate-200">
                      <img src={url} alt={`${label} do atendimento`} className="aspect-[4/3] w-full object-cover transition-transform group-hover:scale-[1.02]" loading="lazy" />
                      <span className="absolute left-1.5 top-1.5"><Badge color="default" className="bg-white/90">{label}</Badge></span>
                    </a>
                  ) : null)}
                </div>
              )}
              {a.record && <RecordDetails r={a.record} />}
              {a.notes && <p className="mt-2 break-words rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">{a.notes}</p>}
              {a.status === "cancelled" && a.cancel_reason && <p className="mt-2 text-[11px] text-rose-600">Motivo do cancelamento: {a.cancel_reason}</p>}
            </ContentCard>
          </li>
        );
      })}
    </ol>
  );
}

/** Ficha do pet: abre à direita no desktop e em tela cheia no celular. */
export default function PetDetailDrawer({ id, onClose, onEdit, onSchedule }: { id: number; onClose: () => void; onEdit: (p: PetPatient) => void; onSchedule: (p: PetPatient) => void }) {
  const [pet, setPet] = useState<PetPatient | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<TabId>("resumo");
  const today = useMemo(() => spDate(new Date()), []);

  const load = useCallback(() => {
    setError(""); setPet(null);
    api<PetPatient>(`/pets/${id}`).then(setPet).catch((e) => setError(errMsg(e)));
  }, [id]);
  useEffect(() => { load(); setTab("resumo"); }, [load]);

  const appts = pet?.appointments ?? [];
  const done = appts.filter((a) => a.status === "done");
  const spent = done.reduce((s, a) => s + Number(a.price || 0), 0);
  const upcoming = appts.filter((a) => ["pending", "confirmed", "checked_in", "in_progress"].includes(a.status) && new Date(a.end_at).getTime() >= Date.now())
    .sort((x, y) => new Date(x.start_at).getTime() - new Date(y.start_at).getTime())[0];
  const age = petAge(pet?.birth_date, today);
  // Só mostra o que está preenchido; o resto vira uma dica única (evita uma lista de "Não informado").
  const optional: [string, string][] = pet ? [
    ["Raça", pet.breed ?? ""],
    ["Nascimento", pet.birth_date ? `${fmtDateBR(pet.birth_date.slice(0, 10))}${age ? ` (${age})` : ""}` : ""],
    ["Peso", pet.weight_kg ? `${String(pet.weight_kg).replace(".", ",")} kg` : ""],
    ["Tipo de pelo", pet.coat_type ? COAT_LABEL[pet.coat_type] ?? pet.coat_type : ""],
    ["Vacinas", pet.vaccines_ok == null ? "" : pet.vaccines_ok ? "Em dia" : "Pendentes"],
    ["Preferências de tosa", pet.grooming_preferences ?? ""],
  ] : [];
  const extras = optional.filter(([, v]) => v.trim());
  const missing = optional.filter(([, v]) => !v.trim()).map(([k]) => k);

  const footer = pet ? (
    <ModalFooter>
      <Button variant="outline" iconLeft={<Pencil size={14} />} onClick={() => onEdit(pet)}>Editar</Button>
      <Button variant="success" iconLeft={<MessageCircle size={14} />} onClick={() => window.open(waLink(pet.tutor_phone), "_blank", "noopener")}>WhatsApp</Button>
      <Button iconLeft={<CalendarPlus size={14} />} onClick={() => onSchedule(pet)}>Agendar</Button>
    </ModalFooter>
  ) : undefined;

  return (
    <Modal isOpen onClose={onClose} position="right" size="lg" mobileStyle="fullscreen" title={pet ? pet.pet_name : "Ficha do pet"}
      subtitle={pet ? [pet.breed || SPECIES_LABEL[pet.species], `porte ${SIZE_LABEL[pet.size].toLowerCase()}`, age].filter(Boolean).join(" · ") : undefined} footer={footer}>
      {error ? <CadastrosLoadError message={error} onRetry={load} /> : !pet ? (
        <div className="space-y-3" role="status" aria-label="Carregando ficha"><div className="h-16 animate-pulse rounded-lg bg-slate-100" /><div className="grid grid-cols-2 gap-2"><div className="h-16 animate-pulse rounded-lg bg-slate-100" /><div className="h-16 animate-pulse rounded-lg bg-slate-100" /></div><div className="h-40 animate-pulse rounded-lg bg-slate-100" /></div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <PetAvatar pet={pet} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-slate-900">Tutor: {pet.tutor_name}</p>
              <p className="text-[11px] tabular-nums text-slate-500">{fmtPhone(pet.tutor_phone)}{pet.tutor_email ? ` · ${pet.tutor_email}` : ""}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1"><Badge>{SIZE_LABEL[pet.size]}</Badge><PetFlags pet={pet} /></div>
            </div>
          </div>

          {upcoming && (
            <Alert variant="info" title={`Próximo atendimento ${relFuture(spDate(upcoming.start_at), today)}`}>
              {upcoming.service?.name ?? "Serviço"} · {fmtDateBR(spDate(upcoming.start_at))} às {spTime(upcoming.start_at)}{upcoming.professional ? ` com ${upcoming.professional.name}` : ""}
            </Alert>
          )}

          <Tabs<TabId> items={TABS.map((t) => (t.id === "historico" ? { ...t, badge: appts.length } : t))} value={tab} onChange={setTab} label={`Ficha de ${pet.pet_name}`}>
            {tab === "resumo" && (
              <div className="space-y-3">
                {pet.allergies && <Alert variant="error" title="Alergias">{pet.allergies}</Alert>}
                {pet.vaccines_ok === false && <Alert variant="warning" title="Vacinas pendentes">Confirme a carteirinha com o tutor antes do atendimento.</Alert>}
                <StatGrid cols={4}>
                  <StatCard title="Atendimentos" value={done.length} icon={Clock} color="info" />
                  <StatCard title="Total gasto" value={money(spent)} icon={ClipboardList} color="success" />
                  <StatCard title="Última visita" value={pet.last_visit_at ? relPast(spDate(pet.last_visit_at), today) : "—"} icon={History} color="default" />
                  <StatCard title="Retorno sugerido" value={pet.next_suggested_at ? relFuture(spDate(pet.next_suggested_at), today) : "—"} icon={CalendarPlus} color="purple" />
                </StatGrid>
                <PanelCard title="Sobre o pet" icon={PawPrint}>
                  <dl className={fieldsClass}>
                    <DetailField label="Espécie" value={SPECIES_LABEL[pet.species]} />
                    <DetailField label="Porte" value={`${SIZE_LABEL[pet.size]} (${SIZE_HINT[pet.size]})`} />
                    {extras.map(([label, value]) => <DetailField key={label} label={label} value={value} className={label === "Preferências de tosa" ? "sm:col-span-2" : undefined} />)}
                  </dl>
                  {missing.length > 0 && <p className="mt-2 text-[11px] text-slate-500">Ainda sem {missing.join(", ").toLowerCase()}. Complete em Editar para o tosador saber tudo antes do banho.</p>}
                </PanelCard>
                <PanelCard title="Tutor" icon={UserRound}>
                  <dl className={fieldsClass}>
                    <DetailField label="Nome" value={pet.tutor_name} />
                    <DetailField label="WhatsApp" value={fmtPhone(pet.tutor_phone)} />
                    {pet.tutor_email && <DetailField label="E-mail" value={pet.tutor_email} className="sm:col-span-2" />}
                  </dl>
                </PanelCard>
              </div>
            )}

            {tab === "historico" && (
              appts.length === 0 ? (
                <EmptyState icon={History} title="Nenhum atendimento ainda" description="Quando o pet for atendido, o registro de banho e tosa e as fotos de antes e depois aparecem aqui."
                  action={<Button size="sm" iconLeft={<CalendarPlus size={14} />} onClick={() => onSchedule(pet)}>Agendar o primeiro</Button>} />
              ) : <Timeline items={appts} />
            )}

            {tab === "obs" && (
              <div className="space-y-3">
                <PanelCard title="Comportamento e cuidados" icon={StickyNote}><NoteText text={pet.notes} empty="Nada anotado sobre o comportamento." /></PanelCard>
                <PanelCard title="Alergias" icon={StickyNote}><NoteText text={pet.allergies} empty="Nenhuma alergia informada." /></PanelCard>
                <PanelCard title="Observações do veterinário" icon={StickyNote}><NoteText text={pet.vet_notes} empty="Nenhuma observação do veterinário." /></PanelCard>
                <p className="text-[11px] text-slate-500">Para alterar, use o botão Editar.</p>
              </div>
            )}
          </Tabs>
        </div>
      )}
    </Modal>
  );
}

function NoteText({ text, empty }: { text?: string | null; empty: string }) {
  return text?.trim() ? <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-slate-800">{text}</p> : <p className="text-xs text-slate-400">{empty}</p>;
}
