import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileCode, Loader2, Plus, RefreshCw, Trash2, XCircle } from "lucide-react";

import { Alert, Button, DatePicker, Input, Modal, ModalFooter, Select, Textarea } from "../ui";
import { useToast } from "../ui/Toast";
import { downloadAuthenticatedFile } from "../../lib/downloadFile";
import { onRealtime } from "../../lib/realtime";
import NfeEmitModal from "./NfeEmitModal";
import NfeAvulsaModal from "./NfeAvulsaModal";
import FiscalSendActions from "./FiscalSendActions";

interface NfeRow {
  id: number; order_id: number; status: string; environment: string; series: number; number: number;
  access_key: string | null; protocol: string | null; authorized_at: string | null; rejection_code: string | null; rejection_reason: string | null;
  nature: string | null; recipient: { name?: string; document?: string } | null; created_at: string;
  order?: { customer_name: string | null; total_amount: string | number; order_label?: string | null } | null;
}

const localIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const CANCEL_WINDOW_H = 24; // a SEFAZ só aceita cancelar NF-e até 24 h depois da autorização
/** Horas que ainda restam para cancelar (negativo = prazo vencido). */
const cancelHoursLeft = (authorizedAt: string | null) => (authorizedAt ? CANCEL_WINDOW_H - (Date.now() - new Date(authorizedAt).getTime()) / 3_600_000 : 0);
const fmtLeft = (h: number) => (h >= 1 ? `${Math.floor(h)} h` : `${Math.max(1, Math.floor(h * 60))} min`);

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const fmtMoney = (v: string | number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtDoc = (raw?: string) => {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return raw ?? "";
};

function StatusChip({ row }: { row: NfeRow }) {
  const base = "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold whitespace-nowrap";
  if (row.status === "authorized") return <span className={`${base} border-emerald-100 bg-emerald-50 text-emerald-600`}><CheckCircle2 size={10} /> Autorizada</span>;
  if (row.status === "cancelled") return <span className={`${base} border-slate-200 bg-slate-100 text-slate-500`}><XCircle size={10} /> Cancelada</span>;
  if (row.status === "pending" || row.status === "processing") return <span className={`${base} border-blue-100 bg-blue-50 text-blue-600`}><Loader2 size={10} className="animate-spin" /> Processando</span>;
  return <span className={`${base} border-red-100 bg-red-50 text-red-600`}><AlertCircle size={10} /> Rejeitada</span>;
}

/** Aba "NF-e (Mercadorias)" de Notas Fiscais: lista, DANFE/XML, reemitir, cancelar e excluir. */
export default function NfeInvoicesTab() {
  const toast = useToast();
  const [rows, setRows] = useState<NfeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [emitOrderId, setEmitOrderId] = useState<number | null>(null);
  const [avulsaOpen, setAvulsaOpen] = useState(false);
  const [cancelRow, setCancelRow] = useState<NfeRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set()); // order_id das notas marcadas
  const [zipping, setZipping] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const presets = [
    { label: "Hoje", from: localIso(new Date()), to: localIso(new Date()) },
    { label: "7 dias", from: (() => { const d = new Date(); d.setDate(d.getDate() - 6); return localIso(d); })(), to: localIso(new Date()) },
    { label: "Mês", from: localIso(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), to: localIso(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)) },
    { label: "Tudo", from: "", to: "" },
  ];

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/nfe?pageSize=200", { headers: authHeader() });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || "Não foi possível carregar as NF-e.");
      setRows(Array.isArray(d.invoices) ? d.invoices : []);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao carregar."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => onRealtime("nfe:changed", () => { void load(); }), [load]);

  const shown = rows.filter((row) => {
    if (statusFilter === "processing" ? !(row.status === "pending" || row.status === "processing") : statusFilter === "rejected" ? !(row.status === "rejected" || row.status === "error") : statusFilter !== "all" && row.status !== statusFilter) return false;
    const day = localIso(new Date(row.authorized_at ?? row.created_at));
    if (from && day < from) return false;
    if (to && day > to) return false;
    const term = q.trim().toLowerCase().replace(/^#/, "");
    if (!term) return true;
    const docDigits = (row.recipient?.document ?? "").replace(/D/g, "");
    return String(row.number) === term || String(row.order_id).includes(term) || String(row.order_id).padStart(6, "0").includes(term)
      || (row.recipient?.name ?? row.order?.customer_name ?? "").toLowerCase().includes(term) || (docDigits !== "" && docDigits.includes(term.replace(/D/g, "")));
  });

  // Só nota autorizada/cancelada tem XML; "selecionar todas" vale para o que está filtrado na tela.
  const downloadable = shown.filter((r) => r.status === "authorized" || r.status === "cancelled");
  const allMarked = downloadable.length > 0 && downloadable.every((r) => selected.has(r.order_id));
  const toggleAll = () => setSelected(allMarked ? new Set() : new Set(downloadable.map((r) => r.order_id)));
  const toggleOne = (id: number) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const downloadZip = async () => {
    if (selected.size === 0) return;
    setZipping(true);
    try { await downloadAuthenticatedFile(`/api/nfe/xml-batch?ids=${[...selected].join(",")}`, `nfe-xml-${localIso(new Date())}.zip`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível baixar o lote."); }
    finally { setZipping(false); }
  };

  const download = (url: string, name: string) => downloadAuthenticatedFile(url, name).catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível baixar."));

  const doCancel = async () => {
    if (!cancelRow) return;
    setCancelling(true);
    try {
      const r = await fetch(`/api/nfe/${cancelRow.order_id}/cancel`, { method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify({ reason: cancelReason }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(d?.error || "Não foi possível cancelar a NF-e."); return; }
      toast.success("NF-e cancelada.");
      setCancelRow(null); setCancelReason("");
      void load();
    } finally { setCancelling(false); }
  };

  const remove = async (row: NfeRow) => {
    if (!window.confirm(`Excluir a NF-e nº ${row.number} (pedido #${row.order_id})? Só notas não autorizadas podem ser excluídas.`)) return;
    const r = await fetch(`/api/nfe/${row.order_id}`, { method: "DELETE", headers: authHeader() });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) toast.error(d?.error || "Não foi possível excluir."); else void load();
  };

  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{error}</Alert>}

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full min-w-0 sm:w-[240px]"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nº, pedido, cliente ou CNPJ…" aria-label="Buscar NF-e" /></div>
        <div className="w-full min-w-0 sm:w-[160px]"><Select aria-label="Filtrar por status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} options={[{ value: "all", label: "Todos os status" }, { value: "authorized", label: "Autorizadas" }, { value: "rejected", label: "Rejeitadas" }, { value: "processing", label: "Processando" }, { value: "cancelled", label: "Canceladas" }]} /></div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500">De</span>
          <div className="w-[150px] min-w-0"><DatePicker value={from || null} onChange={(v) => setFrom(v ?? "")} /></div>
          <span className="text-[11px] font-medium text-slate-500">até</span>
          <div className="w-[150px] min-w-0"><DatePicker value={to || null} onChange={(v) => setTo(v ?? "")} /></div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button key={p.label} type="button" onClick={() => { setFrom(p.from); setTo(p.to); }}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${p.from === from && p.to === to ? "border-blue-200 bg-blue-50 text-blue-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>{p.label}</button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
        {selected.size > 0 && (
          <Button variant="success" size="sm" onClick={downloadZip} disabled={zipping} iconLeft={zipping ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}>
            Baixar XML ({selected.size}) em ZIP
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={() => setAvulsaOpen(true)} iconLeft={<Plus size={13} />}>Nova NF-e</Button>
        <Button variant="outline" size="sm" onClick={() => { setLoading(true); void load(); }} iconLeft={<RefreshCw size={13} />}>Atualizar</Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            <tr>
              <th className="w-8 px-3 py-2.5">
                <input type="checkbox" aria-label="Selecionar todas as notas" title="Selecionar todas (com XML) do filtro atual" checked={allMarked} disabled={downloadable.length === 0} onChange={toggleAll} className="h-3.5 w-3.5 cursor-pointer accent-blue-600" />
              </th>
              <th className="px-3 py-2.5">Nº / Série</th><th className="px-3 py-2.5">Pedido</th><th className="px-3 py-2.5">Destinatário</th>
              <th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5 text-right">Valor</th><th className="px-3 py-2.5">Emitida em</th><th className="px-3 py-2.5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400"><Loader2 size={14} className="mr-1 inline animate-spin" /> Carregando…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-slate-400">Nenhuma NF-e emitida ainda.</td></tr>}
            {!loading && rows.length > 0 && shown.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-slate-400">Nenhuma NF-e com esses filtros.</td></tr>}
            {shown.map((row) => (
              <tr key={row.id} className="align-top">
                <td className="px-3 py-3">
                  {(row.status === "authorized" || row.status === "cancelled") && (
                    <input type="checkbox" aria-label={`Selecionar NF-e ${row.number}`} checked={selected.has(row.order_id)} onChange={() => toggleOne(row.order_id)} className="h-3.5 w-3.5 cursor-pointer accent-blue-600" />
                  )}
                </td>
                <td className="px-3 py-3 font-mono">{row.number} <span className="text-slate-400">/ {row.series}</span>{row.environment !== "producao" && <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-600">Homologação</span>}</td>
                <td className="px-3 py-3 font-mono text-blue-600">#{String(row.order_id).padStart(6, "0")}</td>
                <td className="px-3 py-3"><p className="max-w-[240px] truncate font-medium text-slate-800">{row.recipient?.name || row.order?.customer_name || "—"}</p><p className="font-mono text-[10px] text-slate-400">{fmtDoc(row.recipient?.document)}</p></td>
                <td className="px-3 py-3">
                  <StatusChip row={row} />
                  {(row.status === "rejected" || row.status === "error") && row.rejection_reason && (
                    <p className="mt-1 max-w-[260px] text-[10px] leading-snug text-red-600" title={row.rejection_reason}>{row.rejection_code && row.rejection_code !== "sem-retorno" ? `${row.rejection_code}: ` : ""}{row.rejection_reason}</p>
                  )}
                </td>
                <td className="px-3 py-3 text-right font-mono">{row.order ? fmtMoney(row.order.total_amount) : "—"}</td>
                <td className="px-3 py-3 text-slate-500">{row.authorized_at ? new Date(row.authorized_at).toLocaleString("pt-BR") : "—"}</td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {(row.status === "authorized" || row.status === "cancelled") && (
                      <>
                        <Button variant="primary" size="xs" iconLeft={<Download size={11} />} onClick={() => download(`/api/nfe/${row.order_id}/danfe`, `danfe-${row.access_key ?? row.order_id}.pdf`)}>DANFE</Button>
                        <Button variant="outline" size="xs" iconLeft={<FileCode size={11} />} onClick={() => download(`/api/nfe/${row.order_id}/xml`, `nfe-${row.access_key ?? row.order_id}.xml`)}>XML</Button>
                        {row.status === "authorized" && <FiscalSendActions base={`/api/nfe/${row.order_id}`} label="NF-e" />}
                      </>
                    )}
                    {(row.status === "rejected" || row.status === "error") && (
                      <Button variant="danger" size="xs" iconLeft={<RefreshCw size={11} />} onClick={() => setEmitOrderId(row.order_id)}>Reemitir</Button>
                    )}
                    {row.status === "authorized" && (() => {
                      const left = cancelHoursLeft(row.authorized_at);
                      return left > 0
                        ? <Button variant="outline" size="xs" title={`Pode cancelar por mais ${fmtLeft(left)} (prazo da SEFAZ: 24 h)`} onClick={() => { setCancelRow(row); setCancelReason(""); }}>Cancelar · {fmtLeft(left)}</Button>
                        : <Button variant="outline" size="xs" disabled title="Passou das 24 h: a SEFAZ não aceita mais o cancelamento por aqui. Fale com o contador (cancelamento extemporâneo).">Prazo de cancelar vencido</Button>;
                    })()}
                    {row.status !== "authorized" && row.status !== "processing" && row.status !== "pending" && (
                      <Button variant="outline" size="xs" iconLeft={<Trash2 size={11} />} onClick={() => remove(row)}>Excluir</Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <NfeAvulsaModal open={avulsaOpen} onClose={() => setAvulsaOpen(false)} onCreated={(id) => { setAvulsaOpen(false); setEmitOrderId(id); }} />
      <NfeEmitModal orderId={emitOrderId} onClose={() => setEmitOrderId(null)} onDone={() => void load()} />

      <Modal
        open={!!cancelRow}
        onClose={() => { if (!cancelling) setCancelRow(null); }}
        size="sm"
        title="Cancelar NF-e"
        subtitle={cancelRow ? `Nota nº ${cancelRow.number} · pedido #${cancelRow.order_id}` : undefined}
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => setCancelRow(null)} disabled={cancelling}>Voltar</Button>
            <Button variant="danger" onClick={doCancel} loading={cancelling} disabled={cancelReason.trim().length < 15}>Cancelar a NF-e</Button>
          </ModalFooter>
        }
      >
        <Textarea label="Justificativa (mínimo 15 caracteres)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={3} />
        <p className="mt-2 text-[11px] text-slate-500">O cancelamento só é aceito pela SEFAZ até 24 horas depois da autorização{cancelRow ? ` — ainda restam ${fmtLeft(Math.max(0, cancelHoursLeft(cancelRow.authorized_at)))}` : ""}.</p>
      </Modal>
    </div>
  );
}
