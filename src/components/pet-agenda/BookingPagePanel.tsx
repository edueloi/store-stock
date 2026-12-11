import { useEffect, useRef, useState } from "react";
import { Apple, Check, Copy, ExternalLink, ImagePlus, Save, Smartphone, Trash2 } from "lucide-react";
import { Button, EmptyState, Input, Switch, Textarea, useToast } from "../ui";
import { Link } from "react-router-dom";
import { api, errMsg } from "./api";
import { ColorField, PageHead } from "./shared";
import type { ScheduleSettings } from "./types";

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

interface TenantInfo { name?: string; slug?: string; logo_url?: string; primary_color?: string }

export default function BookingPagePanel() {
  const toast = useToast();
  const [s, setS] = useState<ScheduleSettings | null>(null);
  const [tenant, setTenant] = useState<TenantInfo>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<ScheduleSettings>("/settings").then(setS).catch((e) => setError(errMsg(e)));
    let stored: TenantInfo = {};
    try { const u = JSON.parse(localStorage.getItem("user") || "null"); if (u) stored = { slug: u.tenant_slug ?? u.slug ?? u.tenant?.slug, name: u.tenant_name ?? u.tenant?.name, logo_url: u.logo_url ?? u.tenant?.logo_url }; } catch { /* ignore */ }
    setTenant(stored);
    fetch("/api/tenant", { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then((r) => r.json()).then((t) => setTenant((c) => ({ ...c, name: t.name ?? c.name, slug: t.slug ?? c.slug, logo_url: t.logo_url ?? c.logo_url, primary_color: t.primary_color ?? t.brand_color ?? c.primary_color }))).catch(() => {});
  }, []);

  if (error) return <EmptyState title="Erro ao carregar" description={error} />;
  if (!s) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-busy="true" />;

  const link = tenant.slug ? `${window.location.origin}/s/${tenant.slug}/agendar` : "";
  const accent = s.accent_color || tenant.primary_color || "#2563eb";
  const set = (p: Partial<ScheduleSettings>) => setS({ ...s, ...p });
  const title = s.page_title || tenant.name || "Agende seu horário";

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { toast.error("Não foi possível copiar."); }
  };
  const upload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData(); form.append("image", file);
      const res = await fetch("/api/upload/banner", { method: "POST", headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }, body: form });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Falha no envio da imagem");
      set({ cover_url: d.url });
    } catch (e) { toast.error(errMsg(e)); } finally { setUploading(false); }
  };
  const save = async () => {
    setSaving(true);
    try { await api("/settings", { method: "PUT", body: s }); toast.success("Página atualizada."); } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <PageHead title="Página de agendamento" subtitle="O link que seus clientes usam para agendar sozinhos" action={<Button iconLeft={<Save size={16} />} onClick={save} loading={saving}>Salvar alterações</Button>} />

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 md:grid-cols-[auto_1fr] md:items-center" aria-label="Link público">
        <div className="mx-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">{link ? <Qr text={link} /> : <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-100" />}</div>
        <div className="min-w-0 space-y-3">
          <div><p className="text-xs font-bold uppercase tracking-wide text-slate-400">Seu link</p><p className="break-all rounded-xl bg-slate-50 px-3 py-2.5 font-mono text-sm text-slate-800">{link || "Carregando…"}</p></div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" iconLeft={copied ? <Check size={16} /> : <Copy size={16} />} onClick={copy} disabled={!link}>{copied ? "Copiado!" : "Copiar link"}</Button>
            <Button iconLeft={<ExternalLink size={16} />} onClick={() => window.open(link, "_blank", "noopener")} disabled={!link}>Abrir página</Button>
          </div>
          <Switch checked={s.booking_enabled} onCheckedChange={(v) => set({ booking_enabled: v })} label="Receber agendamentos online" description="Desligue para pausar a página sem apagar o link" />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Aparência">
          <h3 className="font-bold text-slate-900">Aparência</h3>
          <Input label="Título" placeholder={tenant.name || "Nome da loja"} value={s.page_title ?? ""} onChange={(e) => set({ page_title: e.target.value })} />
          <Textarea label="Texto de apresentação" rows={3} placeholder="Banho e tosa com carinho. Escolha o serviço e o melhor horário!" value={s.page_intro ?? ""} onChange={(e) => set({ page_intro: e.target.value })} />
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-slate-700">Imagem de capa</span>
            <div className="flex flex-wrap items-center gap-3">
              {s.cover_url ? <img src={s.cover_url} alt="Capa" className="h-20 w-36 rounded-xl border border-slate-200 object-cover" /> : <div className="flex h-20 w-36 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-300"><ImagePlus size={24} /></div>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" loading={uploading} onClick={() => fileRef.current?.click()}>{s.cover_url ? "Trocar" : "Enviar imagem"}</Button>
                {s.cover_url && <Button size="sm" variant="ghost" iconLeft={<Trash2 size={14} />} onClick={() => set({ cover_url: null })}>Remover</Button>}
              </div>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
            </div>
          </div>
          <ColorField label="Cor de destaque" value={accent} onChange={(c) => set({ accent_color: c })} />
        </section>

        <aside aria-label="Pré-visualização" className="lg:sticky lg:top-4 lg:self-start">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Pré-visualização</p>
          <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-[28px] border-[6px] border-slate-800 bg-white shadow-xl">
            <div className="h-24 bg-cover bg-center" style={{ background: s.cover_url ? `url(${s.cover_url}) center/cover` : `linear-gradient(135deg, ${accent}, ${accent}99)` }} />
            <div className="-mt-7 px-4 pb-4">
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-white shadow">{tenant.logo_url ? <img src={tenant.logo_url} alt="" className="h-full w-full object-contain" /> : <span className="text-xl font-extrabold" style={{ color: accent }}>{(tenant.name || "P").charAt(0)}</span>}</div>
              <h4 className="mt-2 text-base font-extrabold leading-tight text-slate-900">{title}</h4>
              <p className="mt-1 line-clamp-3 text-xs text-slate-500">{s.page_intro || "Escolha o serviço e o melhor horário para o seu pet."}</p>
              <div className="mt-3 space-y-1.5">
                {["Banho", "Banho e tosa"].map((n) => <div key={n} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"><span>{n}</span><span style={{ color: accent }}>R$ 60</span></div>)}
              </div>
              <div className="mt-3 rounded-xl py-2.5 text-center text-xs font-bold text-white" style={{ background: accent }}>Agendar horário</div>
              {!s.booking_enabled && <p className="mt-2 text-center text-[11px] font-semibold text-rose-600">Agendamentos pausados</p>}
            </div>
          </div>
        </aside>
      </div>

      <Link to="/admin/agenda-pet/mensagens" className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"><span>Personalize as mensagens de WhatsApp enviadas aos tutores</span><span aria-hidden>→</span></Link>

      <section className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-violet-50 p-4 sm:p-5" aria-label="Instalar como app">
        <h3 className="flex items-center gap-2 font-bold text-slate-900"><Smartphone size={18} className="text-blue-600" /> Instalar como app no celular</h3>
        <p className="mt-1 text-sm text-slate-600">Seu cliente abre o link e instala a página como um aplicativo, com a logo da sua loja como ícone. Compartilhe estas instruções:</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-white/80 p-3.5 text-sm text-slate-700"><p className="mb-1 flex items-center gap-2 font-bold text-slate-900"><Smartphone size={15} /> Android (Chrome)</p>Abra o link e toque em <strong>“Instalar app”</strong> na página (ou no menu ⋮ do navegador).</div>
          <div className="rounded-xl bg-white/80 p-3.5 text-sm text-slate-700"><p className="mb-1 flex items-center gap-2 font-bold text-slate-900"><Apple size={15} /> iPhone (Safari)</p>Abra o link, toque em <strong>Compartilhar</strong> e depois em <strong>“Adicionar à Tela de Início”</strong>.</div>
        </div>
        <p className="mt-3 text-xs text-slate-500">O ícone do app é a logo cadastrada em Configurações da loja. Sem logo, usamos a inicial do nome sobre a cor da marca.</p>
      </section>
    </div>
  );
}
