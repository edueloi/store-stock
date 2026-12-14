/**
 * Validação e formatação de CPF/CNPJ — usada pelo backend (emissão de nota, pedidos) e pelo front
 * (PDV, modal "Corrigir CPF/CNPJ"), para que os dois lados concordem sobre o que é um documento válido.
 */

export const onlyDigits = (v: unknown): string => String(v ?? "").replace(/\D/g, "");

const checkDigit = (nums: number[], weights: number[]): number => {
  const sum = nums.reduce((acc, n, i) => acc + n * weights[i], 0);
  const r = sum % 11;
  return r < 2 ? 0 : 11 - r;
};

/** CPF/CNPJ com tamanho e dígitos verificadores corretos? Documento inválido nem deve ir para a SEFAZ. */
export function isValidCpfCnpj(raw: string | null | undefined): boolean {
  const d = onlyDigits(raw);
  // 000.000.000-00, 111.111.111-11… passam na conta dos dígitos, mas não existem
  if (d.length === 0 || new Set(d).size === 1) return false;
  const nums = d.split("").map(Number);
  if (d.length === 11) {
    const d1 = checkDigit(nums.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = checkDigit(nums.slice(0, 9).concat(d1), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return nums[9] === d1 && nums[10] === d2;
  }
  if (d.length === 14) {
    const d1 = checkDigit(nums.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = checkDigit(nums.slice(0, 12).concat(d1), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return nums[12] === d1 && nums[13] === d2;
  }
  return false;
}

/** Mensagem para mostrar ao operador quando o documento não serve; `null` quando está válido. */
export function cpfCnpjError(raw: string | null | undefined): string | null {
  const d = onlyDigits(raw);
  if (!d) return "Informe o CPF ou CNPJ.";
  if (d.length !== 11 && d.length !== 14) return "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).";
  if (!isValidCpfCnpj(d)) return `${d.length === 11 ? "CPF" : "CNPJ"} inválido: confira os números digitados.`;
  return null;
}

/** 000.000.000-00 ou 00.000.000/0000-00; devolve o texto original se não tiver 11 nem 14 dígitos. */
export function formatCpfCnpj(raw: string | null | undefined): string {
  const d = onlyDigits(raw);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return raw ?? "";
}
