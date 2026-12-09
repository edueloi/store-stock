import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Calendar, CheckCircle2, CircleDashed, ClipboardList, DollarSign, Mail, Phone, Wallet, Wrench, FileText, KeyRound, ListChecks, BadgeCheck } from "lucide-react";
import { Badge, ContentCard, EmptyState, FilterLine, FilterLineDateRange, FilterLineSection, FilterLineSegmented } from "./ui";
import ServiceCommissions from "./ServiceCommissions";
import { PERIOD_OPTIONS, presetRange, type ListPeriod } from "../lib/listPeriod";
import { cn } from "../lib/utils";

interface OverviewService { id: number; name: string; quantity: number; unit: string; executed_at: string | null }
interface OverviewOrder {
  id: number; number: number; customer_name: string; status: string; priority: string;
  promised_at: string | null; created_at: string; date: string; equipment: string | null;
  service_base: number; total_amount: number; commission: number; commission_paid_at: string | null;
  services: OverviewService[]; checklist: { total: number; answered: number };
}
interface Overview {
  technician: {
    id: number; name: string; phone?: string | null; email?: string | null; document?: string | null; specialty?: string | null;
    pix_key?: string | null; hired_at?: string | null; is_active: boolean; notes?: string | null; user_id?: number | null;
    service_commission_type: "percent" | "fixed"; service_commission_value: number | string; restrict_to_own?: boolean;
  };
  totals: {
    orders: number; open: number; done: number; cancelled: number; services_executed: number; services_pending: number;
    service_value_done: number; commission_total: number; commission_paid: number; commission_pending: number;
  };
  orders: OverviewOrder[];
}

