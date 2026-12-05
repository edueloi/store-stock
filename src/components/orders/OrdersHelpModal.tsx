import { useEffect, useState } from "react";
import {
  ShoppingCart, RotateCcw, XCircle, FileText, HelpCircle, Receipt, ChevronDown, PlayCircle, Truck,
} from "lucide-react";
import { Modal, Button } from "../ui";
import { cn } from "../../lib/utils";

export type OrdersHelpTopic = "venda" | "devolucao" | "cancelar" | "nfce" | "nfe" | "outros";

interface Topic {
  id: OrdersHelpTopic;
  title: string;
  summary: string;
  icon: typeof ShoppingCart;
  tone: string;
  steps: string[];
  tips?: string[];
}

const TOPICS: Topic[] = [
  {
    id: "venda",
    title: "Como criar uma venda (pedido)",
    summary: "Pedidos nascem no PDV — não há cadastro manual nesta tela.",
    icon: ShoppingCart,
    tone: "text-blue-600 bg-blue-50",
    steps: [
      "Abra o PDV — Caixa no menu e confirme que o caixa está aberto (Fluxo de Caixa → Abrir caixa).",
      "Busque o produto pelo nome, SKU ou bipando o código de barras e clique para adicionar ao carrinho.",
      "Ajuste quantidade, desconto e, se precisar, o preço unitário do item direto na linha do carrinho.",
      "Se quiser nota no CPF/CNPJ, selecione o cliente ou informe o documento antes de finalizar.",
      "Clique em \"Ir para Pagamento\", escolha a forma (dinheiro, PIX, débito, crédito ou crediário) e finalize.",
      "O pedido aparece aqui em Pedidos como \"Pago\", já com baixa de estoque e entrada no caixa.",
    ],
    tips: [
      "Sem cliente cadastrado e quer só passar um preço? Use \"Orçamento\" no PDV em vez de finalizar a venda.",
      "Pedido \"Pendente\" é o que ainda não foi efetivado. Abra o pedido → Ações → Efetivar pedido.",
    ],
  },
  {
    id: "devolucao",
    title: "Como fazer uma devolução ou troca",
    summary: "Abra o pedido pago → Ações → Devolver ou trocar.",
    icon: RotateCcw,
    tone: "text-amber-600 bg-amber-50",
    steps: [
      "Na lista, clique no pedido (ou em \"Ver pedido\") para abrir o painel de detalhes.",
      "Clique em \"Ações\" (canto direito, ao lado do status) e escolha \"Devolver ou trocar\".",
      "Passo 1 · Itens: defina a quantidade de cada item que está voltando. Escolha se o item volta ao estoque ou vai para descarte (defeito). Também dá para bipar o código de barras do item devolvido.",
      "Informe o motivo da devolução (opcional, mas ajuda no relatório).",
      "Passo 2 · Troca (opcional): ative \"Trocar por outro produto\" e adicione os produtos novos. O sistema calcula a diferença: o cliente paga a mais, sobra crédito para ele, ou a troca é equivalente.",
      "Passo 3 · Confirmar: revise o resumo e escolha como devolver o valor (crédito de troca para o cliente ou devolução do dinheiro/estorno).",
      "Ao confirmar, o estoque é ajustado, o financeiro é lançado e, se houve crédito, o botão \"Usar crédito agora\" leva direto ao PDV com o crédito aplicado.",
    ],
    tips: [
      "O botão só aparece em pedidos pagos que ainda têm item para devolver.",
      "O prazo de devolução vem de Configurações. Fora do prazo você ainda pode confirmar por exceção — o sistema só avisa.",
      "Para crédito ficar guardado, o pedido precisa ter cliente identificado.",
      "Já existe nota fiscal? Devolução não cancela a nota. Se for preciso anular a nota, cancele-a em Notas Fiscais dentro do prazo da SEFAZ.",
    ],
  },
  {
    id: "cancelar",
    title: "Como cancelar um pedido",
    summary: "Cancelar desfaz a venda inteira: estoque volta e o dinheiro é estornado.",
    icon: XCircle,
    tone: "text-rose-600 bg-rose-50",
    steps: [
      "Abra o pedido e clique em \"Ações\" → \"Cancelar pedido\".",
      "Preencha \"Cancelado por\" (nome do responsável) e o motivo do cancelamento.",
      "Clique em \"Confirmar\". O sistema reverte o estoque dos produtos e registra o estorno no fluxo de caixa.",
      "O pedido passa a aparecer como \"Cancelado\" e fica guardado para consulta.",
    ],
    tips: [
      "Quer devolver só alguns itens? Use \"Devolver ou trocar\" em vez de cancelar o pedido todo.",
      "Se a nota fiscal já foi autorizada, cancele a nota em Notas Fiscais (NFC-e: até 30 minutos na maioria dos estados; depois disso o cancelamento depende da regra do seu estado).",
      "\"Excluir pedido\" apaga o registro e não é o mesmo que cancelar — prefira sempre cancelar para manter o histórico.",
    ],
  },
  {
    id: "nfce",
    title: "Como gerar a NFC-e (cupom fiscal)",
    summary: "Nota de consumidor, para venda de balcão. Pode ser com ou sem CPF.",
    icon: Receipt,
    tone: "text-emerald-600 bg-emerald-50",
    steps: [
      "Confirme que os Dados Fiscais da loja estão completos (Configurações → Dados Fiscais): certificado digital, CSC e série.",
      "Na lista de pedidos, na coluna de nota fiscal, clique em \"Gerar NFC-e\" (ou \"Gerar Nota Fiscal\" no painel do pedido).",
      "Para o cliente receber no CPF/CNPJ, clique em \"+ CPF/CNPJ\" antes e informe o documento.",
      "Aguarde o status \"Processando\". Em poucos segundos vira \"Emitida\" e dá para baixar o DANFE clicando no selo verde.",
      "Se aparecer \"Reemitir\" em vermelho, a nota foi recusada ou deu erro. Passe o mouse/abra o pedido para ler o motivo, corrija e clique para tentar de novo.",
    ],
    tips: [
      "Certificado A3 (token): o computador do token precisa estar com o app BoxSys PDV aberto e o PIN digitado. Veja a faixa \"Conectar token\" em Notas Fiscais.",
      "Notas que falharam por causa do token são reenviadas automaticamente quando o token reconecta.",
      "Lote de XMLs para o contador: Notas Fiscais → NF-e → marque as notas e use \"Baixar XML em ZIP\".",
    ],
  },
  {
    id: "nfe",
    title: "Como gerar a NF-e (nota de mercadoria)",
    summary: "Usada quando o destinatário precisa estar identificado (empresa ou venda com entrega).",
    icon: FileText,
    tone: "text-indigo-600 bg-indigo-50",
    steps: [
      "Na coluna de nota fiscal do pedido, clique em \"Gerar NF-e\" (só aparece se a loja usa NF-e nas configurações fiscais).",
      "No modal, confira o destinatário: nome, CPF/CNPJ, endereço completo e inscrição estadual quando for empresa.",
      "Confirme os itens, o CFOP e os dados de frete/transporte, se houver. Informações adicionais ficam em \"Mais opções\".",
      "Clique em emitir e aguarde a autorização da SEFAZ. O selo muda para \"NF-e emitida\" e dá para baixar o DANFE.",
      "Se foi recusada, aparece \"NF-e: reemitir\". Corrija o dado apontado no motivo e emita de novo.",
    ],
    tips: [
      "Todos os produtos precisam de NCM e dados fiscais válidos; o CEST só vale se tiver 7 dígitos, senão o sistema não envia.",
      "XML e DANFE ficam em Notas Fiscais → NF-e, com seleção em lote e download em ZIP.",
    ],
  },
  {
    id: "outros",
    title: "Outras ações do pedido",
    summary: "Impressão, garantia, entrega, pagamento e exclusão.",
    icon: Truck,
    tone: "text-slate-600 bg-slate-100",
    steps: [
      "Imprimir cupom: botão azul no rodapé do painel. \"Imprimir em outro terminal\" manda para o computador do caixa.",
      "Mais opções → Baixar cupom, Baixar garantia ou Imprimir garantia (PDFs com os dados da loja).",
      "Pedidos da loja virtual têm o botão \"Gerar etiqueta de entrega\".",
      "Efetivar pedido: pedidos pendentes (ex.: pagamento a combinar) viram \"Pago\" e baixam estoque.",
      "Excluir pedido: remove o registro de vez. Use só para lançamentos de teste ou erro — o estoque e o caixa não são revertidos como no cancelamento.",
    ],
  },
];

