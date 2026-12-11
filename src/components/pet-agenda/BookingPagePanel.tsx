// Página de agendamento: link/QR Code para divulgar, aparência (com prévia ao vivo), instalação como app e atalho para as mensagens.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Check, Copy, Download, ExternalLink, Eye, EyeOff, Globe, ImagePlus, Link2, MessageCircle, Palette, Send, Share2, Trash2 } from "lucide-react";
import { Alert, Badge, Button, ContentCard, Divider, Input, PanelCard, SectionTitle, Textarea, useToast } from "../ui";
import { cn } from "@/src/lib/utils";
import { api, errMsg } from "./api";
import BookingInstallGuide from "./BookingInstallGuide";
import BookingPhonePreview from "./BookingPhonePreview";
import { ConfigLoadError, ConfigSaveBar, ConfigSkeleton, SettingRow, TouchSwitch, useSettingsForm, useTenantInfo } from "./ConfigShared";
import type { PetService } from "./types";

const KEYS = ["page_title", "page_intro", "cover_url", "accent_color", "booking_enabled"] as const;
const PALETTE = ["#2563eb", "#7c3aed", "#db2777", "#e11d48", "#ea580c", "#ca8a04", "#16a34a", "#0d9488", "#0891b2", "#475569"];
const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const COVER_MAX_MB = 5;
const DEFAULT_INTRO = "Escolha o serviço e o melhor horário para o seu pet.";

let qrModule: Promise<any> | null = null;
const loadQr = () => (qrModule ??= import("qrcode").then((m) => m.default || m));

function Qr({ text, size = 176 }: { text: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    loadQr().then((qr) => { if (alive && ref.current) qr.toCanvas(ref.current, text, { width: size, margin: 1 }, () => {}); });
    return () => { alive = false; };
  }, [text, size]);
  return <canvas ref={ref} width={size} height={size} style={{ width: size, height: size }} aria-label="QR Code da página de agendamento" role="img" />;
}

function AccentPicker({ value, storeColor, onChange }: { value: string | null | undefined; storeColor: string; onChange: (c: string | null) => void }) {
  const current = (value || "").toLowerCase();
  const custom = !!current && !PALETTE.includes(current);
  return (
    <div className="space-y-2">
      <div>
        <p className="ds-label">Cor de destaque</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">Usada nos botões e destaques da página e na cor do app instalado no celular.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Cores de destaque">
        {PALETTE.map((c) => {
          const active = current === c;
          return (
            <button key={c} type="button" aria-label={`Usar a cor ${c}`} aria-pressed={active} onClick={() => onChange(c)} style={{ background: c }}
              className={cn("flex h-9 w-9 items-center justify-center rounded-full border-2 transition max-sm:h-11 max-sm:w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60 focus-visible:ring-offset-2", active ? "border-slate-900" : "border-white ring-1 ring-slate-200 hover:scale-105")}>
              {active && <Check size={16} className="text-white drop-shadow" aria-hidden="true" />}
            </button>
          );
        })}
        <label className={cn("relative flex h-9 w-9 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 max-sm:h-11 max-sm:w-11", custom ? "border-slate-900" : "border-white ring-1 ring-slate-200")}
          style={{ background: custom ? current : "conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)" }} title="Escolher outra cor">
          <span className="sr-only">Escolher outra cor</span>
          {custom && <Check size={16} className="text-white drop-shadow" aria-hidden="true" />}
          <input type="color" value={custom ? current : "#2563eb"} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label="Escolher outra cor" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs" variant={value ? "outline" : "secondary"} className="max-sm:h-11" disabled={!value} onClick={() => onChange(null)}>
          <span className="h-3 w-3 rounded-full border border-slate-200" style={{ background: storeColor }} aria-hidden="true" />Usar a cor da loja
        </Button>
        {!value && <span className="text-[11px] text-slate-500">Usando a cor da loja</span>}
      </div>
    </div>
  );
}

