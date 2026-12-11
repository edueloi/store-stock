import { ChevronDown, ChevronUp, Clock, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, ContentCard, IconButton, Switch } from "../ui";
import { cn } from "../../lib/utils";
import { money } from "./api";
import { fmtDuration } from "./CadastrosUi";
import { hasSizePricing, minPrice, ServiceTile, SIZE_KEYS, SIZE_SHORT, sizePrices, speciesText } from "./ServicesParts";
import type { PetService } from "./types";

export interface ServiceCardProps {
  svc: PetService;
  position: number;
  total: number;
  canReorder: boolean;
  busy?: boolean;
  onEdit: (s: PetService) => void;
  onDelete: (s: PetService) => void;
  onToggle: (s: PetService, active: boolean) => void;
  onMove: (s: PetService, dir: -1 | 1) => void;
}

export default function ServiceCard({ svc, position, total, canReorder, busy, onEdit, onDelete, onToggle, onMove }: ServiceCardProps) {
  const color = svc.color || "#3b82f6";
  const sizes = hasSizePricing(svc) ? sizePrices(svc) : null;
  const moveHint = canReorder ? undefined : "Limpe a busca e os filtros para reordenar";
  return (
    <ContentCard padding="none" className={cn("flex min-w-0 flex-col overflow-hidden transition-colors hover:border-blue-200", !svc.is_active && "bg-slate-50/70")}>
      <div className="h-1 w-full" style={{ background: svc.is_active ? color : "#cbd5e1" }} aria-hidden />
      <div className={cn("flex items-start gap-3 p-3", !svc.is_active && "opacity-70")}>
        <ServiceTile name={svc.name} color={svc.is_active ? color : "#94a3b8"} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onEdit(svc)} className="block max-w-full truncate rounded text-left text-[13px] font-semibold text-slate-900 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60">{svc.name}</button>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <Badge icon={<Clock size={11} />}>{fmtDuration(svc.duration_min)}</Badge>
            <Badge>{speciesText(svc.species)}</Badge>
          </div>
        </div>
        <Switch checked={svc.is_active} disabled={busy} onCheckedChange={(v) => onToggle(svc, v)} aria-label={svc.is_active ? `Desativar ${svc.name}` : `Ativar ${svc.name}`}
          title={svc.is_active ? "Ativo: aparece para agendamento" : "Inativo: não aparece para agendamento"} className="relative after:absolute after:-inset-3 after:content-['']" />
      </div>

      {svc.description && <p className={cn("line-clamp-2 break-words px-3 text-[11px] leading-relaxed text-slate-500", !svc.is_active && "opacity-70")}>{svc.description}</p>}

      <div className={cn("mt-3 px-3 pb-3", !svc.is_active && "opacity-70")}>
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 leading-tight">
            {sizes && <p className="text-[11px] text-slate-500">a partir de</p>}
            <p className="text-base font-semibold tabular-nums text-slate-900">{money(minPrice(svc))}</p>
          </div>
          {!svc.is_active && <Badge dot>Inativo</Badge>}
        </div>
        {sizes && (
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {SIZE_KEYS.map((k) => (
              <div key={k} className="rounded-md border border-slate-100 bg-slate-50 px-2 py-1.5 text-center">
                <p className="text-[11px] font-medium text-slate-500">{SIZE_SHORT[k]}</p>
                <p className="text-xs font-semibold tabular-nums text-slate-800">{money(sizes[k])}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-auto flex items-center gap-1.5 border-t border-slate-100 bg-slate-50/50 p-2.5">
        <div className="flex items-center gap-1" title={moveHint}>
          <IconButton size="xs" variant="ghost" className="h-9 w-9 border-slate-200 sm:h-7 sm:w-7" aria-label={`Subir ${svc.name} na lista`} disabled={!canReorder || busy || position === 0} onClick={() => onMove(svc, -1)}><ChevronUp size={14} /></IconButton>
          <IconButton size="xs" variant="ghost" className="h-9 w-9 border-slate-200 sm:h-7 sm:w-7" aria-label={`Descer ${svc.name} na lista`} disabled={!canReorder || busy || position === total - 1} onClick={() => onMove(svc, 1)}><ChevronDown size={14} /></IconButton>
        </div>
        <Button size="xs" variant="outline" className="h-9 flex-1 sm:h-7" iconLeft={<Pencil size={14} />} onClick={() => onEdit(svc)}>Editar</Button>
        <IconButton size="xs" variant="ghost" className="h-9 w-9 border-slate-200 text-red-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:h-7 sm:w-7" aria-label={`Excluir ${svc.name}`} onClick={() => onDelete(svc)}><Trash2 size={14} /></IconButton>
      </div>
    </ContentCard>
  );
}
