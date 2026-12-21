export type LabelAlignH = "left" | "center" | "right";
export type LabelAlignV = "top" | "middle" | "bottom";
/** Alinhamento de UMA etiqueta; campo ausente = usa o padrão das configurações do modelo. */
export interface LabelAlignOverride { h?: LabelAlignH; v?: LabelAlignV }
export const LABEL_ALIGN_H: LabelAlignH[] = ["left", "center", "right"];
export const LABEL_ALIGN_V: LabelAlignV[] = ["top", "middle", "bottom"];

export interface LabelPrintSettings {
  mode: "sheet" | "thermal";
  printer: "generic" | "elgin-btp-l42";
  media: "gap" | "continuous" | "mark";
  width: number; height: number; columns: number;
  paperWidth: number; paperHeight: number;
  gapX: number; gapY: number;
  marginLeft: number; marginRight: number; marginTop: number; marginBottom: number;
  safety: number; offsetX: number; offsetY: number; scale: number;
  skip: number; borders: boolean;
  // Aparência do texto da etiqueta
  fontFamily: string; align: LabelAlignH; valign: LabelAlignV;
  nameSize: number; nameBold: boolean; nameLines: number;
  priceSize: number; priceBold: boolean; skuSize: number; barcodeHeight: number;
  /** App desktop: enviar ao driver o tamanho exato da fileira (desmarque se a etiqueta sair em branco) */
  sendPageSize: boolean;
}

export const LABEL_FONTS = ["Arial", "Verdana", "Tahoma", "Trebuchet MS", "Calibri", "Courier New", "Times New Roman", "Georgia"];

export const DEFAULT_LABEL_PRINT: LabelPrintSettings = {
  mode: "sheet", printer: "generic", media: "gap", width: 50, height: 30, columns: 3,
  paperWidth: 210, paperHeight: 297, gapX: 3, gapY: 2,
  marginLeft: 10, marginRight: 10, marginTop: 10, marginBottom: 10,
  safety: 1.5, offsetX: 0, offsetY: 0, scale: 100, skip: 0, borders: false,
  fontFamily: "Arial", align: "center", valign: "middle", nameSize: 8, nameBold: true, nameLines: 2, priceSize: 9, priceBold: true, skuSize: 6.5, barcodeHeight: 9,
  sendPageSize: true,
};
export const LABEL_PRINT_PRESETS = [
  { id: "a4", name: "Exemplo: A4 · 50 × 30 mm", settings: DEFAULT_LABEL_PRINT },
  // Folhas adesivas A4 padrão Pimaco/Avery (medidas do fabricante; ajuste fino pelo deslocamento se sair desalinhado)
  { id: "a4-pimaco-5x13", name: "A4 · Pimaco 5 colunas × 13 linhas · 38,1 × 21,2 mm (65 por folha)",
    settings: { ...DEFAULT_LABEL_PRINT, width: 38.1, height: 21.2, columns: 5, gapX: 2.5, gapY: 0, marginLeft: 4.7, marginRight: 4.6, marginTop: 10.7, marginBottom: 10.5, safety: 1, nameSize: 6, priceSize: 8, skuSize: 5.5, barcodeHeight: 6, nameLines: 1 } },
  { id: "a4-pimaco-3x7", name: "A4 · Pimaco 3 colunas × 7 linhas · 63,5 × 38,1 mm (21 por folha)",
    settings: { ...DEFAULT_LABEL_PRINT, width: 63.5, height: 38.1, columns: 3, gapX: 2.5, gapY: 0, marginLeft: 7.2, marginRight: 7.1, marginTop: 15.1, marginBottom: 15.1 } },
  ...([1, 2, 3] as const).map(columns => ({
    id: `roll-${columns}`, name: `Exemplo: bobina · ${columns} coluna${columns > 1 ? "s" : ""} · ${columns === 1 ? "100 × 50" : columns === 2 ? "50 × 30" : "32 × 25"} mm`,
    settings: { ...DEFAULT_LABEL_PRINT, mode: "thermal" as const, paperWidth: 104, paperHeight: 50,
      width: columns === 1 ? 100 : columns === 2 ? 50 : 32, height: columns === 1 ? 50 : columns === 2 ? 30 : 25,
      columns, gapX: columns === 1 ? 0 : 2, gapY: 3,
      marginLeft: columns === 2 ? 1 : 2, marginRight: columns === 2 ? 1 : 2,
      marginTop: 0, marginBottom: 0, safety: 1,
    },
  })),
  ...([
    ["roll-100-150", 100, 150, 1, 104],
    ["roll-60-40", 60, 40, 1, 64],
    ["roll-50-30", 50, 30, 1, 54],
    ["roll-40-25", 40, 25, 1, 44],
    ["roll-2-40-25", 40, 25, 2, 84],
    ["roll-3-30-20", 30, 20, 3, 98],
  ] as const).map(([id, width, height, columns, paperWidth]) => ({
    id, name: `Exemplo: bobina · ${columns} coluna${columns > 1 ? "s" : ""} · ${width} × ${height} mm`,
    settings: { ...DEFAULT_LABEL_PRINT, mode: "thermal" as const, width, height, columns, paperWidth,
      gapX: columns === 1 ? 0 : 2, gapY: 3, marginLeft: columns === 2 ? 1 : 2, marginRight: columns === 2 ? 1 : 2,
      marginTop: 0, marginBottom: 0, safety: 1,
    },
  })),
];

