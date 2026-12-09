// Impressoras térmicas de 58 mm (ex.: Laranjinha, KNUP) imprimem ~32 colunas, e os
// cupons são montados em 42 (80 mm). Sem ajuste, cada linha estoura e quebra no
// papel (traços em duas linhas, CNPJ cortado, valores desalinhados). Aqui o texto
// é reajustado para a largura da impressora antes de ir para o app desktop.
const SOURCE_COLS = 42;
const MARKER = /\[\[(QR|IMG):/;

function wrapWords(text: string, cols: number, indent = 0): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let w = word;
    while (w.length > cols - (cur || out.length ? indent : 0)) {
      const room = cols - (out.length || cur ? indent : 0);
      if (cur) { out.push(cur); cur = ""; }
      out.push(" ".repeat(out.length ? indent : 0) + w.slice(0, room));
      w = w.slice(room);
    }
    const lead = out.length ? " ".repeat(indent) : "";
    if (!cur) cur = lead + w;
    else if (cur.length + 1 + w.length <= cols) cur += ` ${w}`;
    else { out.push(cur); cur = " ".repeat(indent) + w; }
  }
  if (cur) out.push(cur);
  return out;
}

function centerLines(text: string, cols: number): string[] {
  return wrapWords(text, cols).map((l) => " ".repeat(Math.max(0, Math.floor((cols - l.length) / 2))) + l);
}

function reflowLine(line: string, cols: number): string[] {
  const raw = line.replace(/\s+$/, "");
  if (MARKER.test(raw)) return [raw];
  const trimmed = raw.trim();
  // Texto centralizado (começa com espaços, sem vãos internos): recentraliza na largura nova
  if (/^ {2,}\S/.test(raw) && !/\S {2,}\S/.test(trimmed)) return centerLines(trimmed, cols);
  if (raw.length <= cols) return [raw];
  // Linhas de traço/igual: só recortam
  if (/^[=_*.-]+$/.test(trimmed)) return [trimmed[0].repeat(cols)];
  // Linha "esquerda ... direita": encolhe o vão; se não couber, o valor desce para a linha de baixo, alinhado à direita
  if (/^\d{3} {2,}\S/.test(raw)) return wrapWords(raw.replace(/^(\d{3}) +/, "$1 "), cols, 4);
  const m = raw.match(/^(\s*\S(?:.*\S)?) {2,}(\S(?:(?! {2}).)*)$/);
  if (m) {
    const [, left, right] = m;
    if (left.length + 1 + right.length <= cols) return [left + " ".repeat(cols - left.length - right.length) + right];
    const leftLines = left.length <= cols ? [left] : wrapWords(left.trim(), cols, /^\s*\d{3}\s/.test(left) ? 4 : 0);
    return [...leftLines, " ".repeat(Math.max(0, cols - right.length)) + right.slice(0, cols)];
  }
  return wrapWords(trimmed, cols, /^\d{3}\s/.test(trimmed) ? 4 : 0);
}

export function reflowReceiptText(text: string, cols: number): string {
  if (!cols || cols >= SOURCE_COLS) return text;
  return text.split("\n").flatMap((l) => reflowLine(l, cols)).join("\n");
}

// A largura é do papel da impressora deste computador, então fica no próprio PC (não por usuário/loja).
const KEY = "boxsys_receipt_cols";
let printerCopies = 0; // vias do cupom da impressora cadastrada (servidor)
let printerCols = 0; // largura da impressora de cupom cadastrada em "Configurar Impressoras" (fica no servidor)
export function getReceiptCols(): number {
  if (printerCols >= 24 && printerCols < SOURCE_COLS) return printerCols;
  const v =Number(localStorage.getItem(KEY));
  return v >= 24 && v < SOURCE_COLS ? v : SOURCE_COLS;
}
export function setReceiptCols(cols: number) { localStorage.setItem(KEY, String(cols)); }

