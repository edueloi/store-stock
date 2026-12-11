import { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { useInstallPrompt } from "./useInstallPrompt";

export default function InstallBanner({ storeName }: { storeName: string }) {
  const { canPrompt, showIosHint, standalone, dismissed, install, dismiss } = useInstallPrompt();
  const [iosOpen, setIosOpen] = useState(false);

  if (standalone || dismissed || (!canPrompt && !showIosHint)) return null;

  return (
    <div className="mx-5 mb-3 rounded-2xl border border-[var(--pb-ring)] bg-[var(--pb-soft)] p-3">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--pb-accent)] text-[var(--pb-on)]">
          <Download className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900">Instalar app</p>
          <p className="truncate text-xs text-slate-600">Agende mais rápido com o app de {storeName}</p>
        </div>
        {canPrompt ? (
          <button
            type="button"
            onClick={install}
            className="min-h-11 shrink-0 rounded-xl bg-[var(--pb-accent)] px-4 text-sm font-bold text-[var(--pb-on)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
          >
            Instalar
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIosOpen((v) => !v)}
            aria-expanded={iosOpen}
            className="min-h-11 shrink-0 rounded-xl bg-[var(--pb-accent)] px-4 text-sm font-bold text-[var(--pb-on)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
          >
            Como?
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dispensar"
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {iosOpen && !canPrompt && (
        <p className="mt-2 flex flex-wrap items-center gap-1 rounded-xl bg-white/80 p-3 text-sm text-slate-700">
          Toque em <Share className="inline h-4 w-4 text-[var(--pb-ink)]" aria-label="Compartilhar" /> <b>Compartilhar</b> →{" "}
          <b>Adicionar à Tela de Início</b>
        </p>
      )}
    </div>
  );
}