export function labelGeometry(s: LabelPrintSettings) {
  const pageHeight = s.mode === "sheet" ? s.paperHeight : s.height + (s.media === "continuous" ? s.gapY : 0);
  const rows = s.mode === "thermal" ? 1 : Math.floor((pageHeight - s.marginTop - s.marginBottom + s.gapY + 1e-8) / (s.height + s.gapY));
  const rowWidth = s.columns * s.width + (s.columns - 1) * s.gapX;
  const insetX = s.safety + Math.abs(s.offsetX), insetY = s.safety + Math.abs(s.offsetY);
  return { pageHeight, rows, capacity: rows * s.columns, rowWidth,
    contentWidth: s.width - 2 * insetX, contentHeight: s.height - 2 * insetY,
    contentLeft: insetX + s.offsetX, contentTop: insetY + s.offsetY,
  };
}

export function validateLabelPrint(s: LabelPrintSettings): string[] {
  const errors: string[] = [];
  const numbers = ["width", "height", "columns", "paperWidth", "paperHeight", "gapX", "gapY", "marginLeft", "marginRight", "marginTop", "marginBottom", "safety", "offsetX", "offsetY", "scale", "skip"] as const;
  if (numbers.some(key => !Number.isFinite(s[key]))) return ["Preencha todas as medidas com números válidos."];
  if (!["sheet", "thermal"].includes(s.mode) || !["generic", "elgin-btp-l42"].includes(s.printer) || !["gap", "continuous", "mark"].includes(s.media)) errors.push("Selecione o tipo de papel e a impressora.");
  if (!Number.isInteger(s.columns) || s.columns < 1 || s.columns > 6) errors.push("Escolha de 1 a 6 colunas.");
  if (s.width < 10 || s.width > 300 || s.height < 8 || s.height > 500) errors.push("A etiqueta deve ter largura entre 10 e 300 mm e altura entre 8 e 500 mm.");
  if (s.paperWidth < 10 || s.paperWidth > 500 || s.paperHeight < 8 || s.paperHeight > 1000) errors.push("Informe um tamanho de papel válido.");
  if ([s.gapX, s.gapY, s.marginLeft, s.marginRight, s.marginTop, s.marginBottom, s.safety].some(n => n < 0 || n > 100)) errors.push("Espaços, margens e segurança devem ficar entre 0 e 100 mm.");
  if (Math.abs(s.offsetX) > 20 || Math.abs(s.offsetY) > 20) errors.push("Os deslocamentos devem ficar entre -20 e 20 mm.");
  if (![s.nameSize, s.priceSize, s.skuSize, s.barcodeHeight, s.nameLines].every(Number.isFinite) || s.nameSize < 4 || s.nameSize > 40 || s.priceSize < 4 || s.priceSize > 60 || s.skuSize < 4 || s.skuSize > 30 || s.barcodeHeight < 3 || s.barcodeHeight > 60 || !Number.isInteger(s.nameLines) || s.nameLines < 1 || s.nameLines > 6) errors.push("Revise a aparência: fontes entre 4 e 40 pt (preço até 60), nome de 1 a 6 linhas e código de barras de 3 a 60 mm de altura.");
  if (!LABEL_ALIGN_H.includes(s.align) || !LABEL_ALIGN_V.includes(s.valign)) errors.push("Escolha o alinhamento horizontal e vertical do texto.");
  if (s.scale < 50 || s.scale > 100) errors.push("A escala do conteúdo deve ficar entre 50% e 100%, mantendo a proporção.");
  const g = labelGeometry(s);
  if (g.rowWidth + s.marginLeft + s.marginRight > s.paperWidth + 0.001) errors.push(`As colunas, espaços e margens precisam de ${(g.rowWidth + s.marginLeft + s.marginRight).toFixed(2)} mm de largura; o papel tem ${s.paperWidth} mm.`);
  if (g.rows < 1) errors.push("A altura da etiqueta e as margens não cabem no papel.");
  if (g.contentWidth < 6 || g.contentHeight < 5) errors.push("A margem de segurança e os deslocamentos deixam pouco espaço para o conteúdo.");
  if (!Number.isInteger(s.skip) || s.skip < 0 || s.skip >= g.capacity) errors.push(`As posições já usadas devem ficar entre 0 e ${Math.max(0, g.capacity - 1)}.`);
  if (s.mode === "thermal" && (s.marginTop !== 0 || s.marginBottom !== 0)) errors.push("Na bobina, deixe as margens superior e inferior do papel em zero e ajuste a posição pelo deslocamento vertical.");
  if (s.printer === "elgin-btp-l42") {
    if (s.mode !== "thermal") errors.push("A Elgin BTP-L42(U) utiliza bobina; selecione esse tipo de papel.");
    if (s.paperWidth < 25 || s.paperWidth > 110) errors.push("Na BTP-L42(U), a largura do papel deve ficar entre 25 e 110 mm.");
    // Cabeça de 104 mm; a borda física do liner pode ser mais larga.
    const edge = Math.max(0, (s.paperWidth - 104) / 2);
    if (s.marginLeft + g.contentLeft < edge - 0.001 || s.marginLeft + g.rowWidth - s.width + g.contentLeft + g.contentWidth > s.paperWidth - edge + 0.001) errors.push("O conteúdo ultrapassa a faixa de impressão de 104 mm da BTP-L42(U). Ajuste as margens, a segurança ou as colunas.");
  }
  return errors;
}

