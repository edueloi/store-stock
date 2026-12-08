// Reajusta o texto do cupom (montado em 42 colunas) para a largura real da impressora
// (ex.: 32 colunas em térmicas de 58 mm). Mesma lógica de src/lib/receiptWidth.ts.
const SOURCE_COLS = 42;
const MARKER = /\[\[(QR|IMG):/;

function wrapWords(text, cols, indent = 0) {
  const out = [];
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

function centerLines(text, cols) {
  return wrapWords(text, cols).map((l) => " ".repeat(Math.max(0, Math.floor((cols - l.length) / 2))) + l);
}

function reflowLine(line, cols) {
  const raw = line.replace(/\s+$/, "");
  if (MARKER.test(raw)) return [raw];
  const trimmed = raw.trim();
  if (/^ {2,}\S/.test(raw) && !/\S {2,}\S/.test(trimmed)) return centerLines(trimmed, cols);
  if (raw.length <= cols) return [raw];
  if (/^[=_*.-]+$/.test(trimmed)) return [trimmed[0].repeat(cols)];
  if (/^\d{3} {2,}\S/.test(raw)) return wrapWords(raw.replace(/^(\d{3}) +/, "$1 "), cols, 4);
  const m = raw.match(/^(\s*\S(?:.*\S)?) {2,}(\S(?:(?! {2}).)*)$/);
  if (m) {
    const left = m[1], right = m[2];
    if (left.length + 1 + right.length <= cols) return [left + " ".repeat(cols - left.length - right.length) + right];
    const leftLines = left.length <= cols ? [left] : wrapWords(left.trim(), cols, /^\s*\d{3}\s/.test(left) ? 4 : 0);
    return [...leftLines, " ".repeat(Math.max(0, cols - right.length)) + right.slice(0, cols)];
  }
  return wrapWords(trimmed, cols, /^\d{3}\s/.test(trimmed) ? 4 : 0);
}

function fitReceiptText(text, cols) {
  const n = Number(cols);
  if (!n || n >= SOURCE_COLS || n < 24) return text;
  return String(text).split("\n").flatMap((l) => reflowLine(l, n)).join("\n");
}

module.exports = { fitReceiptText };
