import { CalendarPlus, MessageCircle } from "lucide-react";
import { useToast } from "../ui";
import type { BookingResult, PetTenantInfo } from "./types";
import { PbButton, PbLink } from "./ui";
import { downloadIcs, googleCalendarUrl, whatsappLink } from "./utils";

/** "Adicionar ao calendário" (.ics e Google Agenda) e atalho para o WhatsApp da loja. */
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
  const toast = useToast();
  const wa = whatsappLink(tenant.whatsapp, whatsappText);
  const addr = [tenant.address, tenant.city].filter(Boolean).join(", ");
  const gcal = googleCalendarUrl({ storeName: tenant.name, address: addr, booking, serviceName, petName });
  return (
    <div className="space-y-2.5">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <PbButton
          variant="secondary"
          iconLeft={<CalendarPlus />}
          onClick={() => {
            downloadIcs({ storeName: tenant.name, address: addr, booking, serviceName, petName });
            toast.success("Arquivo do calendário baixado. Abra-o para salvar o horário.");
          }}
        >
          Adicionar ao calendário
        </PbButton>
        {wa && (
          <PbLink variant="whatsapp" href={wa} iconLeft={<MessageCircle />}>
            Falar com a loja
          </PbLink>
        )}
      </div>
      {gcal && (
        <p className="text-center text-sm text-stone-600">
          Usa o Google Agenda?{" "}
          <a href={gcal} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-[color:var(--pb-ink)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pb-ink)] focus-visible:ring-offset-2 rounded">
            Adicionar por aqui
          </a>
        </p>
      )}
    </div>
  );
}