export function labelPositions(s: LabelPrintSettings, count: number) {
  const errors = validateLabelPrint(s);
  if (errors.length) throw new Error(errors[0]);
  if (!Number.isInteger(count) || count < 1 || count > 2000) throw new Error("Imprima entre 1 e 2.000 etiquetas por vez.");
  const g = labelGeometry(s);
  return Array.from({ length: count }, (_, index) => {
    const slot = index + s.skip, local = slot % g.capacity, column = local % s.columns, row = Math.floor(local / s.columns);
    return { index, page: Math.floor(slot / g.capacity), column, row,
      x: s.marginLeft + column * (s.width + s.gapX), y: (s.mode === "sheet" ? s.marginTop : 0) + row * (s.height + s.gapY),
    };
  });
}

export const labelEscape = (value: string) => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]!));

/** SVG com viewBox e escala uniforme: o código não pode ser esticado ou recortado. */
export function labelBarcodeSvg(source: SVGSVGElement | null): string {
  if (!source?.querySelector("rect")) return "";
  const clone = source.cloneNode(true) as SVGSVGElement;
  if (!clone.hasAttribute("viewBox")) {
    const width = parseFloat(clone.getAttribute("width") || "0"), height = parseFloat(clone.getAttribute("height") || "0");
    if (width && height) clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
  }
  clone.removeAttribute("width"); clone.removeAttribute("height"); clone.removeAttribute("class");
  clone.setAttribute("preserveAspectRatio", "xMidYMid meet");
  return clone.outerHTML;
}

