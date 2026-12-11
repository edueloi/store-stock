import { CalendarPlus, MessageCircle } from "lucide-react";
import type { BookingResult, PetTenantInfo } from "./types";
import { downloadIcs, whatsappLink } from "./utils";

export default function BookingActions({
  tenant,
  booking,
  serviceName,
  petName,
  whatsappText,
}: {
  tenant: PetTenantInfo;
  booking: BookingResult;
  serviceName: string;
  petName?: string;
  whatsappText: string;
}) {
  const wa = whatsappLink(tenant.whatsapp, whatsappText);
  const addr = [tenant.address, tenant.city].filter(Boolean).join(", ");
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => downloadIcs({ storeName: tenant.name, address: addr, booking, serviceName, petName })}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-[var(--pb-accent)] bg-white px-5 text-base font-bold text-[var(--pb-ink)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
      >
        <CalendarPlus className="h-5 w-5" aria-hidden="true" /> Adicionar ao calendário
      </button>
      {wa && (
        <a
          href={wa}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-base font-bold text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300"
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" /> Falar com a loja no WhatsApp
        </a>
      )}
    </div>
  );
}
