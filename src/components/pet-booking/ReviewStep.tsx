import { BellRing, CalendarCheck, Wallet } from "lucide-react";
import { Alert } from "../ui";
import BookingSummary from "./BookingSummary";
import type { SummaryData } from "./BookingSummary";
import { Card } from "./ui";

export default function ReviewStep({
  summary,
  autoConfirm,
  cancelLimitHours,
  error,
  onEdit,
}: {
  summary: SummaryData;
  autoConfirm: boolean;
  cancelLimitHours?: number;
  error: string;
  onEdit: (step: "service" | "professional" | "datetime" | "details") => void;
}) {
  const steps = [
    { Icon: CalendarCheck, title: autoConfirm ? "Confirmado na hora" : "A loja confirma em breve", text: autoConfirm ? "Assim que você confirmar, o horário já fica reservado e você recebe uma mensagem no WhatsApp." : "Você recebe a resposta da loja pelo WhatsApp." },
    { Icon: BellRing, title: "Lembrete e aviso de pronto", text: "Enviamos um lembrete antes do horário e avisamos quando o pet estiver pronto para buscar." },
    { Icon: Wallet, title: "Pagamento na loja", text: "Você paga no dia do atendimento." },
  ];

  return (
    <div className="space-y-4">
      {/* Em telas grandes o resumo fica na coluna da direita (com os botões "Alterar"). */}
      <div className="lg:hidden">
        <BookingSummary data={summary} variant="review" onEdit={onEdit} />
      </div>

      <Card className="p-4 sm:p-5">
        <h3 className="font-display text-base font-semibold text-stone-900">O que acontece depois</h3>
        <ol className="mt-3 space-y-3.5">
          {steps.map(({ Icon, title, text }) => (
            <li key={title} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--pb-soft)] text-[color:var(--pb-ink)]" aria-hidden="true">
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold leading-snug text-stone-900">{title}</p>
                <p className="text-sm leading-relaxed text-stone-600">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      {cancelLimitHours ? (
        <Alert variant="info" className="rounded-2xl border-[color:var(--pb-softer)] bg-[var(--pb-soft)] p-3.5 text-sm text-stone-800 [&_svg]:text-[color:var(--pb-ink)]">
          Precisou remarcar? Dá para cancelar sem custo até {cancelLimitHours}h antes do atendimento, pelo link que você recebe na confirmação.
        </Alert>
      ) : null}

      {error && (
        <Alert variant="error" title="Não foi possível agendar" className="rounded-2xl p-3.5 text-sm">
          {error}
        </Alert>
      )}
    </div>
  );
}
