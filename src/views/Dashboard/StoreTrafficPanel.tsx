import { useEffect, useMemo, useState } from "react";
import { Eye, Loader2, MessageCircle, MousePointerClick, ShoppingBag, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";

import { Alert, DetailField, EmptyState, FilterLineSegmented, PanelCard, StatCard, StatGrid } from "../../components/ui";

type Totals = { views: number; visitors: number; product_views: number; whatsapp_clicks: number; add_to_cart: number };
type Traffic = {
  days: number;
  tracking_since: string | null;
  current: Totals;
  previous: Totals;
  orders: number;
  series: Array<{ date: string; views: number; whatsapp_clicks: number }>;
  top_products: Array<{ product_id: number; name: string; sku: string | null; views: number; add_to_cart: number }>;
  sources: Array<{ source: string; views: number }>;
};

const PERIODS = [
  { value: 7, label: "7 dias" },
  { value: 30, label: "30 dias" },
  { value: 90, label: "90 dias" },
];
const SOURCE_LABEL: Record<string, string> = {
  direto: "Direto / link",
  google: "Google",
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  outros: "Outros sites",
};
const number = (value: number) => value.toLocaleString("pt-BR");
const dayLabel = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);

/** Variacao contra o periodo anterior; sem base de comparacao nao mostra seta enganosa. */
function trendOf(current: number, previous: number) {
  if (!previous) return undefined;
  const pct = Math.round(((current - previous) / previous) * 100);
  return { value: Math.abs(pct), isUp: pct >= 0 };
}

export default function StoreTrafficPanel() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Traffic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/store-dashboard/traffic?days=${days}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      signal: abort.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "Não foi possível carregar as visitas.");
        setData(body);
      })
      .catch((err) => { if (err.name !== "AbortError") setError(err.message || "Não foi possível carregar as visitas."); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [days]);

  const chart = useMemo(() => (data?.series || []).map((row) => ({ ...row, label: dayLabel(row.date) })), [data]);
  const maxProduct = Math.max(1, ...(data?.top_products || []).map((row) => row.views));
  const totalSourceViews = (data?.sources || []).reduce((sum, row) => sum + row.views, 0) || 1;

  if (error) return <Alert variant="error">{error}</Alert>;
  if (!data) {
    return (
      <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
        <Loader2 size={18} className="animate-spin" />Carregando visitas…
      </div>
    );
  }

  const { current, previous } = data;
  const empty = current.views === 0 && !data.tracking_since;
  const conversion = current.visitors ? (data.orders / current.visitors) * 100 : 0;

  return (
    <div className={loading ? "space-y-3 opacity-60 transition-opacity" : "space-y-3 transition-opacity"} aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-slate-600">
          Visitas anônimas da sua vitrine. Seus próprios acessos, com você logado no sistema, não entram na conta.
        </p>
        <FilterLineSegmented<number> value={days} onChange={setDays} options={PERIODS} size="sm" />
      </div>

      {empty && (
        <Alert variant="info">
          A contagem começa agora: as visitas aparecem aqui conforme os clientes abrirem a sua loja. Quem entrou antes de hoje não foi registrado.
        </Alert>
      )}

      <StatGrid cols={4}>
        <StatCard title="Visitantes" value={number(current.visitors)} icon={Users} color="info" description={`${number(current.views)} páginas vistas`} trend={trendOf(current.visitors, previous.visitors)} />
        <StatCard title="Produtos vistos" value={number(current.product_views)} icon={Eye} color="purple" description={`${number(current.add_to_cart)} foram para a sacola`} trend={trendOf(current.product_views, previous.product_views)} />
        <StatCard title="Cliques no WhatsApp" value={number(current.whatsapp_clicks)} icon={MessageCircle} color="success" trend={trendOf(current.whatsapp_clicks, previous.whatsapp_clicks)} />
        <StatCard title="Pedidos online" value={number(data.orders)} icon={ShoppingBag} color="warning" description={current.visitors ? `${conversion.toFixed(1).replace(".", ",")}% dos visitantes` : "Sem visitantes no período"} />
      </StatGrid>

      <PanelCard title="Visitas por dia" description={`Últimos ${data.days} dias`}>
        {current.views === 0 ? (
          <EmptyState icon={MousePointerClick} title="Sem visitas neste período" description="Divulgue o link da loja para começar a ver os números." />
        ) : (
          <>
          <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-blue-600" />Páginas vistas</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-green-600" />Cliques no WhatsApp</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                <ChartTooltip
                  cursor={{ fill: "#f1f5f9" }}
                  formatter={(value: number, name: string) => [number(Number(value)), name === "views" ? "Páginas vistas" : "Cliques no WhatsApp"]}
                  labelFormatter={(label) => `Dia ${label}`}
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}
                />
                <Bar dataKey="views" fill="#2563eb" radius={[3, 3, 0, 0]} />
                <Bar dataKey="whatsapp_clicks" fill="#16a34a" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          </>
        )}
      </PanelCard>

      <section className="grid gap-3 xl:grid-cols-[1.2fr_.8fr]">
        <PanelCard title="Produtos mais vistos" description="O que desperta interesse, mesmo sem comprar">
          {data.top_products.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-slate-500">Nenhum produto visto neste período.</p>
          ) : (
            <ol className="space-y-3">
              {data.top_products.map((row, index) => (
                <li key={row.product_id} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate font-medium text-slate-800">{index + 1}. {row.name}</span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      {number(row.views)} {row.views === 1 ? "visita" : "visitas"} · {number(row.add_to_cart)} na sacola
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-violet-500" style={{ width: `${(row.views / maxProduct) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </PanelCard>

        <PanelCard title="De onde vêm as visitas" description="Origem do acesso à vitrine">
          {data.sources.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-slate-500">Sem dados de origem neste período.</p>
          ) : (
            <ul className="space-y-3">
              {data.sources.map((row) => (
                <li key={row.source} className="space-y-1">
                  <div className="flex items-baseline justify-between text-[13px]">
                    <span className="font-medium text-slate-800">{SOURCE_LABEL[row.source] || "Outros sites"}</span>
                    <span className="tabular-nums text-slate-500">{Math.round((row.views / totalSourceViews) * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-blue-500" style={{ width: `${(row.views / totalSourceViews) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
            <DetailField label="Média por visitante" value={current.visitors ? `${(current.views / current.visitors).toFixed(1).replace(".", ",")} páginas` : "—"} />
            <DetailField label="Contagem desde" value={data.tracking_since ? new Date(data.tracking_since).toLocaleDateString("pt-BR") : "hoje"} />
          </dl>
        </PanelCard>
      </section>
    </div>
  );
}
