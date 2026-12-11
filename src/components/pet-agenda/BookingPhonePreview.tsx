// Prévia ao vivo da página pública dentro de uma moldura de celular. Só apresentação: recebe tudo por props.
import { PawPrint, Signal, Wifi } from "lucide-react";
import { money } from "./api";
import type { PetService } from "./types";

export function readableOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 175 ? "#0f172a" : "#ffffff";
}

export interface PreviewProps {
  title: string; intro: string; coverUrl?: string | null; accent: string; logoUrl?: string | null; storeName?: string;
  enabled: boolean; services: PetService[];
}

export default function BookingPhonePreview({ title, intro, coverUrl, accent, logoUrl, storeName, enabled, services }: PreviewProps) {
  const on = readableOn(accent);
  const shown = services.filter((s) => s.is_active).slice(0, 3);
  return (
    <div className="mx-auto w-full max-w-[17.5rem]" role="img" aria-label="Pré-visualização da página de agendamento no celular">
      <div className="overflow-hidden rounded-[2.25rem] border-[7px] border-slate-800 bg-white shadow-lg">
        <div className="relative flex h-5 items-center justify-between bg-white px-5 pt-1 text-[10px] font-semibold text-slate-700">
          <span>9:41</span>
          <span className="absolute left-1/2 top-1 h-3 w-14 -translate-x-1/2 rounded-full bg-slate-800" aria-hidden="true" />
          <span className="flex items-center gap-1"><Signal size={9} /><Wifi size={9} /></span>
        </div>
        <div className="h-[31rem] overflow-hidden">
          <div className="h-24 bg-cover bg-center" style={{ background: coverUrl ? `url(${coverUrl}) center/cover` : `linear-gradient(135deg, ${accent}, ${accent}b3)` }} />
          <div className="-mt-7 px-4">
            <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl border-[3px] border-white bg-white shadow">
              {logoUrl ? <img src={logoUrl} alt="" className="h-full w-full object-contain" />
                : <span className="text-xl font-semibold" style={{ color: accent }}>{(storeName || "P").trim().charAt(0).toUpperCase()}</span>}
            </div>
            <h4 className="mt-2 line-clamp-2 text-[15px] font-semibold leading-tight text-slate-900">{title}</h4>
            <p className="mt-1 line-clamp-3 text-[11px] leading-snug text-slate-500">{intro}</p>

            {!enabled && <div className="mt-2.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-center text-[11px] font-medium text-red-700">Agendamentos pausados no momento</div>}

            <div className="mt-3.5 flex items-center gap-2">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full w-1/5 rounded-full" style={{ background: accent }} /></div>
              <span className="text-[10px] font-medium tabular-nums text-slate-400">1 de 5</span>
            </div>
            <p className="mt-2 text-xs font-semibold text-slate-800">Escolha o serviço</p>
            <div className="mt-2 space-y-1.5">
              {shown.length === 0
                ? [0, 1].map((i) => <div key={i} className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-2.5 py-2.5 text-[11px] text-slate-400"><PawPrint size={12} />Seus serviços aparecem aqui</div>)
                : shown.map((s, i) => (
                  <div key={s.id} className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${i === 0 ? "bg-white" : "border-slate-200"}`} style={i === 0 ? { borderColor: accent, boxShadow: `0 0 0 1px ${accent}` } : undefined}>
                    <div className="min-w-0"><p className="truncate text-xs font-medium text-slate-800">{s.name}</p><p className="text-[10px] text-slate-400">{s.duration_min} min</p></div>
                    <span className="shrink-0 text-xs font-semibold tabular-nums" style={{ color: accent }}>{money(s.price)}</span>
                  </div>
                ))}
            </div>
          </div>
        </div>
        <div className="border-t border-slate-100 bg-white px-4 py-2.5">
          <div className="rounded-lg py-2 text-center text-xs font-semibold" style={{ background: enabled ? accent : "#cbd5e1", color: enabled ? on : "#64748b" }}>Continuar</div>
        </div>
      </div>
    </div>
  );
}
