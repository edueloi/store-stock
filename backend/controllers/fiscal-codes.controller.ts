import type { Request, Response } from "express";
import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";

const NFS_E_SERVICE_LIST_URL = "https://www.gov.br/nfse/pt-br/mei-e-demais-empresas/codigos-de-tributacao-nacional-nbs";

type ServiceCode = { code: string; description: string };
let serviceCodesCache: { loadedAt: number; codes: ServiceCode[] } | null = null;

function decodeHtml(value: string) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, decimal) => String.fromCharCode(Number(decimal)))
    .replace(/\s+/g, " ")
    .trim();
}

async function getOfficialServiceCodes() {
  const tenMinutes = 10 * 60 * 1000;
  if (serviceCodesCache && Date.now() - serviceCodesCache.loadedAt < tenMinutes) {
    return serviceCodesCache.codes;
  }

  const response = await fetch(NFS_E_SERVICE_LIST_URL, {
    headers: { Accept: "text/html", "User-Agent": "BoxSys Fiscal Catalog" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Lista oficial indisponível (${response.status})`);
  const html = await response.text();
  const codes = Array.from(html.matchAll(/<td[^>]*>\s*(\d{6})\s*-\s*([^<]+)<\/td>/gi))
    .map((match) => ({ code: match[1], description: decodeHtml(match[2]) }))
    .filter((item, index, list) => item.description && list.findIndex((other) => other.code === item.code) === index);
  if (!codes.length) throw new Error("Não foi possível ler a lista oficial de serviços.");
  serviceCodesCache = { loadedAt: Date.now(), codes };
  return codes;
}

/** Lista pesquisável do Código de Tributação Nacional da NFS-e (fonte gov.br). */
export async function listNfseServiceCodes(req: Request, res: Response) {
  try {
    const term = String(req.query.search || "").trim().toLocaleLowerCase("pt-BR");
    const codes = await getOfficialServiceCodes();
    const filtered = term
      ? codes.filter((item) => item.code.includes(term.replace(/\D/g, "")) || item.description.toLocaleLowerCase("pt-BR").includes(term))
      : codes;
    res.json({ items: filtered.slice(0, 120), total: filtered.length, source_url: NFS_E_SERVICE_LIST_URL });
  } catch (error) {
    console.error("Falha ao consultar lista oficial de serviços NFS-e", error);
    res.status(502).json({ error: "A lista oficial de códigos de serviço está indisponível agora." });
  }
}

/** Consulta NCM vigente via catálogo público; a escolha final continua sendo do emissor. */
export async function searchNcmCodes(req: Request, res: Response) {
  const search = String(req.query.search || "").trim().slice(0, 80);
  if (search.length < 2) {
    res.status(422).json({ error: "Digite ao menos 2 caracteres para consultar NCM." });
    return;
  }
  try {
    const response = await fetch(`https://brasilapi.com.br/api/ncm/v1?search=${encodeURIComponent(search)}`, {
      headers: { Accept: "application/json", "User-Agent": "BoxSys/1.0 (+https://store.boxsys.com.br)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`NCM ${response.status}`);
    const payload = await response.json() as Array<{ codigo?: string; descricao?: string }>;
    res.json({
      items: (Array.isArray(payload) ? payload : []).slice(0, 80).map((item) => ({
        code: String(item.codigo || "").replace(/\D/g, ""),
        formatted_code: item.codigo || "",
        description: item.descricao || "",
      })).filter((item) => item.code.length === 8),
    });
  } catch (error) {
    console.error("Falha ao consultar NCM", error);
    res.status(502).json({ error: "A consulta de NCM está indisponível agora." });
  }
}

/** Atividade do CNPJ do emissor para orientar a busca do código de serviço. */
export async function getNfseIssuerActivity(req: Request, res: Response) {
  try {
    const tenantId = (req as AuthenticatedRequest).user.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: "Empresa emissora não identificada." });
      return;
    }
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { document: true, cnae_fiscal: true },
    });
    const document = String(tenant?.document || "").replace(/\D/g, "");
    let cnaeCode = tenant?.cnae_fiscal || "";
    let cnaeDescription = "";

    if (document.length === 14) {
      try {
        const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${document}`, {
          headers: { Accept: "application/json", "User-Agent": "BoxSys/1.0 (+https://store.boxsys.com.br)" }, signal: AbortSignal.timeout(7_000),
        });
        if (response.ok) {
          const company = await response.json() as Record<string, unknown>;
          cnaeCode = String(company.cnae_fiscal || cnaeCode || "");
          cnaeDescription = String(company.cnae_fiscal_descricao || "");
        }
      } catch {
        // O cadastro local continua disponível mesmo quando a BrasilAPI oscilar.
      }
    }

    res.json({ document, cnae_code: cnaeCode, cnae_description: cnaeDescription });
  } catch (error) {
    console.error("Falha ao consultar atividade fiscal do emissor", error);
    res.status(500).json({ error: "Não foi possível consultar a atividade do CNPJ." });
  }
}

// ── Consulta de CNPJ (Receita Federal via BrasilAPI) ─────────────────────────────────────────────
// Devolve os dados cadastrais/fiscais para pré-preencher cadastros e a SITUAÇÃO CADASTRAL. Empresa inativa
// (baixada, inapta, suspensa, nula) NÃO bloqueia nada: o front só avisa.
function cnpjIsValid(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (len: number) => {
    let sum = 0, pos = len - 7;
    for (let i = len; i >= 1; i--) { sum += Number(cnpj[len - i]) * pos--; if (pos < 2) pos = 9; }
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(cnpj[12]) && calc(13) === Number(cnpj[13]);
}

type StateReg = { number: string; state: string; active: boolean };
type CnpjWsData = { regs: StateReg[]; base: Record<string, any> | null };
const cnpjWsCache = new Map<string, { at: number; data: CnpjWsData }>();

/** Segunda fonte (cnpj.ws): traz as inscrições estaduais (IE), que a BrasilAPI não tem, e serve de reserva quando ela falha. Nunca lança. */
async function fetchCnpjWs(cnpj: string): Promise<CnpjWsData | null> {
  const hit = cnpjWsCache.get(cnpj);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.data;
  try {
    const r = await fetch(`https://publica.cnpj.ws/cnpj/${cnpj}`, { headers: { Accept: "application/json", "User-Agent": "BoxSys/1.0" }, signal: AbortSignal.timeout(8_000) });
    if (!r.ok) return null;
    const d = await r.json() as Record<string, any>;
    const e = (d.estabelecimento ?? {}) as Record<string, any>;
    const regs: StateReg[] = (Array.isArray(e.inscricoes_estaduais) ? e.inscricoes_estaduais : [])
      .map((x: any) => ({ number: String(x?.inscricao_estadual ?? "").replace(/s/g, ""), state: String(x?.estado?.sigla ?? "").toUpperCase(), active: x?.ativo === true }))
      .filter((x: StateReg) => x.number);
    const simplesOn = String(d?.simples?.simples ?? "").toLowerCase() === "sim";
    const meiOn = String(d?.simples?.mei ?? "").toLowerCase() === "sim";
    const base = {
      razao_social: d.razao_social, nome_fantasia: e.nome_fantasia, descricao_situacao_cadastral: e.situacao_cadastral, data_situacao_cadastral: e.data_situacao_cadastral,
      descricao_motivo_situacao_cadastral: e.motivo_situacao_cadastral?.descricao, data_inicio_atividade: e.data_inicio_atividade,
      cnae_fiscal: e.atividade_principal?.subclasse, cnae_fiscal_descricao: e.atividade_principal?.descricao, natureza_juridica: d.natureza_juridica?.descricao, porte: d.porte?.descricao,
      opcao_pelo_simples: simplesOn, opcao_pelo_mei: meiOn, email: e.email, ddd_telefone_1: `${e.ddd1 ?? ""}${e.telefone1 ?? ""}`,
      cep: e.cep, descricao_tipo_de_logradouro: e.tipo_logradouro, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro,
      municipio: e.cidade?.nome, uf: e.estado?.sigla,
    };
    const data = { regs, base };
    cnpjWsCache.set(cnpj, { at: Date.now(), data });
    return data;
  } catch { return null; }
}

