import { BadgeCheck, CalendarX2, Clock, Instagram, MapPin, MessageCircle } from "lucide-react";
import type { PetPageSettings, PetTenantInfo } from "./types";
import { InfoChip, LogoMark, PawScatter } from "./ui";
import { todayHoursLabel, whatsappLink } from "./utils";

/** Capa da loja (primeira etapa): imagem ou degradê da cor da marca, logo, nome, apresentação e contatos. */
export default function BookingHeader({
  tenant,
  settings,
  variant = "hero",
}: {
  tenant: PetTenantInfo;
  settings: PetPageSettings;
  variant?: "hero" | "compact";
}) {
  if (variant === "compact") {
    return (
      <header className="mx-auto flex w-full max-w-xl items-center gap-3 px-4 pb-1 pt-5 sm:px-6">
        <LogoMark name={tenant.name} src={tenant.logo_url} className="h-12 w-12 rounded-2xl border border-stone-200 shadow-sm" textClassName="text-xl" />
        <div className="min-w-0">
          <p className="truncate font-display text-base font-semibold leading-tight text-stone-900">{tenant.name}</p>
          <p className="truncate text-[13px] text-stone-600">Agendamento online</p>
        </div>
      </header>
    );
  }

  const addr = [tenant.address, tenant.city].filter(Boolean).join(", ");
  const mapsHref = addr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}` : undefined;
  const wa = whatsappLink(tenant.whatsapp);
  const hours = todayHoursLabel(settings.weekly_hours);
  const showTitle = !!settings.page_title && settings.page_title !== tenant.name;
  const cancelLimit = settings.cancel_limit_hours;

  return (
    <header className="relative">
      <div className="mx-auto w-full max-w-[1120px] lg:px-6 lg:pt-5">
        <div className="relative h-28 overflow-hidden sm:h-44 lg:h-56 lg:rounded-[28px]">
          {settings.cover_url ? (
            <>
              <img src={settings.cover_url} alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" aria-hidden="true" />
            </>
          ) : (
            <div className="h-full w-full" style={{ background: "linear-gradient(135deg, var(--pb-accent) 0%, var(--pb-ink) 100%)" }} aria-hidden="true">
              <PawScatter />
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1120px] px-4 sm:px-6">
        <LogoMark
          name={tenant.name}
          src={tenant.logo_url}
          className="-mt-10 h-20 w-20 rounded-3xl border-4 border-white shadow-lg sm:-mt-12 sm:h-[88px] sm:w-[88px] sm:rounded-[28px]"
          textClassName="text-4xl"
        />
        <h1 className="mt-3 break-words font-display text-[26px] font-bold leading-tight tracking-tight text-stone-900 sm:text-3xl">{tenant.name}</h1>
        {showTitle && <p className="mt-1 break-words text-base font-semibold text-[color:var(--pb-ink)]">{settings.page_title}</p>}
        {settings.page_intro && <p className="mt-2 max-w-2xl whitespace-pre-line break-words text-[15px] leading-relaxed text-stone-600">{settings.page_intro}</p>}

        {(addr || hours || wa || tenant.instagram_url) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {addr && (
              <InfoChip icon={<MapPin />} href={mapsHref}>
                {addr}
              </InfoChip>
            )}
            {hours && <InfoChip icon={<Clock />}>{hours}</InfoChip>}
            {wa && (
              <InfoChip icon={<MessageCircle />} href={wa}>
                WhatsApp
              </InfoChip>
            )}
            {tenant.instagram_url && (
              <InfoChip icon={<Instagram />} href={tenant.instagram_url}>
                Instagram
              </InfoChip>
            )}
          </div>
        )}

        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-stone-600">
          <li className="flex items-center gap-1.5">
            <BadgeCheck className="h-4 w-4 shrink-0 text-[color:var(--pb-ink)]" aria-hidden="true" />
            {settings.auto_confirm ? "Confirmação na hora" : "Confirmamos pelo WhatsApp"}
          </li>
          {cancelLimit ? (
            <li className="flex items-center gap-1.5">
              <CalendarX2 className="h-4 w-4 shrink-0 text-[color:var(--pb-ink)]" aria-hidden="true" />
              Cancele grátis até {cancelLimit}h antes
            </li>
          ) : null}
        </ul>
      </div>
    </header>
  );
}
