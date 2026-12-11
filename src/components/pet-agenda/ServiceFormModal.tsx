import { useRef, useState } from "react";
import { Clock, Eye, Sparkles, Wallet } from "lucide-react";
import { Button, FilterLineSegmented, Input, Modal, ModalFooter, PanelCard, Switch, Textarea, useToast } from "../ui";
import { api, errMsg } from "./api";
import { ColorSwatches, FieldGroup, fmtDuration, moneyStr, moneyTyping, parseMoney } from "./CadastrosUi";
import { hasSizePricing, SERVICE_TEMPLATES, ServicePreview, SIZE_FULL, SIZE_KEYS, SIZE_RANGE, type ServiceTemplate, type SizeKey } from "./ServicesParts";
import type { PetService } from "./types";

const DURATIONS = [15, 30, 45, 60, 90, 120];
const SPECIES = [{ value: "all", label: "Todas" }, { value: "dog", label: "Cães" }, { value: "cat", label: "Gatos" }, { value: "other", label: "Outros" }];
const PRICE_MODE = [{ value: "single", label: "Preço único" }, { value: "size", label: "Preço por porte" }];

/** Criar/editar serviço, com a prévia ao vivo de como o cliente enxerga na página de agendamento. */
export default function ServiceFormModal({ svc, draft, nextOrder, onClose, onSaved }: {
  svc: PetService | null; draft?: ServiceTemplate | null; nextOrder: number; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const src = svc ?? draft ?? null;
  const [f, setF] = useState(() => ({
    name: src?.name ?? "", description: src?.description ?? "", duration: String(src?.duration_min ?? 45),
    mode: (svc ? hasSizePricing(svc) : !!draft?.price_by_size) ? "size" : "single",
    price: moneyStr(src?.price ?? ""),
    small: moneyStr(src?.price_by_size?.small ?? ""), medium: moneyStr(src?.price_by_size?.medium ?? ""), large: moneyStr(src?.price_by_size?.large ?? ""),
    species: (svc?.species ?? draft?.species ?? "all") as PetService["species"], color: (src?.color ?? "#3b82f6") as string, active: svc?.is_active ?? true,
  }));
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  const dur = Number(f.duration);
  const bySize = f.mode === "size";
  const single = parseMoney(f.price);
  const sizeVals: Record<SizeKey, number> = { small: parseMoney(f.small), medium: parseMoney(f.medium), large: parseMoney(f.large) };

  const errors: Record<string, string> = {};
  if (!f.name.trim()) errors.name = "Dê um nome ao serviço.";
  if (!Number.isInteger(dur) || dur < 5 || dur > 720) errors.duration = "Informe entre 5 e 720 minutos.";
  else if (dur % 5 !== 0) errors.duration = "A duração precisa ser múltipla de 5 minutos.";
  if (!bySize && !(single >= 0)) errors.price = "Informe o preço (use 0 para gratuito).";
  if (bySize) for (const k of SIZE_KEYS) if (!(sizeVals[k] >= 0)) errors[k] = "Informe o preço.";
  const err = (k: string) => (submitted || touched[k] ? errors[k] : undefined);

  const previewSizes = bySize ? ({ small: sizeVals.small || 0, medium: sizeVals.medium || 0, large: sizeVals.large || 0 } as Record<SizeKey, number>) : null;
  const previewPrice = bySize ? Math.min(...SIZE_KEYS.map((k) => sizeVals[k] || 0)) : single || 0;

  const switchMode = (mode: string) => {
    if (mode === "size" && !f.small && !f.medium && !f.large && Number.isFinite(single)) set({ mode, small: f.price, medium: f.price, large: f.price });
    else set({ mode });
  };

  const applyTemplate = (t: ServiceTemplate) => set({
    name: t.name, description: t.description, duration: String(t.duration_min), color: t.color, species: t.species ?? "all",
    mode: t.price_by_size ? "size" : "single", price: moneyStr(t.price),
    small: moneyStr(t.price_by_size?.small ?? ""), medium: moneyStr(t.price_by_size?.medium ?? ""), large: moneyStr(t.price_by_size?.large ?? ""),
  });

  const save = async () => {
    if (savingRef.current) return;
    setSubmitted(true);
    if (Object.keys(errors).length) { toast.error("Revise os campos destacados."); return; }
    savingRef.current = true; setSaving(true);
    try {
      const body = {
        name: f.name.trim(), description: f.description.trim() || null, duration_min: dur, species: f.species, color: f.color, is_active: f.active,
        price: bySize ? Math.min(...SIZE_KEYS.map((k) => sizeVals[k])) : single,
        price_by_size: bySize ? { small: sizeVals.small, medium: sizeVals.medium, large: sizeVals.large } : null,
        ...(svc ? {} : { sort_order: nextOrder }),
      };
      await api(svc ? `/services/${svc.id}` : "/services", { method: svc ? "PUT" : "POST", body });
      toast.success(svc ? "Serviço atualizado." : "Serviço criado.");
      onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { savingRef.current = false; setSaving(false); }
  };

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} size="xl" mobileStyle="fullscreen" title={svc ? `Editar ${svc.name}` : "Novo serviço"}
      subtitle="Nome, duração e preço que o cliente vê ao agendar"
      footer={<ModalFooter><Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button><Button onClick={save} loading={saving}>{svc ? "Salvar alterações" : "Criar serviço"}</Button></ModalFooter>}>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-3">
          {!svc && (
            <PanelCard title="Comece por um modelo" description="Preenche nome, duração e preço de exemplo. Ajuste o que precisar." icon={Sparkles}>
              <div className="flex flex-wrap gap-1.5">
                {SERVICE_TEMPLATES.map((t) => <Button key={t.name} size="xs" variant={f.name === t.name ? "primary" : "outline"} className="h-9 sm:h-7" onClick={() => applyTemplate(t)}>{t.name}</Button>)}
              </div>
            </PanelCard>
          )}

          <PanelCard title="O serviço" icon={Sparkles}>
            <div className="space-y-3">
              <Input label="Nome" placeholder="Ex.: Banho e tosa" value={f.name} onChange={(e) => set({ name: e.target.value })} onBlur={() => touch("name")} error={err("name")} maxLength={120} showCount={false} />
              <Textarea label="Descrição (opcional)" rows={2} maxLength={160} placeholder="O que está incluso, para ajudar o cliente a escolher" value={f.description} onChange={(e) => set({ description: e.target.value })} />
              <FieldGroup label="Para quais pets">
                <FilterLineSegmented value={f.species} onChange={(v) => set({ species: v as PetService["species"] })} options={SPECIES} />
              </FieldGroup>
              <ColorSwatches label="Cor do serviço" value={f.color} onChange={(color) => set({ color })} hint="Identifica o serviço na agenda e na página de agendamento." />
            </div>
          </PanelCard>

          <PanelCard title="Duração" description="Define o tempo reservado na agenda" icon={Clock}>
            <div className="space-y-3">
              <FieldGroup label="Atalhos">
                <FilterLineSegmented value={DURATIONS.includes(dur) ? String(dur) : ""} onChange={(v) => set({ duration: v })} options={DURATIONS.map((d) => ({ value: String(d), label: fmtDuration(d) }))} />
              </FieldGroup>
              <Input label="Duração em minutos" type="number" inputMode="numeric" min={5} step={5} addonRight="min" value={f.duration} onChange={(e) => set({ duration: e.target.value })} onBlur={() => touch("duration")}
                error={err("duration")} hint={Number.isFinite(dur) && dur >= 5 ? `Reserva ${fmtDuration(dur)} na agenda` : undefined} />
            </div>
          </PanelCard>

          <PanelCard title="Preço" description="Um valor só, ou um valor para cada porte de pet" icon={Wallet}>
            <div className="space-y-3">
              <FilterLineSegmented value={f.mode} onChange={switchMode} options={PRICE_MODE} />
              {!bySize ? (
                <Input label="Preço" inputMode="decimal" placeholder="0,00" addonLeft="R$" value={f.price} onChange={(e) => set({ price: moneyTyping(e.target.value) })}
                  onBlur={() => { touch("price"); if (Number.isFinite(single)) set({ price: moneyStr(single) }); }} error={err("price")} />
              ) : (
                <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
                  {SIZE_KEYS.map((k) => (
                    <Input key={k} label={SIZE_FULL[k]} inputMode="decimal" placeholder="0,00" addonLeft="R$" hint={SIZE_RANGE[k]} value={f[k]} onChange={(e) => set({ [k]: moneyTyping(e.target.value) } as Partial<typeof f>)}
                      onBlur={() => { touch(k); if (Number.isFinite(sizeVals[k])) set({ [k]: moneyStr(sizeVals[k]) } as Partial<typeof f>); }} error={err(k)} />
                  ))}
                </div>
              )}
            </div>
          </PanelCard>

          <PanelCard>
            <Switch checked={f.active} onCheckedChange={(v) => set({ active: v })} label="Serviço ativo" description="Desligado, o serviço some da página de agendamento mas continua no histórico." />
          </PanelCard>
        </div>

        <div className="min-w-0 lg:sticky lg:top-0 lg:self-start">
          <PanelCard title="Como o cliente vê" description="Prévia na página de agendamento" icon={Eye} contentClassName="bg-stone-50/70">
            <ServicePreview name={f.name} description={f.description} duration={Number.isFinite(dur) ? dur : 0} species={f.species} color={f.color} price={previewPrice} sizes={previewSizes} />
          </PanelCard>
        </div>
      </div>
    </Modal>
  );
}
