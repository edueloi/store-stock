import { useEffect, useState } from "react";
import { Input } from "./Input";

const fmt = (n: number) => String(n).replace(".", ",");

/**
 * Campo de porcentagem que aceita vírgula ou ponto (1,87 ou 1.87), mostra com vírgula e avisa
 * quando o valor parece erro de digitação (ex.: "87" no lugar de "1,87").
 */
export function PercentInput({ value, onChange, max = 30, warnAbove = 10, className }: {
  value: number; onChange: (v: number) => void; max?: number; warnAbove?: number; className?: string;
}) {
  const [text, setText] = useState(fmt(value || 0));
  // Valor mudou por fora (carregar/alternar aba): ressincroniza sem atrapalhar a digitação.
  useEffect(() => {
    const typed = Number(text.replace(",", "."));
    if (!(typed === value || (text === "" && !value))) setText(fmt(value || 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const n = Number(text.replace(",", "."));
  const suspicious = Number.isFinite(n) && n >= warnAbove;
  return (
    <Input
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d.,]/g, "");
        if ((raw.match(/[.,]/g) || []).length > 1) return;
        setText(raw);
        const v = Number(raw.replace(",", "."));
        onChange(Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
      }}
      onBlur={() => setText(fmt(Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0))}
      error={suspicious ? "Taxa muito alta. Confira a vírgula (ex.: 1,87)" : undefined}
      className={className}
      addonRight="%"
    />
  );
}
