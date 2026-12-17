/** Como um orcamento e apresentado ao cliente. Mesmo registro, outro titulo e outro texto. */
export type QuoteDocumentType = "orcamento" | "lista_materiais";

export const QUOTE_DOCUMENT_TYPES: Array<{ value: QuoteDocumentType; label: string }> = [
  { value: "orcamento", label: "Orçamento" },
  { value: "lista_materiais", label: "Lista de materiais" },
];

export function normalizeQuoteDocumentType(value: unknown): QuoteDocumentType {
  return value === "lista_materiais" ? "lista_materiais" : "orcamento";
}

export const isMaterialsList = (value: unknown) => normalizeQuoteDocumentType(value) === "lista_materiais";

/** Titulo do documento ("Orçamento" ou "Lista de materiais"). */
export const quoteDocumentLabel = (value: unknown) => (isMaterialsList(value) ? "Lista de materiais" : "Orçamento");