const authH = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}`, "Content-Type": "application/json" });
const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

const STATUS: Record<string, { label: string; color: "default" | "primary" | "success" | "warning" | "danger" | "purple" | "orange" | "teal" }> = {
  rascunho: { label: "Rascunho", color: "default" },
  orcamento_enviado: { label: "Orçamento enviado", color: "default" },
  aguardando_aprovacao: { label: "Aguardando aprovação", color: "warning" },
  aprovado: { label: "Aprovada", color: "primary" },
  aguardando_arte: { label: "Aguardando arte", color: "purple" },
  arte_finalizada: { label: "Arte finalizada", color: "purple" },
  em_producao: { label: "Em execução", color: "orange" },
  finalizado: { label: "Finalizada", color: "success" },
  nota_emitida: { label: "Nota emitida", color: "teal" },
  entregue: { label: "Entregue", color: "success" },
  cancelada: { label: "Cancelada", color: "danger" },
};

type Tab = "ordens" | "comissoes" | "dados";

/**
 * Ficha completa do técnico: dados de cadastro, resumo do período (O.S., serviços executados, comissão),
 * as ordens atribuídas com cada serviço marcado como executado ou pendente, e as comissões.
 * `self` = o próprio técnico olhando a sua ficha (modo consulta).
 */
export default function TechnicianProfile({ technicianId, self = false }: { technicianId: number; self?: boolean }) {
  const [period, setPeriod] = useState<ListPeriod>("month");
  const [from, setFrom] = useState<string | null>(() => presetRange("month").from);
  const [to, setTo] = useState<string | null>(() => presetRange("month").to);
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("ordens");
  const [filter, setFilter] = useState<"todas" | "abertas" | "concluidas">("todas");

  const choosePeriod = (p: ListPeriod) => { setPeriod(p); const r = presetRange(p); setFrom(r.from); setTo(r.to); };

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const q = new URLSearchParams();
      if (from) q.set("from", from);
      if (to) q.set("to", to);
      const r = await fetch(`/api/technicians/${technicianId}/overview?${q}`, { headers: authH() });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error || "Falha ao carregar");
      setData(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar");
    } finally { setLoading(false); }
  }, [technicianId, from, to]);
  useEffect(() => { void load(); }, [load]);

  if (loading && !data) return <div role="status" className="py-12 text-center text-sm text-slate-500">Carregando ficha…</div>;
  if (error && !data) return <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>;
  if (!data) return null;
  const { technician: t, totals: k } = data;
  const rule = Number(t.service_commission_value) > 0
    ? t.service_commission_type === "fixed" ? `${money(Number(t.service_commission_value))} por O.S.` : `${Number(t.service_commission_value)}% do serviço`
    : "não definida";
  const DONE = ["finalizado", "nota_emitida", "entregue"];
  const orders = data.orders.filter((o) => filter === "todas" ? true : filter === "concluidas" ? DONE.includes(o.status) : !DONE.includes(o.status) && o.status !== "cancelada");
  const execPct = k.services_executed + k.services_pending > 0 ? Math.round((k.services_executed / (k.services_executed + k.services_pending)) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center">
        <div className={cn("flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-2xl font-semibold text-white", t.is_active ? "bg-blue-600" : "bg-slate-300")}>
          {t.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold text-slate-900">{t.name}</h2>
            <Badge size="sm" dot color={t.is_active ? "success" : "default"}>{t.is_active ? "Ativo" : "Inativo"}</Badge>
            {t.user_id ? <Badge size="sm" color="primary"><KeyRound size={10} className="mr-1 inline" />Com login{t.restrict_to_own ? " · vê só o dele" : ""}</Badge> : null}
          </div>
          {t.specialty && <p className="text-[12px] font-medium text-blue-700">{t.specialty}</p>}
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-600">
            {t.phone && <span className="flex items-center gap-1"><Phone size={12} /> {t.phone}</span>}
            {t.email && <span className="flex items-center gap-1"><Mail size={12} /> {t.email}</span>}
            {t.document && <span className="flex items-center gap-1"><FileText size={12} /> {t.document}</span>}
            {t.hired_at && <span className="flex items-center gap-1"><Calendar size={12} /> Desde {fmtDate(t.hired_at)}</span>}
          </div>
        </div>
        <div className="rounded-lg bg-blue-50 px-3 py-2 text-[12px] text-blue-900 md:text-right">
          Comissão de serviços<br /><strong className="text-sm">{rule}</strong>
        </div>
      </div>

      {/* Período */}
      <FilterLine>
        <FilterLineSection grow>
          <FilterLineSegmented value={period} onChange={(v) => choosePeriod(v as ListPeriod)} options={PERIOD_OPTIONS} />
          <FilterLineDateRange from={from} to={to}
            onFromChange={(v) => { setFrom(v); setPeriod("custom"); }}
            onToChange={(v) => { setTo(v); setPeriod("custom"); }} />
        </FilterLineSection>
      </FilterLine>

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
        {[
          { t: "O.S. no período", v: String(k.orders), icon: ClipboardList, c: "text-slate-900" },
          { t: "Em andamento", v: String(k.open), icon: CircleDashed, c: "text-orange-600" },
          { t: "Concluídas", v: String(k.done), icon: CheckCircle2, c: "text-emerald-600" },
          { t: "Serviços executados", v: `${k.services_executed}/${k.services_executed + k.services_pending}`, sub: `${execPct}%`, icon: ListChecks, c: "text-blue-600" },
          { t: "Comissão no período", v: money(k.commission_total), icon: DollarSign, c: "text-slate-900" },
          { t: "A receber", v: money(k.commission_pending), sub: `Já paga ${money(k.commission_paid)}`, icon: Wallet, c: "text-amber-600" },
        ].map((s) => (
          <div key={s.t} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><s.icon size={12} /> {s.t}</div>
            <div className={`mt-1 text-lg font-semibold tabular-nums ${s.c}`}>{s.v}</div>
            {"sub" in s && s.sub ? <div className="text-[11px] text-slate-400">{s.sub}</div> : null}
          </div>
        ))}
      </div>

      {/* Abas */}
      <div className="flex gap-1 border-b border-slate-200">
        {([["ordens", "Ordens e serviços"], ["comissoes", "Comissões"], ["dados", "Cadastro"]] as const).map(([id, text]) => (
          <button key={id} type="button" onClick={() => setTab(id)}
            className={cn("-mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors",
              tab === id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {text}
          </button>
        ))}
      </div>

      {tab === "ordens" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {([["todas", "Todas"], ["abertas", "Em andamento"], ["concluidas", "Concluídas"]] as const).map(([id, text]) => (
              <button key={id} type="button" onClick={() => setFilter(id)}
                className={cn("rounded-full border px-3 py-1 text-[12px] font-medium", filter === id ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>
                {text}
              </button>
            ))}
          </div>
          {orders.length === 0 ? (
            <ContentCard><EmptyState icon={Wrench} title="Nenhuma ordem de serviço neste período" description={self ? "Quando uma O.S. for atribuída a você, ela aparece aqui." : "Atribua este técnico em uma Ordem de Serviço para ela aparecer aqui."} /></ContentCard>
          ) : (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {orders.map((o) => {
                const st = STATUS[o.status] ?? { label: o.status, color: "default" as const };
                const execd = o.services.filter((s) => s.executed_at).length;
                return (
                  <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-slate-900">O.S. #{o.number} · <span className="font-medium">{o.customer_name || "—"}</span></p>
                        <p className="text-[11px] text-slate-500">
                          {o.equipment ? `${o.equipment} · ` : ""}Aberta em {fmtDate(o.created_at)}{o.promised_at ? ` · Prazo ${fmtDate(o.promised_at)}` : ""}
                        </p>
                      </div>
                      <Badge size="sm" color={st.color}>{st.label}</Badge>
                    </div>

                    <div className="mt-2 space-y-1">
                      {o.services.length === 0 ? (
                        <p className="text-[11px] text-slate-400">Nenhum serviço do catálogo lançado nesta O.S.</p>
                      ) : o.services.map((s) => (
                        <div key={s.id} className="flex items-center gap-2 text-[12px]">
                          {s.executed_at
                            ? <BadgeCheck size={14} className="shrink-0 text-emerald-600" />
                            : <CircleDashed size={14} className="shrink-0 text-slate-300" />}
                          <span className={cn("min-w-0 flex-1 truncate", s.executed_at ? "text-slate-700" : "text-slate-500")}>{s.name} <span className="text-slate-400">× {s.quantity} {s.unit}</span></span>
                          {s.executed_at ? <span className="shrink-0 text-[11px] text-emerald-700">Executado {fmtDate(s.executed_at)}</span> : <span className="shrink-0 text-[11px] text-amber-600">Pendente</span>}
                        </div>
                      ))}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                      <span>
                        {o.services.length > 0 && <>Serviços {execd}/{o.services.length}</>}
                        {o.checklist.total > 0 && <>{o.services.length > 0 ? " · " : ""}Checklist {o.checklist.answered}/{o.checklist.total}</>}
                      </span>
                      <span className="tabular-nums">
                        Mão de obra {money(o.service_base)} <span className="text-slate-400">(peças não comissionam)</span>
                        {DONE.includes(o.status) && <> · Comissão <strong className="text-slate-800">{money(o.commission)}</strong> {o.commission_paid_at ? <Badge size="sm" color="success">Paga</Badge> : <Badge size="sm" color="warning">A receber</Badge>}</>}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "comissoes" && <ServiceCommissions role="technician" readOnly={self} lockedPerson={technicianId} />}

      {tab === "dados" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ContentCard>
            <div className="space-y-2 p-4 text-[13px]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Dados do cadastro</p>
              {([
                ["Nome", t.name], ["Função / especialidade", t.specialty], ["Telefone", t.phone], ["E-mail", t.email],
                ["CPF / CNPJ", t.document], ["No time desde", t.hired_at ? fmtDate(t.hired_at) : null], ["Chave PIX", t.pix_key],
              ] as const).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 border-b border-slate-100 pb-1.5 last:border-0">
                  <span className="text-slate-500">{label}</span><span className="text-right font-medium text-slate-800">{value || "—"}</span>
                </div>
              ))}
            </div>
          </ContentCard>
          <ContentCard>
            <div className="space-y-2 p-4 text-[13px]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Acesso e observações</p>
              <div className="flex justify-between gap-3 border-b border-slate-100 pb-1.5"><span className="text-slate-500">Login no sistema</span><span className="font-medium text-slate-800">{t.user_id ? "Vinculado" : "Sem login"}</span></div>
              <div className="flex justify-between gap-3 border-b border-slate-100 pb-1.5"><span className="text-slate-500">Vê só o que é dele</span><span className="font-medium text-slate-800">{t.restrict_to_own ? "Sim" : "Não"}</span></div>
              <div className="flex justify-between gap-3 border-b border-slate-100 pb-1.5"><span className="text-slate-500">Comissão padrão</span><span className="font-medium text-slate-800">{rule}</span></div>
              <p className="whitespace-pre-wrap pt-1 text-slate-600">{t.notes || <span className="flex items-center gap-1 text-slate-400"><AlertCircle size={12} /> Sem observações.</span>}</p>
            </div>
          </ContentCard>
        </div>
      )}
    </div>
  );
}