// Quantas vias do cupom de venda saem (1 ou 2): a da impressora cadastrada tem prioridade; senão a opção deste PC.
const COPIES_KEY = "boxsys_receipt_copies";
const TENANT_COPIES_KEY = "boxsys_receipt_copies_tenant";
/** Vias definidas na loja (Configurações → Impressão); guarda o último valor para funcionar offline. */
export function setTenantReceiptCopies(n: number) { try { localStorage.setItem(TENANT_COPIES_KEY, String(n === 2 ? 2 : 1)); } catch { /* ignora */ } }
export function getReceiptCopies(): 1 | 2 {
  if (printerCopies === 2) return 2;
  if (Number(localStorage.getItem(TENANT_COPIES_KEY)) === 2) return 2;
  return Number(localStorage.getItem(COPIES_KEY)) === 2 ? 2 : 1;
}
export function setReceiptCopies(n: 1 | 2) { localStorage.setItem(COPIES_KEY, String(n)); }

const centerLine = (t: string) => " ".repeat(Math.max(0, Math.floor((SOURCE_COLS - t.length) / 2))) + t;

/** Cupom de venda/comprovante: imprime 1 ou 2 vias (cliente e loja) conforme a configuração. */
export async function printReceiptCopies(text: string): Promise<{ ok: boolean; error?: string }> {
  const copies = getReceiptCopies();
  // Cupom fiscal (NFC-e) tem o marcador de QR Code: sempre 1 via.
  if (copies === 1 || text.includes("[[QR:")) return printReceiptFitted(text);
  const labels = ["*** VIA DO CLIENTE ***", "*** VIA DA LOJA ***"];
  for (let i = 0; i < copies; i++) {
    const res = await printReceiptFitted(text.replace(/\s+$/, "") + "\n\n" + centerLine(labels[i]) + "\n");
    if (!res.ok) return res;
  }
  return { ok: true };
}

/** Imprime na térmica do desktop já ajustado à largura configurada (Configurações → Impressora de Comprovantes). */
export async function printReceiptFitted(text: string): Promise<{ ok: boolean; error?: string }> {
  const desktop = window.boxsysDesktop;
  if (!desktop?.printReceipt) return { ok: false, error: "Impressora indisponível." };
  return desktop.printReceipt(reflowReceiptText(text, getReceiptCols()));
}

export function fitReceiptText(text: string): string { return reflowReceiptText(text, getReceiptCols()); }

async function loadTenantCopies() {
  try {
    const token = localStorage.getItem("token");
    if (!token) return;
    const r = await fetch("/api/tenant", { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return;
    const t = await r.json();
    if (t && t.receipt_copies !== undefined) setTenantReceiptCopies(Number(t.receipt_copies));
  } catch { /* offline: vale o último valor guardado */ }
}

async function loadPrinterCols() {
  try {
    const res = await window.boxsysDesktop?.listPrinters?.();
    const list = res?.printers ?? [];
    const p = list.find((x) => x.role === "receipt" && x.is_default) ?? list.find((x) => x.role === "receipt");
    printerCols = Number((p?.config as { paperCols?: number } | undefined)?.paperCols) || 0;
    printerCopies = Number((p?.config as { copies?: number } | undefined)?.copies) || 0;
  } catch { /* sem terminal vinculado: vale a opção local */ }
}

/** Mantém a largura em dia: ao abrir, depois do login e quando a janela volta ao foco. */
export function startReceiptWidthSync() {
  if (!window.boxsysDesktop?.listPrinters) return;
  let lastToken: string | null = null;
  const tick = () => {
    const token = localStorage.getItem("token");
    if (token && token !== lastToken) { lastToken = token; void loadPrinterCols(); void loadTenantCopies(); }
  };
  tick();
  window.setInterval(tick, 15000);
  window.addEventListener("focus", () => { void loadPrinterCols(); void loadTenantCopies(); });
}