export default function BookingPagePanel() {
  const toast = useToast();
  const navigate = useNavigate();
  const f = useSettingsForm(KEYS);
  const tenant = useTenantInfo();
  const [services, setServices] = useState<PetService[]>([]);
  const [uploading, setUploading] = useState(false);
  const [coverError, setCoverError] = useState("");
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<PetService[]>("/services").then((d) => setServices(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  if (f.error) return <ConfigLoadError title="Não foi possível carregar a página de agendamento" message={f.error} onRetry={f.retry} />;
  if (!f.s) return <ConfigSkeleton cards={3} />;
  const s = f.s;

  const link = tenant.slug ? `${window.location.origin}/s/${tenant.slug}/agendar` : "";
  const storeColor = tenant.primary_color || "#2563eb";
  const accent = s.accent_color || storeColor;
  const title = s.page_title?.trim() || tenant.name || "Agende seu horário";
  const shareText = `Agende o horário do seu pet${tenant.name ? ` na ${tenant.name}` : ""}: ${link}`;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); toast.success("Link copiado."); setTimeout(() => setCopied(false), 2000); }
    catch { toast.error("Não foi possível copiar. Selecione o link e copie manualmente."); }
  };
  const share = async () => {
    try { await navigator.share({ title, text: `Agende o horário do seu pet${tenant.name ? ` na ${tenant.name}` : ""}.`, url: link }); }
    catch (e) { if ((e as Error)?.name !== "AbortError") toast.error("Não foi possível abrir o compartilhamento."); }
  };
  const downloadQr = async () => {
    try {
      const qr = await loadQr();
      const url: string = await qr.toDataURL(link, { width: 1024, margin: 2 });
      const a = document.createElement("a");
      a.href = url; a.download = `qrcode-agendamento${tenant.slug ? `-${tenant.slug}` : ""}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      toast.success("QR Code baixado. Imprima e cole no balcão.");
    } catch { toast.error("Não foi possível gerar o QR Code."); }
  };
  const upload = async (file: File) => {
    setCoverError("");
    if (!COVER_TYPES.includes(file.type)) { setCoverError("Use uma imagem JPG, PNG ou WebP."); return; }
    if (file.size > COVER_MAX_MB * 1024 * 1024) { setCoverError(`A imagem tem ${(file.size / 1048576).toFixed(1).replace(".", ",")} MB. O limite é ${COVER_MAX_MB} MB.`); return; }
    setUploading(true);
    try {
      const form = new FormData(); form.append("image", file);
      const res = await fetch("/api/upload/banner", { method: "POST", headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }, body: form });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Falha no envio da imagem");
      f.patch({ cover_url: d.url });
    } catch (e) { setCoverError(errMsg(e)); } finally { setUploading(false); }
  };

  const preview = (
    <BookingPhonePreview title={title} intro={s.page_intro?.trim() || DEFAULT_INTRO} coverUrl={s.cover_url} accent={accent}
      logoUrl={tenant.logo_url} storeName={tenant.name} enabled={s.booking_enabled} services={services} />
  );

  return (
    <div className="space-y-4">
      <SectionTitle icon={Globe} title="Página de agendamento" description="O link e o QR Code que seus clientes usam para marcar horário sozinhos, a qualquer hora." />

      {/* Hero: link, compartilhar e QR Code */}
      <ContentCard padding="none" className="overflow-hidden" aria-label="Link da página">
        <div className="h-1" style={{ background: accent }} aria-hidden="true" />
        <div className="grid gap-5 p-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-6">
          <div className="flex flex-col items-center gap-2.5">
            <div className="rounded-lg border border-slate-200 bg-white p-2">{link ? <Qr text={link} /> : <div className="h-44 w-44 animate-pulse rounded bg-slate-100" />}</div>
            <Button variant="outline" size="sm" className="max-sm:h-11" iconLeft={<Download size={14} />} onClick={downloadQr} disabled={!link}>Baixar QR Code</Button>
          </div>
          <div className="min-w-0 space-y-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge color={s.booking_enabled ? "success" : "danger"} dot size="md">{s.booking_enabled ? "Página no ar" : "Agendamentos pausados"}</Badge>
              <span className="text-[11px] text-slate-500">{s.booking_enabled ? "Os clientes já conseguem agendar por este link." : "O link continua válido, mas ninguém consegue agendar."}</span>
            </div>
            <Input label="Link para divulgar" readOnly value={link || "Carregando…"} iconLeft={<Link2 size={14} />} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Button className="max-sm:h-11" iconLeft={copied ? <Check size={14} /> : <Copy size={14} />} onClick={copy} disabled={!link}>{copied ? "Copiado" : "Copiar link"}</Button>
              <Button variant="outline" className="max-sm:h-11" iconLeft={<ExternalLink size={14} />} onClick={() => window.open(link, "_blank", "noopener")} disabled={!link}>Abrir página</Button>
              {canShare && <Button variant="outline" className="max-sm:h-11" iconLeft={<Share2 size={14} />} onClick={share} disabled={!link}>Compartilhar</Button>}
              <Button variant="outline" className={cn("max-sm:h-11", canShare ? "" : "max-sm:col-span-2")} iconLeft={<Send size={14} />} disabled={!link}
                onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener")}>Enviar no WhatsApp</Button>
            </div>
            <Divider />
            <SettingRow inline title="Receber agendamentos online" hint="Desligue para pausar a página (por exemplo, nas férias) sem perder o link nem o QR Code.">
              <TouchSwitch checked={s.booking_enabled} aria-label="Receber agendamentos online" onCheckedChange={(v) => f.patch({ booking_enabled: v })} />
            </SettingRow>
          </div>
        </div>
      </ContentCard>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
        <PanelCard icon={Palette} title="Aparência da página" description="O que o cliente vê no topo da página de agendamento. Veja o resultado na prévia ao vivo." className="xl:col-start-1">
          <div className="space-y-4">
            <Input label="Título da página" className="max-sm:h-11" maxLength={120} placeholder={tenant.name || "Nome da loja"} value={s.page_title ?? ""} onChange={(e) => f.patch({ page_title: e.target.value })}
              hint="Aparece no topo e vira o nome do app instalado no celular." />
            <Textarea label="Texto de boas-vindas" maxLength={300} rows={3} placeholder={DEFAULT_INTRO} value={s.page_intro ?? ""} onChange={(e) => f.patch({ page_intro: e.target.value })}
              hint="Uma ou duas frases curtas. Fale do que você faz e como o cliente é avisado." />
            <div className="space-y-2">
              <p className="ds-label">Imagem de capa</p>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                {s.cover_url
                  ? <img src={s.cover_url} alt="Capa da página" className="h-28 w-full rounded-lg border border-slate-200 object-cover sm:w-52" />
                  : <div className="flex h-28 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-400 sm:w-52"><ImagePlus size={22} /><span className="text-[11px]">Sem capa: usamos a cor de destaque</span></div>}
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className="max-sm:h-11" loading={uploading} iconLeft={<ImagePlus size={14} />} onClick={() => fileRef.current?.click()}>{s.cover_url ? "Trocar imagem" : "Enviar imagem"}</Button>
                    {s.cover_url && <Button variant="ghost" className="max-sm:h-11" iconLeft={<Trash2 size={14} />} onClick={() => f.patch({ cover_url: null })}>Remover</Button>}
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-500">Formato paisagem, ideal 1200 × 400 px. JPG, PNG ou WebP, até {COVER_MAX_MB} MB.</p>
                  {coverError && <p role="alert" className="text-[11px] font-medium text-red-600">{coverError}</p>}
                </div>
                <input ref={fileRef} type="file" accept={COVER_TYPES.join(",")} hidden aria-label="Escolher imagem de capa" onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ""; }} />
              </div>
            </div>
            <Divider />
            <AccentPicker value={s.accent_color} storeColor={storeColor} onChange={(c) => f.patch({ accent_color: c })} />
          </div>
        </PanelCard>

        <div className="xl:col-start-2 xl:row-span-3 xl:row-start-1 xl:self-start xl:sticky xl:top-3">
          <PanelCard icon={Eye} title="Prévia ao vivo" description="Assim o cliente vê a página no celular." contentClassName={previewOpen ? "" : "max-xl:hidden"}
            action={<Button variant="outline" size="sm" className="w-full max-sm:h-11 xl:hidden" iconLeft={previewOpen ? <EyeOff size={14} /> : <Eye size={14} />} onClick={() => setPreviewOpen((v) => !v)} aria-expanded={previewOpen}>{previewOpen ? "Esconder prévia" : "Ver como o cliente vê"}</Button>}>
            <div className={cn(previewOpen ? "block" : "hidden", "xl:block")}>{preview}</div>
          </PanelCard>
        </div>

        <Alert variant="info" title="Mensagens de WhatsApp para os tutores" className="xl:col-start-1"
          action={<Button size="sm" variant="outline" className="max-sm:h-11" iconLeft={<MessageCircle size={14} />} iconRight={<ArrowRight size={14} />} onClick={() => navigate("/admin/agenda-pet/mensagens")}>Editar mensagens</Button>}>
          Confirmação, lembrete, pet pronto para buscar e mais: personalize o texto de cada aviso que o tutor recebe.
        </Alert>

        <div className="min-w-0 xl:col-start-1"><BookingInstallGuide link={link} logoUrl={tenant.logo_url} storeName={tenant.name} accent={accent} /></div>
      </div>

      <ConfigSaveBar dirty={f.dirty} saving={f.saving} onDiscard={f.discard} onSave={() => void f.save("Página de agendamento atualizada.")} />
    </div>
  );
}
