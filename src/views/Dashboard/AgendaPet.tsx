import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { CalendarDays, Clock, Globe, MessageCircle, PawPrint, Scissors, Users } from "lucide-react";
import { PageWrapper } from "../../components/ui";
import AgendaView from "../../components/pet-agenda/AgendaView";
import PetsPage from "../../components/pet-agenda/PetsPage";
import ServicesPage from "../../components/pet-agenda/ServicesPage";
import ProfessionalsPage from "../../components/pet-agenda/ProfessionalsPage";
import SchedulePage from "../../components/pet-agenda/SchedulePage";
import BookingPagePanel from "../../components/pet-agenda/BookingPagePanel";
import MessagesPage from "../../components/pet-agenda/MessagesPage";

const TABS = [
  { to: "", label: "Agenda", icon: CalendarDays, end: true },
  { to: "pets", label: "Pets", icon: PawPrint },
  { to: "servicos", label: "Serviços", icon: Scissors },
  { to: "profissionais", label: "Profissionais", icon: Users },
  { to: "horarios", label: "Horários", icon: Clock },
  { to: "pagina", label: "Página", icon: Globe },
  { to: "mensagens", label: "Mensagens", icon: MessageCircle },
];

export default function AgendaPet() {
  return (
    <PageWrapper>
      <nav aria-label="Agenda Pet" className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => `inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${isActive ? "border-blue-600 bg-blue-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"}`}>
            <Icon size={16} />{label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<AgendaView />} />
        <Route path="pets" element={<PetsPage />} />
        <Route path="servicos" element={<ServicesPage />} />
        <Route path="profissionais" element={<ProfessionalsPage />} />
        <Route path="horarios" element={<SchedulePage />} />
        <Route path="pagina" element={<BookingPagePanel />} />
        <Route path="mensagens" element={<MessagesPage />} />
        <Route path="*" element={<Navigate to="." replace />} />
      </Routes>
    </PageWrapper>
  );
}
