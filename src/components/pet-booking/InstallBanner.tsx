import { useState } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { Modal, ModalFooter } from "../ui";
import { Card, LogoMark, PbButton } from "./ui";
import { useInstallPrompt } from "./useInstallPrompt";

/** Convite discreto para instalar a página como app (Android/Chrome: botão de instalar; iPhone: passo a passo). */
export default function InstallBanner({ storeName, logoUrl }: { storeName: string; logoUrl?: string | null }) {
  const { canPrompt, showIosHint, standalone, dismissed, install, dismiss } = useInstallPrompt();
  const [iosOpen, setIosOpen] = useState(false);

  if (standalone || dismissed || (!canPrompt && !showIosHint)) return null;

  const steps = [
    { Icon: Share, text: "Toque em Compartilhar, na barra do Safari." },
    { Icon: SquarePlus, text: "Escolha “Adicionar à Tela de Início”." },
    { Icon: Download, text: "Toque em “Adicionar”. Pronto: o app de " + storeName + " fica na sua tela." },
  ];

  return (
    <>
      <Card role="region" aria-label="Instalar o app" className="mb-5 border-[color:var(--pb-softer)] bg-[var(--pb-soft)] p-4 shadow-none">
        <div className="flex items-start gap-3.5">
          <LogoMark name={storeName} src={logoUrl} className="h-14 w-14 rounded-2xl border border-white shadow-md" textClassName="text-2xl" />
          <div className="min-w-0 flex-1">
            <p className="break-words font-display text-base font-semibold leading-snug text-stone-900">Leve a {storeName} no celular</p>
            <p className="mt-0.5 text-sm leading-snug text-stone-700">Instale o app, de graça, e agende em poucos toques.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <PbButton size="md" iconLeft={<Download />} onClick={canPrompt ? install : () => setIosOpen(true)}>
                {canPrompt ? "Instalar app" : "Como instalar"}
              </PbButton>
              <PbButton variant="ghost" size="md" onClick={dismiss}>
                Agora não
              </PbButton>
            </div>
          </div>
        </div>
      </Card>

      <Modal
        isOpen={iosOpen}
        onClose={() => setIosOpen(false)}
        size="sm"
        title="Instalar no iPhone"
        subtitle="Leva menos de 10 segundos"
        footer={
          <ModalFooter>
            <PbButton size="md" onClick={() => setIosOpen(false)}>
              Entendi
            </PbButton>
          </ModalFooter>
        }
      >
        <ol className="space-y-4">
          {steps.map(({ Icon, text }, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--pb-soft)] text-[color:var(--pb-ink)]" aria-hidden="true">
                <Icon className="h-5 w-5" />
              </span>
              <p className="pt-1.5 text-sm leading-snug text-stone-800">
                <span className="mr-1 font-bold">{i + 1}.</span>
                {text}
              </p>
            </li>
          ))}
        </ol>
      </Modal>
    </>
  );
}
