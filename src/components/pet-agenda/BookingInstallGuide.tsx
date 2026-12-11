// "Instalar como app no celular": passo a passo para Android e iPhone + cópia das instruções para o cliente.
import { Apple, Check, Copy, Smartphone } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, PanelCard, useToast } from "../ui";
import { readableOn } from "./BookingPhonePreview";

const ANDROID = [
  "Abra o link da página no Chrome.",
  "Toque em “Instalar app” na própria página (ou no menu ⋮ do navegador, em “Instalar aplicativo”).",
  "Confirme. O ícone da loja aparece na tela inicial do celular.",
];
const IPHONE = [
  "Abra o link da página no Safari.",
  "Toque no botão Compartilhar (o quadrado com uma seta para cima).",
  "Escolha “Adicionar à Tela de Início” e confirme. O ícone da loja aparece na tela inicial.",
];

function Steps({ title, icon, steps }: { title: string; icon: ReactNode; steps: string[] }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
      <p className="mb-3 flex items-center gap-2 text-[13px] font-medium text-slate-900">{icon}{title}</p>
      <ol className="space-y-3">
        {steps.map((t, i) => (
          <li key={i} className="flex items-start gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-blue-100 bg-blue-50 text-xs font-semibold tabular-nums text-blue-700" aria-hidden="true">{i + 1}</span>
            <span className="min-w-0 pt-0.5 text-xs leading-relaxed text-slate-700"><span className="sr-only">Passo {i + 1}: </span>{t}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function BookingInstallGuide({ link, logoUrl, storeName, accent }: { link: string; logoUrl?: string | null; storeName?: string; accent: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const text = [
      `Agende seu horário${storeName ? ` na ${storeName}` : ""}: ${link}`,
      "",
      "Para instalar como app no celular:",
      "Android (Chrome): abra o link e toque em “Instalar app” (ou no menu ⋮ > Instalar aplicativo).",
      "iPhone (Safari): abra o link, toque em Compartilhar e depois em “Adicionar à Tela de Início”.",
    ].join("\n");
    try { await navigator.clipboard.writeText(text); setCopied(true); toast.success("Instruções copiadas. É só colar na conversa com o cliente."); setTimeout(() => setCopied(false), 2000); }
    catch { toast.error("Não foi possível copiar. Selecione o texto e copie manualmente."); }
  };

  return (
    <PanelCard icon={Smartphone} title="Instalar como app no celular" description="O cliente abre o link e instala a página como um aplicativo, sem passar por loja de apps."
      action={<Button variant="outline" size="sm" className="max-sm:h-11" iconLeft={copied ? <Check size={14} /> : <Copy size={14} />} onClick={copy} disabled={!link}>{copied ? "Copiado" : "Copiar instruções"}</Button>}>
      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-lg border border-blue-100 bg-blue-50/60 p-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white bg-white shadow-sm" style={logoUrl ? undefined : { background: accent }}>
            {logoUrl ? <img src={logoUrl} alt="Ícone do app" className="h-full w-full object-contain p-1" />
              : <span className="text-lg font-semibold" style={{ color: readableOn(accent) }}>{(storeName || "P").trim().charAt(0).toUpperCase()}</span>}
          </div>
          <p className="min-w-0 text-xs leading-relaxed text-slate-600">
            <span className="font-medium text-slate-800">O ícone do app é a logo da sua loja.</span> Você troca em Minha Loja. Sem logo, usamos a inicial do nome sobre a cor da marca.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Steps title="Android (Chrome)" icon={<Smartphone size={15} className="text-slate-500" />} steps={ANDROID} />
          <Steps title="iPhone (Safari)" icon={<Apple size={15} className="text-slate-500" />} steps={IPHONE} />
        </div>
      </div>
    </PanelCard>
  );
}