export async function lookupCnpj(req: Request, res: Response) {
  const cnpj = String(req.params.cnpj ?? "").replace(/D/g, "");
  if (!cnpjIsValid(cnpj)) {
    res.status(422).json({ error: "CNPJ inválido. Confira os 14 dígitos." });
    return;
  }
  try {
    const [brasil, ws] = await Promise.all([
      fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
        headers: { Accept: "application/json", "User-Agent": "BoxSys/1.0 (+https://store.boxsys.com.br)" }, signal: AbortSignal.timeout(8_000),
      }).catch(() => null),
      fetchCnpjWs(cnpj),
    ]);
    let c: Record<string, any> | null = null;
    if (brasil?.ok) c = await brasil.json() as Record<string, any>;
    else if (ws?.base?.razao_social) c = ws.base;   // BrasilAPI fora do ar/sem o CNPJ: usa a segunda fonte
    if (!c) {
      if (brasil?.status === 404 && !ws) { res.status(404).json({ error: "CNPJ não encontrado na Receita Federal." }); return; }
      res.status(502).json({ error: "A consulta de CNPJ está indisponível agora. Preencha manualmente." });
      return;
    }
    // endereço faltando na primeira fonte: completa com a segunda
    if (ws?.base && !String(c.logradouro ?? "").trim()) c = { ...ws.base, ...c, logradouro: ws.base.logradouro, numero: ws.base.numero, bairro: ws.base.bairro, cep: ws.base.cep, municipio: ws.base.municipio, uf: ws.base.uf };
    const text = (v: unknown) => (v == null ? "" : String(v).trim());
    const status = text(c.descricao_situacao_cadastral);
    const simples = c.opcao_pelo_simples === true;
    const mei = c.opcao_pelo_mei === true;
    res.json({
      cnpj,
      legal_name: text(c.razao_social),
      trade_name: text(c.nome_fantasia),
      status,                                            // ATIVA | BAIXADA | INAPTA | SUSPENSA | NULA
      active: status.toUpperCase() === "ATIVA",
      status_date: text(c.data_situacao_cadastral),
      status_reason: text(c.descricao_motivo_situacao_cadastral),
      opening_date: text(c.data_inicio_atividade),
      cnae_code: text(c.cnae_fiscal),
      cnae_description: text(c.cnae_fiscal_descricao),
      legal_nature: text(c.natureza_juridica),
      size: text(c.porte),
      simples, mei,
      // sugestão de regime para a loja: optante do Simples/MEI → simples_nacional; senão deixa o usuário escolher
      suggested_tax_regime: simples || mei ? "simples_nacional" : null,
      email: text(c.email).toLowerCase(),
      phone: text(c.ddd_telefone_1).replace(/D/g, ""),
      address: {
        zip: text(c.cep).replace(/D/g, ""),
        street: [text(c.descricao_tipo_de_logradouro), text(c.logradouro)].filter(Boolean).join(" "),
        number: text(c.numero), complement: text(c.complemento), district: text(c.bairro),
        city: text(c.municipio), state: text(c.uf),
      },
      // inscrições estaduais (IE) do CNPJ, quando a segunda fonte responde
      state_registrations: ws?.regs ?? [],
    });
  } catch {
    res.status(502).json({ error: "A consulta de CNPJ está indisponível agora. Preencha manualmente." });
  }
}
