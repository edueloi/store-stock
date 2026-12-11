import { useEffect, useMemo, useState } from "react";
import { Search, UserPlus, X, PawPrint } from "lucide-react";
import { Modal, ModalFooter, Button, Input, Select, Textarea, useToast } from "../ui";
import SlotPicker from "./SlotPicker";
import { api, errMsg, fmtPhone, digits, money, SIZE_LABEL, SPECIES_EMOJI, SPECIES_LABEL } from "./api";
import type { PetPatient, PetProfessional, PetService, Size, Species } from "./types";

interface Props { date: string; services: PetService[]; professionals: PetProfessional[]; onClose: () => void; onDone: (date: string) => void }

export default function NewAppointmentModal({ date: initialDate, services, professionals, onClose, onDone }: Props) {
  const toast = useToast();
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<PetPatient[]>([]);
  const [searching, setSearching] = useState(false);
  const [patient, setPatient] = useState<PetPatient | null>(null);
  const [f, setF] = useState({ tutor_name: "", tutor_phone: "", pet_name: "", species: "dog" as Species, breed: "", size: "medium" as Size });
  const [serviceId, setServiceId] = useState("");
  const [profId, setProfId] = useState("");
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [force, setForce] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mode !== "existing" || patient) return;
    let alive = true;
    const t = setTimeout(() => {
      setSearching(true);
      api<PetPatient[]>(`/pets?search=${encodeURIComponent(search)}`)
        .then((d) => alive && setResults(Array.isArray(d) ? d.slice(0, 8) : []))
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

  const valid = (patient || (mode === "new" && f.tutor_name.trim() && digits(f.tutor_phone).length >= 10 && f.pet_name.trim())) && svc && date && time;

  const save = async () => {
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
    <Modal isOpen onClose={onClose} size="lg" mobileStyle="bottom-sheet" title="Novo agendamento" subtitle="Escolha o pet, o serviço e um horário livre"
      footer={<ModalFooter align="between">
        <label className="flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> Encaixe (ignorar regras de horário)</label>
        <div className="flex gap-2"><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving} disabled={!valid}>Agendar</Button></div>
      </ModalFooter>}>
      <div className="space-y-5">
        <section aria-label="Pet e tutor" className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800"><PawPrint size={16} className="text-blue-600" /> Pet e tutor</h3>
            {!patient && (
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
                {(["existing", "new"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-md px-3 py-1.5 ${mode === m ? "bg-white text-blue-700 shadow-sm" : "text-slate-500"}`}>
                    {m === "existing" ? "Já cadastrado" : "Novo pet"}
                  </button>
                ))}
              </div>
            )}
          </div>
          {patient ? (
            <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3">
              <span className="text-2xl">{SPECIES_EMOJI[patient.species]}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-slate-900">{patient.pet_name}</p>
                <p className="truncate text-xs text-slate-600">{patient.tutor_name} · {fmtPhone(patient.tutor_phone)} · {SIZE_LABEL[patient.size]}</p>
              </div>
              <button type="button" aria-label="Trocar pet" onClick={() => { setPatient(null); setServiceId(""); }} className="rounded-lg p-2 text-slate-500 hover:bg-white"><X size={16} /></button>
            </div>
          ) : mode === "existing" ? (
            <div className="space-y-2">
              <Input aria-label="Buscar pet ou tutor" iconLeft={<Search size={16} />} placeholder="Buscar por pet, tutor ou telefone…" value={search} onChange={(e) => setSearch(e.target.value)} />
              <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {searching && <p className="p-3 text-sm text-slate-500">Buscando…</p>}
                {!searching && results.length === 0 && (
                  <div className="p-4 text-center text-sm text-slate-500">Nenhum pet encontrado. <button type="button" className="font-semibold text-blue-600" onClick={() => setMode("new")}>Cadastrar novo</button></div>
                )}
                {results.map((p) => (
                  <button key={p.id} type="button" onClick={() => setPatient(p)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-blue-50">
                    <span className="text-xl">{SPECIES_EMOJI[p.species]}</span>
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{p.pet_name}</span><span className="block truncate text-xs text-slate-500">{p.tutor_name} · {fmtPhone(p.tutor_phone)}</span></span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="Nome do tutor" value={f.tutor_name} onChange={(e) => setF({ ...f, tutor_name: e.target.value })} />
              <Input label="WhatsApp do tutor" inputMode="tel" placeholder="(11) 99999-9999" value={f.tutor_phone} onChange={(e) => setF({ ...f, tutor_phone: e.target.value })} />
              <Input label="Nome do pet" iconLeft={<UserPlus size={16} />} value={f.pet_name} onChange={(e) => setF({ ...f, pet_name: e.target.value })} />
              <Input label="Raça" value={f.breed} onChange={(e) => setF({ ...f, breed: e.target.value })} />
              <Select label="Espécie" value={f.species} onChange={(e) => setF({ ...f, species: e.target.value as Species })} options={(["dog", "cat", "other"] as Species[]).map((s) => ({ value: s, label: SPECIES_LABEL[s] }))} />
              <Select label="Porte" value={f.size} onChange={(e) => setF({ ...f, size: e.target.value as Size })} options={(["small", "medium", "large"] as Size[]).map((s) => ({ value: s, label: SIZE_LABEL[s] }))} />
            </div>
          )}
        </section>

        <section aria-label="Serviço" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select label="Serviço" value={serviceId} placeholder="Selecione…" onChange={(e) => { setServiceId(e.target.value); setProfId(""); setTime(""); }}
            options={activeServices.map((s) => ({ value: s.id, label: `${s.name} · ${s.duration_min} min` }))} />
          <Select label="Profissional (opcional)" value={profId} onChange={(e) => { setProfId(e.target.value); setTime(""); }}
            options={[{ value: "", label: "Sem preferência" }, ...profs.map((p) => ({ value: p.id, label: p.name }))]} />
          {svc && <p className="text-sm text-slate-600 sm:col-span-2">Valor: <strong className="text-slate-900">{money(price)}</strong> · duração {svc.duration_min} min</p>}
        </section>

        <section aria-label="Data e horário">
          <SlotPicker serviceId={svc?.id ?? null} professionalId={profId ? Number(profId) : null} date={date} onDate={(d) => { setDate(d); setTime(""); }} time={time} onPick={(s) => setTime(s.time)} />
        </section>

        <Textarea label="Observações" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: pet tem medo do secador" />
      </div>
    </Modal>
  );
}
