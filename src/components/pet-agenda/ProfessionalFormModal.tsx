import { useRef, useState } from "react";
import { Palette, Scissors, UserRound } from "lucide-react";
import { Alert, Button, Input, Modal, ModalFooter, PanelCard, Switch, useToast } from "../ui";
import { Checkbox } from "../ui/Checkbox";
import { Radio, RadioGroup } from "../ui/Radio";
import { api, errMsg, money } from "./api";
import { ColorSwatches, fmtDuration } from "./CadastrosUi";
import { PROF_DEFAULT_COLOR, ProfAvatar } from "./ProfessionalCard";
import { minPrice } from "./ServicesParts";
import type { PetProfessional, PetService } from "./types";

const SPECIALTIES = ["Banhista", "Tosador(a)", "Banho e tosa", "Veterinário(a)", "Recepção"];

export default function ProfessionalFormModal({ prof, services, onClose, onSaved }: { prof: PetProfessional | null; services: PetService[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: prof?.name ?? "", specialty: prof?.specialty ?? "", color: prof?.color ?? PROF_DEFAULT_COLOR, active: prof?.is_active ?? true });
  const [all, setAll] = useState(!prof?.service_ids);
  const [ids, setIds] = useState<number[]>(prof?.service_ids ?? []);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const toggle = (id: number) => setIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const nameErr = (submitted || touched) && !f.name.trim() ? "Informe o nome do profissional." : undefined;
  const svcErr = submitted && !all && ids.length === 0 ? "Marque pelo menos um serviço, ou escolha “Faz todos os serviços”." : undefined;

  const save = async () => {
    if (savingRef.current) return;
    setSubmitted(true);
    if (!f.name.trim() || (!all && ids.length === 0)) { toast.error("Revise os campos destacados."); return; }
    savingRef.current = true; setSaving(true);
    try {
      const known = new Set(services.map((s) => s.id));
      await api(prof ? `/professionals/${prof.id}` : "/professionals", {
        method: prof ? "PUT" : "POST",
        body: { name: f.name.trim(), specialty: f.specialty.trim() || null, color: f.color, is_active: f.active, service_ids: all ? null : ids.filter((id) => known.has(id)) },
      });
      toast.success(prof ? "Profissional atualizado." : "Profissional cadastrado.");
      onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { savingRef.current = false; setSaving(false); }
  };

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} size="md" mobileStyle="fullscreen" title={prof ? `Editar ${prof.name}` : "Novo profissional"}
      subtitle="Cada profissional tem a própria coluna na agenda"
      footer={<ModalFooter><Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button><Button onClick={save} loading={saving}>{prof ? "Salvar alterações" : "Cadastrar"}</Button></ModalFooter>}>
      <div className="space-y-3">
        <PanelCard title="Quem é" icon={UserRound}>
          <div className="flex items-start gap-3">
            <ProfAvatar name={f.name} color={f.color} photo={prof?.photo_url} size="lg" dim={!f.active} />
            <div className="min-w-0 flex-1 space-y-3">
              <Input label="Nome" value={f.name} placeholder="Ex.: Ana" maxLength={120} showCount={false} onChange={(e) => setF({ ...f, name: e.target.value })} onBlur={() => setTouched(true)} error={nameErr} autoComplete="off" />
              <Input label="Especialidade (opcional)" value={f.specialty} placeholder="Ex.: Tosador(a)" maxLength={120} showCount={false} onChange={(e) => setF({ ...f, specialty: e.target.value })} />
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Sugestões de especialidade">
            {SPECIALTIES.map((s) => <Button key={s} size="xs" variant={f.specialty === s ? "primary" : "outline"} className="h-9 sm:h-7" onClick={() => setF({ ...f, specialty: f.specialty === s ? "" : s })}>{s}</Button>)}
          </div>
        </PanelCard>

        <PanelCard title="Cor na agenda" description="Identifica os atendimentos desta pessoa na agenda do dia e da semana" icon={Palette}>
          <ColorSwatches label="Escolha uma cor" value={f.color} onChange={(color) => setF({ ...f, color })} />
        </PanelCard>

        <PanelCard title="Serviços que realiza" description="O cliente só vê horários desta pessoa para os serviços marcados" icon={Scissors}>
          <div className="space-y-3">
            <RadioGroup label="Quem faz o quê" error={svcErr}>
              <Radio variant="card" value="all" checked={all} onChange={() => setAll(true)} label="Faz todos os serviços" description="Inclui os que você criar depois" />
              <Radio variant="card" value="some" checked={!all} onChange={() => setAll(false)} label="Só alguns serviços" description="Marque abaixo os que realiza" />
            </RadioGroup>
            {!all && (
              services.length === 0 ? <Alert variant="info">Você ainda não tem serviços. Cadastre-os na aba Serviços para escolher aqui.</Alert> : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500">{ids.length} de {services.length} marcados</p>
                    <div className="flex gap-1"><Button size="xs" variant="ghost" onClick={() => setIds(services.map((s) => s.id))}>Marcar todos</Button><Button size="xs" variant="ghost" onClick={() => setIds([])}>Limpar</Button></div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {services.map((s) => (
                      <Checkbox key={s.id} variant="card" checked={ids.includes(s.id)} onChange={() => toggle(s.id)} label={s.name} description={`${fmtDuration(s.duration_min)} · ${money(minPrice(s))}${s.is_active ? "" : " · inativo"}`} />
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        </PanelCard>

        <PanelCard>
          <Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} label="Profissional ativo" description="Desligado, não recebe novos agendamentos e some das colunas da agenda." />
        </PanelCard>
      </div>
    </Modal>
  );
}
