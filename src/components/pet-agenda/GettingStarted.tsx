import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ExternalLink, Link2, ListChecks, X } from "lucide-react";
import { Badge, Button, IconButton, PanelCard, useToast } from "../ui";
import { ProgressBar, useBookingLink, useMediaQuery } from "./shared";
import type { PetProfessional, PetService, ScheduleSettings } from "./types";

const BASE = "/admin/agenda-pet";
const SHARED_KEY = "pet_agenda_page_shared";
const DISMISS_KEY = "pet_agenda_checklist_dismissed";

interface Step { id: string; title: string; hint: string; done: boolean; cta: string; run: () => void }

/**
 * Checklist "Comece por aqui" da primeira vez: serviços, profissionais, horários e compartilhar a página.
 * Os 3 primeiros passos são detectados pela API; o 4º fica concluído quando o link é copiado/aberto neste navegador.
 * Some sozinho quando tudo estiver pronto (ou se a pessoa dispensar).
 */
export default function GettingStarted({ services, professionals, settings }: { services: PetService[] | null; professionals: PetProfessional[] | null; settings: ScheduleSettings | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const link = useBookingLink();
  const wide = useMediaQuery("(min-width: 1024px)");
  const [shared, setShared] = useState(() => localStorage.getItem(SHARED_KEY) === "1");
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === "1");

  if (!services || !professionals || !settings || dismissed) return null;

  const markShared = () => { localStorage.setItem(SHARED_KEY, "1"); setShared(true); };
  const copy = async () => {
    if (!link) { navigate(`${BASE}/pagina`); return; }
    try { await navigator.clipboard.writeText(link); toast.success("Link copiado. Agora é só enviar para seus clientes."); markShared(); }
    catch { toast.error("Não foi possível copiar. Abra a aba Página para pegar o link."); }
  };

  const steps: Step[] = [
    { id: "services", title: "Cadastre seus serviços", hint: "Banho, tosa, hidratação… com preço e duração.", done: services.some((s) => s.is_active), cta: "Cadastrar serviço", run: () => navigate(`${BASE}/servicos`) },
    { id: "pros", title: "Cadastre quem atende", hint: "Cada profissional ganha a própria coluna na agenda.", done: professionals.some((p) => p.is_active), cta: "Cadastrar profissional", run: () => navigate(`${BASE}/profissionais`) },
    { id: "hours", title: "Defina os horários de atendimento", hint: "Os dias e horas em que a loja recebe pets.", done: Object.values(settings.weekly_hours || {}).some((r) => Array.isArray(r) && r.length > 0), cta: "Definir horários", run: () => navigate(`${BASE}/horarios`) },
    { id: "share", title: "Compartilhe a página de agendamento", hint: "Envie o link no WhatsApp e coloque na bio do Instagram.", done: shared, cta: "Copiar link", run: () => void copy() },
  ];
  const dismiss = () => { localStorage.setItem(DISMISS_KEY, "1"); setDismissed(true); };
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;
  const firstPending = steps.find((s) => !s.done)?.id;

  return (
    <PanelCard title="Comece por aqui" icon={ListChecks}
      description={`${doneCount} de ${steps.length} passos concluídos`}
      action={wide ? (
        <div className="flex items-center gap-3">
          <ProgressBar value={doneCount} max={steps.length} label="Progresso da configuração" className="w-40" />
          <IconButton aria-label="Dispensar este guia" title="Dispensar este guia" variant="ghost" size="sm" onClick={dismiss}><X size={15} /></IconButton>
        </div>
      ) : undefined}>
      {steps.some((s) => s.done) && (
        <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="Passos concluídos">
          {steps.filter((s) => s.done).map((s) => <li key={s.id}><Badge color="success" size="md" icon={<Check size={12} strokeWidth={3} />}>{s.title}</Badge></li>)}
        </ul>
      )}
      <ol className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {steps.filter((s) => !s.done).map((s) => (
          <li key={s.id} className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3">
            <span aria-hidden="true" className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[11px] font-medium text-slate-500">{steps.indexOf(s) + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-slate-900">{s.title}</p>
              <p className="mt-0.5 text-xs text-slate-500">{s.hint}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant={s.id === firstPending ? "primary" : "outline"} iconLeft={s.id === "share" ? <Link2 size={14} /> : undefined} onClick={s.run}>{s.cta}</Button>
                {s.id === "share" && link && <Button size="sm" variant="outline" iconLeft={<ExternalLink size={14} />} onClick={() => { window.open(link, "_blank", "noopener"); markShared(); }}>Abrir página</Button>}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {!wide && <div className="mt-3 flex justify-end"><Button size="xs" variant="ghost" onClick={dismiss}>Dispensar guia</Button></div>}
    </PanelCard>
  );
}
