import { CalendarDays, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, ContentCard, IconButton, Switch } from "../ui";
import { cn } from "../../lib/utils";
import type { PetProfessional, PetService } from "./types";

export const PROF_DEFAULT_COLOR = "#8b5cf6";

export function ProfAvatar({ name, color, photo, size = "md", dim }: { name: string; color?: string | null; photo?: string | null; size?: "md" | "lg"; dim?: boolean }) {
  const c = color || PROF_DEFAULT_COLOR;
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-lg font-semibold text-white", size === "lg" ? "h-14 w-14 text-xl" : "h-10 w-10 text-base", dim && "opacity-60")} style={{ background: dim ? "#94a3b8" : c }} aria-hidden>
      {photo ? <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" /> : (name.trim().charAt(0) || "?").toUpperCase()}
    </span>
  );
}

/** Serviços que o profissional realiza, em selos; `null` = faz todos. */
export function profServices(p: PetProfessional, services: PetService[]) {
  if (!p.service_ids) return null;
  return services.filter((s) => p.service_ids!.includes(s.id));
}

export interface ProfessionalCardProps {
  prof: PetProfessional;
  services: PetService[];
  today?: number; // atendimentos hoje (undefined = não carregado)
  busy?: boolean;
  onEdit: (p: PetProfessional) => void;
  onDelete: (p: PetProfessional) => void;
  onToggle: (p: PetProfessional, active: boolean) => void;
}

export default function ProfessionalCard({ prof, services, today, busy, onEdit, onDelete, onToggle }: ProfessionalCardProps) {
  const color = prof.color || PROF_DEFAULT_COLOR;
  const mine = profServices(prof, services);
  const MAX = 4;
  return (
    <ContentCard padding="none" className={cn("flex min-w-0 flex-col overflow-hidden transition-colors hover:border-blue-200", !prof.is_active && "bg-slate-50/70")}>
      <div className="h-1 w-full" style={{ background: prof.is_active ? color : "#cbd5e1" }} aria-hidden />
      <div className="flex items-start gap-3 p-3">
        <ProfAvatar name={prof.name} color={color} photo={prof.photo_url} dim={!prof.is_active} />
        <div className={cn("min-w-0 flex-1", !prof.is_active && "opacity-70")}>
          <button type="button" onClick={() => onEdit(prof)} className="block max-w-full truncate rounded text-left text-[13px] font-semibold text-slate-900 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60">{prof.name}</button>
          <p className="truncate text-[11px] text-slate-500">{prof.specialty || "Sem especialidade"}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <Badge dot color={prof.is_active ? "success" : "default"}>{prof.is_active ? "Ativo" : "Inativo"}</Badge>
            {today !== undefined && prof.is_active && (
              <Badge color={today > 0 ? "info" : "default"} icon={<CalendarDays size={11} />}>{today > 0 ? `${today} ${today === 1 ? "atendimento" : "atendimentos"} hoje` : "Livre hoje"}</Badge>
            )}
          </div>
        </div>
        <Switch checked={prof.is_active} disabled={busy} onCheckedChange={(v) => onToggle(prof, v)} aria-label={prof.is_active ? `Desativar ${prof.name}` : `Ativar ${prof.name}`}
          title={prof.is_active ? "Ativo: recebe agendamentos" : "Inativo: não recebe agendamentos"} className="relative after:absolute after:-inset-3 after:content-['']" />
      </div>

      <div className={cn("px-3 pb-3", !prof.is_active && "opacity-70")}>
        <p className="mb-1.5 text-[11px] font-medium text-slate-500">Realiza</p>
        <div className="flex flex-wrap gap-1">
          {mine === null ? <Badge color="primary">Todos os serviços</Badge>
            : mine.length === 0 ? <Badge color="warning">Nenhum serviço: não recebe agendamentos</Badge>
            : <>
              {mine.slice(0, MAX).map((s) => <Badge key={s.id} icon={<span className="block h-1.5 w-1.5 rounded-full" style={{ background: s.color || "#3b82f6" }} />}>{s.name}</Badge>)}
              {mine.length > MAX && <span title={mine.slice(MAX).map((s) => s.name).join(", ")}><Badge>+{mine.length - MAX}</Badge></span>}
            </>}
        </div>
      </div>

      <div className="mt-auto flex items-center gap-2 border-t border-slate-100 bg-slate-50/50 p-2.5">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-slate-500" title="Cor na agenda">
          <span className="h-3 w-3 shrink-0 rounded-full border border-black/10" style={{ background: color }} aria-hidden />
          <span className="truncate">Cor na agenda</span>
        </span>
        <Button size="xs" variant="outline" className="h-9 sm:h-7" iconLeft={<Pencil size={14} />} onClick={() => onEdit(prof)}>Editar</Button>
        <IconButton size="xs" variant="ghost" className="h-9 w-9 border-slate-200 text-red-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:h-7 sm:w-7" aria-label={`Excluir ${prof.name}`} onClick={() => onDelete(prof)}><Trash2 size={14} /></IconButton>
      </div>
    </ContentCard>
  );
}
