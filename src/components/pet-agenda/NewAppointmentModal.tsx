import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronRight, PawPrint, Scissors, Search } from "lucide-react";
import { Alert, Button, FilterLineSegmented, FormRow, Input, Modal, ModalFooter, PanelCard, Select, Switch, Textarea, useToast } from "../ui";
import SlotPicker from "./SlotPicker";
import { api, errMsg, fmtPhone, digits, SIZE_LABEL, SPECIES_LABEL } from "./api";
import { PetAvatar, Skeleton, fmtDayMid, fmtDuration, fmtMoney } from "./shared";
import type { PetPatient, PetProfessional, PetService, Size, Species } from "./types";

interface Props {
  date: string; services: PetService[]; professionals: PetProfessional[]; onClose: () => void; onDone: (date: string) => void;
  /** Horário e profissional pré-selecionados (clique num espaço vazio da agenda). */
  initialTime?: string; initialProfessionalId?: number | null;
  /** Pet já escolhido (botão "Agendar" em Pets e tutores). */
  initialPatient?: PetPatient | null;
}

export default function NewAppointmentModal({ date: initialDate, services, professionals, onClose, onDone, initialTime = "", initialProfessionalId = null, initialPatient = null }: Props) {
  const toast = useToast();
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<PetPatient[]>([]);
  const [searching, setSearching] = useState(false);
  const [patient, setPatient] = useState<PetPatient | null>(initialPatient);
  const [f, setF] = useState({ tutor_name: "", tutor_phone: "", pet_name: "", species: "dog" as Species, breed: "", size: "medium" as Size });
  const [serviceId, setServiceId] = useState("");
  const [profId, setProfId] = useState(initialProfessionalId ? String(initialProfessionalId) : "");
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [notes, setNotes] = useState("");
  const [force, setForce] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (mode !== "existing" || patient) return;
    let alive = true;
    const t = setTimeout(() => {
      setSearching(true);
      api<PetPatient[]>(`/pets?search=${encodeURIComponent(search)}`)
        .then((d) => alive && setResults(Array.isArray(d) ? d.slice(0, 12) : []))
        .catch(() => alive && setResults([]))
        .finally(() => alive && setSearching(false));
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [search, mode, patient]);

  const species: Species | null = patient?.species ?? (mode === "new" ? f.species : null);
  const activeServices = useMemo(() => services.filter((s) => s.is_active && (!species || s.species === "all" || s.species === species)), [services, species]);
  const svc = services.find((s) => String(s.id) === serviceId);
  const profs = useMemo(() => professionals.filter((p) => p.is_active && (!svc || !p.service_ids || p.service_ids.includes(svc.id))), [professionals, svc]);
  const size = patient?.size ?? f.size;
  const price = svc ? svc.price_by_size?.[size] ?? svc.price : 0;

  const petOk = !!patient || (mode === "new" && !!f.tutor_name.trim() && digits(f.tutor_phone).length >= 10 && !!f.pet_name.trim());
  const valid = petOk && !!svc && !!date && !!time;
  const err = {
    pet: tried && !petOk ? (mode === "existing" ? "Escolha um pet da lista ou cadastre um novo." : "") : "",
    name: tried && mode === "new" && !f.tutor_name.trim() ? "Informe o nome do tutor." : "",
    phone: tried && mode === "new" && digits(f.tutor_phone).length < 10 ? "Informe o WhatsApp com DDD." : "",
    petName: tried && mode === "new" && !f.pet_name.trim() ? "Informe o nome do pet." : "",
    service: tried && !svc ? "Escolha o serviço." : "",
    time: tried && !time ? "Escolha um horário livre." : "",
  };

  const save = async () => {
    if (!valid) { setTried(true); toast.error("Confira os campos destacados."); return; }
    setSaving(true);
    try {
      const base = patient
        ? { patient_id: patient.id, tutor_name: patient.tutor_name, tutor_phone: patient.tutor_phone, pet_name: patient.pet_name, species: patient.species, size: patient.size }
        : { ...f, tutor_phone: digits(f.tutor_phone), breed: f.breed || undefined };
      await api("/appointments", { method: "POST", body: { ...base, service_id: Number(serviceId), professional_id: profId ? Number(profId) : undefined, date, time, notes: notes || undefined, status: "confirmed", force: force || undefined } });
      toast.success("Agendamento criado.");
      onDone(date);
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="lg" mobileStyle="fullscreen" title="Novo agendamento" subtitle="Escolha o pet, o serviço e um horário livre"
      footer={<ModalFooter><Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button><Button onClick={save} loading={saving} iconLeft={<CalendarDays size={14} />}>Agendar</Button></ModalFooter>}>
      <div className="space-y-4">
        <PanelCard title="Pet e tutor" icon={PawPrint}
          action={!patient ? <FilterLineSegmented<"existing" | "new"> size="sm" value={mode} onChange={setMode} options={[{ value: "existing", label: "Já cadastrado" }, { value: "new", label: "Novo pet" }]} /> : undefined}>
          {patient ? (
            <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
              <PetAvatar patient={patient} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-slate-900">{patient.pet_name}</p>
                <p className="truncate text-xs text-slate-600">{patient.tutor_name} · {fmtPhone(patient.tutor_phone)} · porte {SIZE_LABEL[patient.size].toLowerCase()}</p>
              </div>
              <Button size="xs" variant="outline" onClick={() => { setPatient(null); setServiceId(""); setProfId(""); }}>Trocar</Button>
            </div>
          ) : mode === "existing" ? (
            <div className="space-y-2">
              <Input aria-label="Buscar pet ou tutor" iconLeft={<Search size={15} />} placeholder="Buscar por pet, tutor ou telefone…" value={search} onChange={(e) => setSearch(e.target.value)} error={err.pet || undefined} />
              <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {searching && results.length === 0 && <div className="space-y-2 p-3"><Skeleton className="h-8" /><Skeleton className="h-8" /></div>}
                {!searching && results.length === 0 && (
                  <div className="p-4 text-center text-xs text-slate-500">Nenhum pet encontrado. <Button size="xs" variant="ghost" className="text-blue-600" onClick={() => setMode("new")}>Cadastrar novo pet</Button></div>
                )}
                {results.map((p) => (
                  <button key={p.id} type="button" onClick={() => { setPatient(p); setServiceId(""); }} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-blue-50 focus-visible:bg-blue-50 focus-visible:outline-none">
                    <PetAvatar patient={p} size="sm" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium text-slate-900">{p.pet_name}</span><span className="block truncate text-xs text-slate-500">{p.tutor_name} · {fmtPhone(p.tutor_phone)}</span></span>
                    <ChevronRight size={15} className="shrink-0 text-slate-300" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <FormRow cols={2}>
              <Input label="Nome do tutor" autoComplete="off" value={f.tutor_name} error={err.name || undefined} onChange={(e) => setF({ ...f, tutor_name: e.target.value })} />
              <Input label="WhatsApp do tutor" inputMode="tel" placeholder="(11) 99999-9999" value={f.tutor_phone} error={err.phone || undefined} onChange={(e) => setF({ ...f, tutor_phone: e.target.value })} />
              <Input label="Nome do pet" value={f.pet_name} error={err.petName || undefined} onChange={(e) => setF({ ...f, pet_name: e.target.value })} />
              <Input label="Raça" value={f.breed} onChange={(e) => setF({ ...f, breed: e.target.value })} />
              <Select label="Espécie" value={f.species} onChange={(e) => { setF({ ...f, species: e.target.value as Species }); setServiceId(""); }} options={(["dog", "cat", "other"] as Species[]).map((s) => ({ value: s, label: SPECIES_LABEL[s] }))} />
              <Select label="Porte" value={f.size} onChange={(e) => setF({ ...f, size: e.target.value as Size })} options={(["small", "medium", "large"] as Size[]).map((s) => ({ value: s, label: SIZE_LABEL[s] }))} />
            </FormRow>
          )}
        </PanelCard>

        <PanelCard title="Serviço" icon={Scissors}>
          <FormRow cols={2}>
            <Select label="Serviço" value={serviceId} placeholder="Selecione…" error={err.service || undefined}
              onChange={(e) => { const v = e.target.value; setServiceId(v); const s = services.find((x) => String(x.id) === v); if (profId && s && !professionals.some((p) => String(p.id) === profId && (!p.service_ids || p.service_ids.includes(s.id)))) setProfId(""); }}
              options={activeServices.map((s) => ({ value: s.id, label: `${s.name} · ${fmtDuration(s.duration_min)}` }))} />
            <Select label="Profissional (opcional)" value={profId} onChange={(e) => setProfId(e.target.value)}
              options={[{ value: "", label: "Sem preferência" }, ...profs.map((p) => ({ value: p.id, label: p.name }))]} />
          </FormRow>
          {svc && <p className="mt-3 text-xs text-slate-600">Valor <strong className="font-medium tabular-nums text-slate-900">{fmtMoney(price)}</strong> · duração {fmtDuration(svc.duration_min)}{svc.price_by_size ? ` · porte ${SIZE_LABEL[size].toLowerCase()}` : ""}</p>}
          {activeServices.length === 0 && <Alert variant="warning" className="mt-3" title="Nenhum serviço ativo">Cadastre ou ative um serviço na aba Serviços para poder agendar.</Alert>}
        </PanelCard>

        <PanelCard title="Data e horário" icon={CalendarDays}>
          <SlotPicker serviceId={svc?.id ?? null} professionalId={profId ? Number(profId) : null} date={date} onDate={(d) => { setDate(d); setTime(""); }} time={time}
            onPick={(s) => setTime(s.time)} onLoaded={(sl) => setTime((t) => (t && !force && !sl.some((s) => s.time === t) ? "" : t))} />
          {err.time && <p className="mt-2 text-[11px] font-medium text-red-500">{err.time}</p>}
        </PanelCard>

        <Textarea label="Observações" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: pet tem medo do secador" />
        <Switch checked={force} onCheckedChange={setForce} label="Encaixe" description="Ignora as regras de horário (expediente, antecedência e conflitos). Use só quando for necessário." />

        {valid && svc && (
          <Alert variant="success" title="Resumo">
            {(patient?.pet_name ?? f.pet_name)} · {svc.name} · {fmtDayMid(date)} às {time} · {fmtMoney(price)}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