interface Props {
  open: boolean;
  initialTopic?: OrdersHelpTopic;
  onClose: () => void;
  onStartTour?: () => void;
}

export default function OrdersHelpModal({ open, initialTopic, onClose, onStartTour }: Props) {
  const [active, setActive] = useState<OrdersHelpTopic | null>(initialTopic ?? "venda");

  useEffect(() => {
    if (open) setActive(initialTopic ?? "venda");
  }, [open, initialTopic]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      zIndex={600}
      title="Ajuda — Pedidos"
      subtitle="Passo a passo das ações mais usadas"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {onStartTour ? (
            <Button variant="outline" size="sm" iconLeft={<PlayCircle size={14} />}
              onClick={() => { onClose(); setTimeout(onStartTour, 200); }}>
              Tour guiado da página
            </Button>
          ) : <span />}
          <Button variant="primary" size="sm" onClick={onClose}>Entendi</Button>
        </div>
      }
    >
      <div className="space-y-2">
        {TOPICS.map((t) => {
          const Icon = t.icon;
          const isOpen = active === t.id;
          return (
            <div key={t.id} className={cn("overflow-hidden rounded-lg border", isOpen ? "border-slate-300" : "border-slate-200")}>
              <button
                type="button"
                onClick={() => setActive(isOpen ? null : t.id)}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50"
              >
                <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", t.tone)}>
                  <Icon size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-slate-800">{t.title}</span>
                  <span className="block text-[11px] text-slate-500">{t.summary}</span>
                </span>
                <ChevronDown size={15} className={cn("shrink-0 text-slate-400 transition-transform", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 px-3 py-3">
                  <ol className="space-y-2">
                    {t.steps.map((s, i) => (
                      <li key={i} className="flex gap-2.5 text-[12px] leading-relaxed text-slate-700">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">{i + 1}</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                  {t.tips && t.tips.length > 0 && (
                    <div className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2">
                      <p className="mb-1 text-[11px] font-semibold text-amber-800">Dicas</p>
                      <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-amber-900">
                        {t.tips.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <p className="flex items-center gap-1.5 pt-1 text-[11px] text-slate-400">
          <HelpCircle size={11} /> Dúvida que não está aqui? Fale com o suporte pelo WhatsApp.
        </p>
      </div>
    </Modal>
  );
}
