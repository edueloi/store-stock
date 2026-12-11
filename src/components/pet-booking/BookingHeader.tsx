import { MapPin, PawPrint } from "lucide-react";
import type { PetPageSettings, PetTenantInfo } from "./types";

export default function BookingHeader({ tenant, settings }: { tenant: PetTenantInfo; settings: PetPageSettings }) {
  const place = [tenant.address, tenant.city].filter(Boolean).join(" · ");
  return (
    <header className="relative">
      <div className="relative h-32 w-full overflow-hidden sm:h-44 sm:rounded-t-[28px]">
        {settings.cover_url ? (
          <img src={settings.cover_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <div
            className="h-full w-full"
            style={{ background: "linear-gradient(135deg, var(--pb-accent), var(--pb-ink))" }}
            aria-hidden="true"
          >
            <PawPrint className="absolute -right-4 -top-4 h-36 w-36 rotate-12 text-white/15" />
            <PawPrint className="absolute bottom-2 left-6 h-14 w-14 -rotate-12 text-white/15" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/25 to-transparent" />
      </div>
      <div className="px-5 pb-2">
        <div className="-mt-10 flex items-end gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-3xl border-4 border-white bg-white shadow-lg">
            {tenant.logo_url ? (
              <img src={tenant.logo_url} alt={`Logo de ${tenant.name}`} className="h-full w-full object-contain" />
            ) : (
              <span className="text-3xl font-extrabold text-[var(--pb-ink)]">{tenant.name.charAt(0).toUpperCase()}</span>
            )}
          </div>
        </div>
        <h1 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-slate-900">{tenant.name}</h1>
        {settings.page_title && settings.page_title !== tenant.name && (
          <p className="mt-0.5 text-base font-semibold text-[var(--pb-ink)]">{settings.page_title}</p>
        )}
        {settings.page_intro && <p className="mt-1 text-sm leading-relaxed text-slate-600">{settings.page_intro}</p>}
        {place && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{place}</span>
          </p>
        )}
      </div>
    </header>
  );
}
