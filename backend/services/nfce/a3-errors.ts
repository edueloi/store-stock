// Erros do certificado A3 (token) que o Windows do computador do token devolve em inglês técnico.
// O mais comum: "Exceção ao chamar "GetRSAPrivateKey"… O conjunto de chaves não está definido." (keyset inexistente),
// que significa que o Windows não está enxergando a chave dentro do token (token fora da USB, driver parado ou token ocupado).
const KEYSET_ERR = /conjunto de chaves|keyset|GetRSAPrivateKey|NTE_BAD_KEYSET|0x80090016/i;

export const A3_KEYSET_FRIENDLY =
  "O computador não está lendo o token do certificado. Tire o token da USB, coloque de novo, espere uns segundos e clique em \"Conectar token\" (digite o PIN). As notas com erro são reenviadas sozinhas.";

export function isA3KeysetError(message: string): boolean {
  return KEYSET_ERR.test(message);
}

/** Troca a mensagem técnica por uma frase simples. A palavra "token" fica de propósito: é ela que faz o reenvio automático reconhecer a nota. O texto original continua no log do servidor. */
export function friendlyA3Error(message: string): string {
  if (!isA3KeysetError(message) || message.startsWith(A3_KEYSET_FRIENDLY)) return message;
  return A3_KEYSET_FRIENDLY;
}