export function labelPrintDocument(s: LabelPrintSettings, contents: string[], title = "Etiquetas", calibration = false, previewWidth?: number, aligns?: (LabelAlignOverride | undefined)[]) {
  const positions = labelPositions(s, contents.length), g = labelGeometry(s);
  const pages = Array.from({ length: positions.at(-1)!.page + 1 }, () => [] as string[]);
  // Alinhamento por etiqueta: o que não foi definido individualmente segue o padrão do modelo.
  const alignOf = (i: number) => {
    const o = aligns?.[i];
    return { h: o?.h && LABEL_ALIGN_H.includes(o.h) ? o.h : s.align, v: o?.v && LABEL_ALIGN_V.includes(o.v) ? o.v : s.valign };
  };
  for (const cell of positions) { const a = alignOf(cell.index); pages[cell.page].push(`<div class="label" data-index="${cell.index}" style="left:${cell.x}mm;top:${cell.y}mm"><div class="label-safe" data-h="${a.h}" data-v="${a.v}"><div class="label-content">${contents[cell.index]}</div></div></div>`); }
  if (previewWidth) {
    const occupied = new Set(positions.filter(p => p.page === 0).map(p => p.row * s.columns + p.column));
    for (let slot = 0; slot < g.capacity; slot++) if (!occupied.has(slot)) {
      const x = s.marginLeft + slot % s.columns * (s.width + s.gapX), y = (s.mode === "sheet" ? s.marginTop : 0) + Math.floor(slot / s.columns) * (s.height + s.gapY);
      pages[0].push(`<div class="label empty-slot" style="left:${x}mm;top:${y}mm"><span>${slot < s.skip ? "Já utilizada" : "Sem impressão"}</span></div>`);
    }
  }
  return `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${labelEscape(title)}</title><style>
*{box-sizing:border-box}html,body{margin:0;padding:0;font-family:Arial,sans-serif;color:#000;background:white}
@page{size:${s.paperWidth}mm ${g.pageHeight}mm;margin:0}
.print-sheet{position:relative;width:${s.paperWidth}mm;height:${g.pageHeight}mm;overflow:hidden;break-after:page;page-break-after:always;break-inside:avoid}
.print-sheet:last-of-type{break-after:auto;page-break-after:auto}
.label{position:absolute;width:${s.width}mm;height:${s.height}mm;${s.borders || calibration ? "outline:0.15mm solid #000;outline-offset:-0.25mm;" : ""}}
.empty-slot{display:flex;align-items:center;justify-content:center;border:0.15mm dashed #adb9cb;color:#738297;font-size:6pt;background:#f8fafc}
.label-safe{position:absolute;left:${g.contentLeft}mm;top:${g.contentTop}mm;width:${g.contentWidth}mm;height:${g.contentHeight}mm;overflow:hidden}
.label-content{width:100%;display:flex;flex-direction:column;align-items:${s.align === "left" ? "flex-start" : s.align === "right" ? "flex-end" : "center"};gap:0.35mm;text-align:${s.align};transform-origin:top left;overflow-wrap:anywhere;font-family:'${s.fontFamily}',Arial,sans-serif}
.label-safe[data-h=left] .label-content{align-items:flex-start;text-align:left}.label-safe[data-h=center] .label-content{align-items:center;text-align:center}.label-safe[data-h=right] .label-content{align-items:flex-end;text-align:right}
.label-name,.label-title{font-size:${s.nameSize}pt;font-weight:${s.nameBold ? 700 : 400};line-height:1.12}.label-name{display:-webkit-box;-webkit-line-clamp:${s.nameLines};-webkit-box-orient:vertical;overflow:hidden}
.label-price{font-size:${s.priceSize}pt;font-weight:${s.priceBold ? 800 : 400};line-height:1.1}.label-sku,.label-reference{font:${s.skuSize}pt monospace;line-height:1.15}.label-customer{font-size:7.5pt;font-weight:700}
.label-text,.label-notes,.label-nocode{font-size:6.5pt;line-height:1.15}.label-notes{font-style:italic}
.label-content svg{display:block;width:100%;height:auto;max-height:${s.barcodeHeight}mm;flex-shrink:0}.label-content svg.calibration-svg{max-height:none;height:${g.contentHeight}mm}.label-qr{width:10mm;height:10mm;object-fit:contain;flex-shrink:0}
.calibration{font-size:7pt;line-height:1.2}.ruler{width:10mm;height:2mm;border:0.2mm solid #000;border-top:0;margin-top:1mm}
.print-help{padding:16px;background:#edf4ff;color:#1e3a5f;font-size:13px;line-height:1.6}.print-help button{margin-top:8px;padding:8px 14px;cursor:pointer}
@media screen{body{background:#e9edf2}.print-sheet{background:white;margin:16px auto;box-shadow:0 2px 8px #0002}}
@media print{.print-help,.empty-slot{display:none}body{background:white}.print-sheet{margin:0;box-shadow:none}}
${previewWidth ? `@media screen{html,body{overflow:hidden;width:${previewWidth}px;height:${g.pageHeight / s.paperWidth * previewWidth}px}.print-sheet{transform:scale(${previewWidth / (s.paperWidth * 96 / 25.4)});transform-origin:top left}}.print-help{display:none!important}.print-sheet{margin:0!important;box-shadow:none!important}body{background:#fff!important}` : ""}
</style></head><body><aside class="print-help"><strong>${labelEscape(title)}</strong><br>${contents.length} etiqueta${contents.length > 1 ? "s" : ""} · ${s.columns} coluna${s.columns > 1 ? "s" : ""} lado a lado. Papel da fileira: ${s.paperWidth} × ${g.pageHeight} mm. No driver, use a largura da fileira inteira, não apenas ${s.width} mm de uma etiqueta.<br>Use escala 100%, margens nenhuma e cabeçalhos/rodapés desativados. Cadastre esse papel no driver. ${s.mode === "thermal" && s.media !== "continuous" ? `Configure o GAP/marca de ${s.gapY} mm no driver; ele faz o avanço entre fileiras.` : ""}<br><button type="button" onclick="window.print()">Imprimir</button></aside>
${pages.map((cells, page) => `<section class="print-sheet" data-page="${page + 1}">${cells.join("")}</section>`).join("")}
<script>
(async()=>{const boxes=Array.from(document.querySelectorAll('.label-safe'));let imagesReady=false;const fit=()=>{let minScale=1,ready=imagesReady;for(const box of boxes){if(box.clientWidth<1||box.clientHeight<1){ready=false;continue}const content=box.firstElementChild;const scale=${calibration ? "1" : `Math.min(1,box.clientWidth/Math.max(1,content.scrollWidth),box.clientHeight/Math.max(1,content.scrollHeight))*${s.scale / 100}`};minScale=Math.min(minScale,scale);const h=box.dataset.h,v=box.dataset.v,fx=h==='left'?0:h==='right'?1:.5,fy=v==='top'?0:v==='bottom'?1:.5;content.style.transform='translate('+Math.max(0,(box.clientWidth-content.offsetWidth*scale)*fx)+'px,'+Math.max(0,(box.clientHeight-content.scrollHeight*scale)*fy)+'px) scale('+scale+')';content.dataset.scale=String(scale)}if(ready){window.__labelsReady=true;window.dispatchEvent(new Event('labels-ready'));if(window.parent!==window)window.parent.postMessage({kind:'boxsys-label-fit',minScale},'*')}};const observer=new ResizeObserver(fit);boxes.forEach(box=>observer.observe(box));await Promise.all(Array.from(document.images).map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve})));imagesReady=true;document.fonts.ready.then(fit);document.fonts.addEventListener('loadingdone',fit);fit()})();
</script></body></html>`;
}

export function calibrationContents(s: LabelPrintSettings) {
  const g = labelGeometry(s), length = Math.min(10, Math.floor(g.contentWidth));
  const font = Math.min(2.4, g.contentWidth / 19, g.contentHeight / 4.5), y = Math.min(g.contentHeight - 0.5, font * 3.7);
  return Array.from({ length: s.columns * 2 }, (_, i) => `<svg class="calibration-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.contentWidth} ${g.contentHeight}" preserveAspectRatio="xMinYMin meet"><text x="0" y="${font}" font-size="${font}">Teste ${Math.floor(i / s.columns) + 1} / coluna ${i % s.columns + 1}</text><text x="0" y="${font * 2.2}" font-size="${font * .8}">${s.width} x ${s.height} mm / linha ${length} mm</text><path d="M0 ${y - 1} V${y} H${length} V${y - 1}" fill="none" stroke="black" stroke-width="0.15"/></svg>`);
}

/** Campos de medida que a prévia consegue destacar (o campo em edição fica em laranja). */
export type LabelField = "marginLeft" | "marginRight" | "marginTop" | "marginBottom" | "gapX" | "gapY" | "width" | "height" | "columns" | "paperWidth" | "paperHeight" | "safety" | "offsetX" | "offsetY" | "scale" | "skip";
const mm = (n: number) => `${Number.isFinite(n) ? +n.toFixed(2) : 0} mm`;
export const LABEL_FIELD_INFO: Record<LabelField, { title: string; help: (s: LabelPrintSettings) => string }> = {
  marginLeft: { title: "Margem esquerda", help: s => `Espaço entre a borda esquerda do papel e a primeira coluna: ${mm(s.marginLeft)}.` },
  marginRight: { title: "Margem direita", help: s => `Espaço entre a última coluna e a borda direita do papel: ${mm(s.marginRight)}.` },
  marginTop: { title: "Margem superior", help: s => `Espaço entre o topo da folha e a primeira linha de etiquetas: ${mm(s.marginTop)}.` },
  marginBottom: { title: "Margem inferior", help: s => `Espaço livre no fim da folha, depois da última linha: ${mm(s.marginBottom)}.` },
  gapX: { title: "Espaço entre colunas", help: s => `Distância horizontal entre uma etiqueta e a vizinha: ${mm(s.gapX)}.` },
  gapY: { title: "Espaço entre linhas", help: s => s.mode === "thermal" ? `Intervalo (GAP) entre fileiras: ${mm(s.gapY)}. O avanço de verdade é feito pelo driver.` : `Distância vertical entre uma linha de etiquetas e a seguinte: ${mm(s.gapY)}.` },
  width: { title: "Largura da etiqueta", help: s => `Cada etiqueta tem ${mm(s.width)} de largura.` },
  height: { title: "Altura da etiqueta", help: s => `Cada etiqueta tem ${mm(s.height)} de altura.` },
  columns: { title: "Colunas lado a lado", help: s => `${s.columns} etiqueta${s.columns > 1 ? "s" : ""} por fileira.` },
  paperWidth: { title: "Largura do papel", help: s => `O contorno marca a largura total do papel: ${mm(s.paperWidth)}.` },
  paperHeight: { title: "Altura da folha", help: s => `O contorno marca a altura total da folha: ${mm(s.paperHeight)}.` },
  safety: { title: "Segurança dentro da etiqueta", help: s => `Faixa em branco protegida nas bordas de cada etiqueta: ${mm(s.safety)}.` },
  offsetX: { title: "Deslocamento horizontal", help: s => s.offsetX === 0 ? "O conteúdo está centrado na etiqueta, sem deslocamento. Negativo anda para a esquerda; positivo, para a direita." : `O conteúdo anda ${mm(Math.abs(s.offsetX))} para ${s.offsetX < 0 ? "a esquerda" : "a direita"}.` },
  offsetY: { title: "Deslocamento vertical", help: s => s.offsetY === 0 ? "O conteúdo está centrado na etiqueta, sem deslocamento. Negativo sobe; positivo desce." : `O conteúdo anda ${mm(Math.abs(s.offsetY))} para ${s.offsetY < 0 ? "cima" : "baixo"}.` },
  scale: { title: "Escala do conteúdo", help: s => `O conteúdo é reduzido para ${s.scale}% do espaço útil, sem distorcer texto e códigos.` },
  skip: { title: "Posições já usadas", help: s => `${s.skip} posição${s.skip === 1 ? "" : "ões"} no início da primeira folha não recebem etiqueta.` },
};

export const LABEL_HIGHLIGHT_CSS = ".hl{position:absolute;background:rgba(249,115,22,.38);outline:.25mm solid #ea580c;outline-offset:-.25mm;pointer-events:none;z-index:9}";

/** Retângulos (em mm, dentro da página) que mostram na prévia a medida do campo em edição. */
export function labelHighlightOverlay(s: LabelPrintSettings, field: LabelField | null | undefined): string {
  if (!field || validateLabelPrint(s).length) return "";
  const g = labelGeometry(s), W = s.paperWidth, H = g.pageHeight;
  const rowsShown = s.mode === "sheet" ? Math.min(2, g.rows) : 1, top0 = s.mode === "sheet" ? s.marginTop : 0;
  const cellX = (c: number) => s.marginLeft + c * (s.width + s.gapX), cellY = (r: number) => top0 + r * (s.height + s.gapY);
  const box = (x: number, y: number, w: number, h: number, style = "") => w > 0 && h > 0 ? `<div class="hl" style="left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm;${style}"></div>` : "";
  const cells = Array.from({ length: rowsShown * s.columns }, (_, i) => ({ i, c: i % s.columns, r: Math.floor(i / s.columns), x: cellX(i % s.columns), y: cellY(Math.floor(i / s.columns)) }));
  const frame = "background:transparent;outline:1mm solid #ea580c;outline-offset:-1mm;";
  switch (field) {
    case "marginLeft": return box(0, 0, s.marginLeft, H);
    case "marginRight": return box(W - s.marginRight, 0, s.marginRight, H);
    case "marginTop": return s.mode === "sheet" ? box(0, 0, W, s.marginTop) : "";
    case "marginBottom": return s.mode === "sheet" ? box(0, H - s.marginBottom, W, s.marginBottom) : "";
    case "gapX": return cells.filter(c => c.c < s.columns - 1).map(c => box(c.x + s.width, c.y, s.gapX, s.height)).join("");
    case "gapY": return Array.from({ length: rowsShown }, (_, r) => r < rowsShown - 1 || s.mode === "thermal" ? box(s.marginLeft, cellY(r) + s.height, g.rowWidth, s.gapY) : "").join("");
    case "width": case "height": return cells.map(c => box(c.x, c.y, s.width, s.height)).join("");
    case "columns": return cells.filter(c => c.r === 0).map(c => box(c.x, c.y, s.width, s.height)).join("");
    case "paperWidth": case "paperHeight": return box(0, 0, W, H, frame);
    case "safety": return cells.map(c => box(c.x, c.y, s.width, s.height, `background:transparent;outline:none;box-shadow:inset 0 0 0 ${s.safety}mm rgba(249,115,22,.45);`)).join("");
    case "offsetX": case "offsetY": case "scale": return cells.map(c => box(c.x + g.contentLeft, c.y + g.contentTop, g.contentWidth, g.contentHeight)).join("");
    case "skip": return cells.filter(c => c.i < s.skip).map(c => box(c.x, c.y, s.width, s.height, "background:repeating-linear-gradient(45deg,rgba(249,115,22,.45) 0 1mm,rgba(249,115,22,.1) 1mm 2mm);")).join("");
  }
  return "";
}

export function labelSettingsStorageKey() {
  try { const user = JSON.parse(localStorage.getItem("user") || "{}"); return `boxsys-label-print:v1:${user.tenant_id ?? user.tenantId ?? "loja"}:${user.id ?? "usuario"}`; }
  catch { return "boxsys-label-print:v1:usuario"; }
}
export function storedLabelSettings(): LabelPrintSettings {
  try { const value = { ...DEFAULT_LABEL_PRINT, ...JSON.parse(localStorage.getItem(labelSettingsStorageKey()) || "null") }; return validateLabelPrint(value).length ? DEFAULT_LABEL_PRINT : value; }
  catch { return DEFAULT_LABEL_PRINT; }
}
