import { Trash2 } from "lucide-react";
import { Button, IconButton, Input, Select } from "../../components/ui";
import { BENEFIT_ICONS, MAX_BENEFITS } from "../../components/store/StoreBenefits";
import { DEFAULT_MIN_INSTALLMENT, paymentOffers } from "../../utils/storePricing";
import type { StoreBenefit, StoreBenefitIcon, TenantStorefrontSettings } from "../../types";

const ICON_LABELS: Record<StoreBenefitIcon, string> = {
  truck: "Entrega", percent: "Desconto", shield: "Segurança", refresh: "Troca", gift: "Presente", clock: "Prazo",
};

// Ponto de partida: o lojista edita antes de salvar (nada aparece na loja até ele salvar).
const EXAMPLES: StoreBenefit[] = [
  { icon: "truck", title: "Enviamos para todo o Brasil", text: "Frete calculado no pedido" },
  { icon: "percent", title: "Desconto no Pix", text: "Pagando à vista" },
  { icon: "shield", title: "Compra acompanhada", text: "Atendimento pelo WhatsApp" },
  { icon: "refresh", title: "Troca facilitada", text: "Fale com a loja" },
];

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "" vira indefinido (some do JSON salvo); número é limitado ao intervalo. */
const toNumber = (raw: string, min: number, max: number, integer = false): number | undefined => {
  if (raw.trim() === "") return undefined;
  const n = Number(raw.replace(",", "."));
  if (!Number.isFinite(n)) return undefined;
  const clamped = Math.min(max, Math.max(min, n));
  return integer ? Math.floor(clamped) : clamped;
};

/**
 * Configurações da vitrine que valem para TODOS os modelos de loja: desconto no Pix, parcelamento e a faixa de
 * benefícios da página inicial. Sem preencher, a vitrine não mostra nada disso.
 */
export default function StorefrontPromoEditor({ storefront, onChange }: {
  storefront: TenantStorefrontSettings;
  onChange: (patch: Partial<TenantStorefrontSettings>) => void;
}) {
  const benefits = storefront.benefits ?? [];
  const setBenefit = (index: number, patch: Partial<StoreBenefit>) =>
    onChange({ benefits: benefits.map((b, i) => (i === index ? { ...b, ...patch } : b)) });

  // Prévia com um produto de R$ 100 para o lojista enxergar o efeito dos números
  const preview = paymentOffers(100, storefront);

  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <div>
        <p className="text-xs font-semibold text-slate-800">Preço no Pix, parcelas e benefícios</p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          Aparecem na página do produto e no fim da página inicial, em qualquer modelo de loja. A loja só mostra o que você preencher aqui.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Input label="Desconto no Pix (%)" type="number" min={0} max={90} step={0.5} inputMode="decimal"
          hint="Ex.: 5. Vazio = não mostra."
          value={storefront.pix_discount_pct ?? ""}
          onChange={(e) => onChange({ pix_discount_pct: toNumber(e.target.value, 0, 90) })} />
        <Input label="Parcelar sem juros em até (vezes)" type="number" min={0} max={24} step={1} inputMode="numeric"
          hint="Ex.: 3. Vazio ou 1 = não mostra."
          value={storefront.max_installments ?? ""}
          onChange={(e) => onChange({ max_installments: toNumber(e.target.value, 0, 24, true) })} />
        <Input label="Parcela mínima (R$)" type="number" min={0} step={1} inputMode="decimal"
          hint={`Evita parcelas muito pequenas. Padrão: ${brl(DEFAULT_MIN_INSTALLMENT)}.`}
          value={storefront.min_installment_value ?? ""}
          onChange={(e) => onChange({ min_installment_value: toNumber(e.target.value, 0, 100000) })} />
      </div>

      <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600" aria-live="polite">
        {preview.pix || preview.installments ? (
          <>
            Em um produto de R$ 100,00 o cliente verá:{" "}
            {preview.pix && <strong>{brl(preview.pix.value)} no Pix</strong>}
            {preview.pix && preview.installments && " · "}
            {preview.installments && <strong>ou {preview.installments.count}x de {brl(preview.installments.value)} sem juros</strong>}
          </>
        ) : (
          "Nada será mostrado no produto enquanto o desconto e o parcelamento estiverem vazios."
        )}
      </p>

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div>
          <p className="text-xs font-semibold text-slate-800">Faixa de benefícios na página inicial</p>
          <p className="mt-1 text-[11px] text-slate-500">
            Até {MAX_BENEFITS} destaques curtos, como frete, troca ou atendimento. Sem nenhum item, a faixa não aparece.
          </p>
        </div>

        {benefits.map((b, i) => (
          <div key={i} className="grid items-end gap-2 sm:grid-cols-[9rem_1fr_1fr_auto]">
            <Select label={i === 0 ? "Ícone" : undefined} aria-label={`Ícone do benefício ${i + 1}`}
              value={b.icon ?? "shield"} onChange={(e) => setBenefit(i, { icon: e.target.value as StoreBenefitIcon })}>
              {(Object.keys(BENEFIT_ICONS) as StoreBenefitIcon[]).map((k) => <option key={k} value={k}>{ICON_LABELS[k]}</option>)}
            </Select>
            <Input label={i === 0 ? "Título" : undefined} aria-label={`Título do benefício ${i + 1}`} maxLength={40}
              placeholder="Ex.: Troca facilitada" value={b.title} onChange={(e) => setBenefit(i, { title: e.target.value })} />
            <Input label={i === 0 ? "Texto de apoio (opcional)" : undefined} aria-label={`Texto do benefício ${i + 1}`} maxLength={60}
              placeholder="Ex.: Em até 7 dias" value={b.text ?? ""} onChange={(e) => setBenefit(i, { text: e.target.value })} />
            <IconButton type="button" variant="outline" aria-label={`Remover benefício ${i + 1}`}
              onClick={() => onChange({ benefits: benefits.filter((_, j) => j !== i) })}>
              <Trash2 size={14} />
            </IconButton>
          </div>
        ))}

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={benefits.length >= MAX_BENEFITS}
            onClick={() => onChange({ benefits: [...benefits, { icon: "shield", title: "" }] })}>
            Adicionar benefício
          </Button>
          {benefits.length === 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ benefits: EXAMPLES })}>
              Preencher com exemplos
            </Button>
          )}
        </div>
        {benefits.length === 0 && (
          <p className="text-[11px] text-slate-400">Os exemplos são só um ponto de partida: confira se valem para a sua loja antes de salvar.</p>
        )}
      </div>
    </div>
  );
}
