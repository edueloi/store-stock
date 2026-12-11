import { useEffect, useRef } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, Clock, Globe, MessageCircle, PawPrint, Scissors, Users } from "lucide-react";
import { PageWrapper, Tabs } from "../../components/ui";
import AgendaView from "../../components/pet-agenda/AgendaView";
import PetsPage from "../../components/pet-agenda/PetsPage";
import ServicesPage from "../../components/pet-agenda/ServicesPage";
import ProfessionalsPage from "../../components/pet-agenda/ProfessionalsPage";
import SchedulePage from "../../components/pet-agenda/SchedulePage";
import BookingPagePanel from "../../components/pet-agenda/BookingPagePanel";
import MessagesPage from "../../components/pet-agenda/MessagesPage";

const BASE = "/admin/agenda-pet";
// Navegação única do módulo (aba = rota). Constante fora do componente, como manda o padrão de telas.
const TABS = [
  { id: "agenda", label: "Agenda", icon: CalendarDays, path: BASE },
  { id: "pets", label: "Pets", icon: PawPrint, path: `${BASE}/pets` },
  { id: "servicos", label: "Serviços", icon: Scissors, path: `${BASE}/servicos` },
  { id: "profissionais", label: "Profissionais", icon: Users, path: `${BASE}/profissionais` },
  { id: "horarios", label: "Horários", icon: Clock, path: `${BASE}/horarios` },
  { id: "pagina", label: "Página", icon: Globe, path: `${BASE}/pagina` },
  { id: "mensagens", label: "Mensagens", icon: MessageCircle, path: `${BASE}/mensagens` },
] as const;
type TabId = (typeof TABS)[number]["id"];

const tabFromPath = (pathname: string): TabId => {
  const seg = pathname.replace(/\/+$/, "").split("/")[3] ?? "";
  return (TABS.find((t) => t.id === seg)?.id ?? "agenda") as TabId;
};

export default function AgendaPet() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tab = tabFromPath(pathname);
  const nav = useRef<HTMLDivElement>(null);

  // No celular a barra de abas rola na horizontal: mantém a aba ativa sempre visível.
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [tab]);

  return (
    <PageWrapper>
      <div ref={nav}>
        <Tabs<TabId> items={TABS} value={tab} onChange={(id) => navigate(TABS.find((t) => t.id === id)?.path ?? BASE)} label="Agenda Pet" className="space-y-4">
          <Routes>
            <Route index element={<AgendaView />} />
            <Route path="pets" element={<PetsPage />} />
            <Route path="servicos" element={<ServicesPage />} />
            <Route path="profissionais" element={<ProfessionalsPage />} />
            <Route path="horarios" element={<SchedulePage />} />
            <Route path="pagina" element={<BookingPagePanel />} />
            <Route path="mensagens" element={<MessagesPage />} />
            <Route path="*" element={<Navigate to={BASE} replace />} />
          </Routes>
        </Tabs>
      </div>
    </PageWrapper>
  );
}
