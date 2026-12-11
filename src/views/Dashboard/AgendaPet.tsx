import { Navigate, Route, Routes } from "react-router-dom";
import { PageWrapper } from "../../components/ui";
import AgendaView from "../../components/pet-agenda/AgendaView";
import PetsPage from "../../components/pet-agenda/PetsPage";
import ServicesPage from "../../components/pet-agenda/ServicesPage";
import ProfessionalsPage from "../../components/pet-agenda/ProfessionalsPage";
import SchedulePage from "../../components/pet-agenda/SchedulePage";
import BookingPagePanel from "../../components/pet-agenda/BookingPagePanel";
import MessagesPage from "../../components/pet-agenda/MessagesPage";

const BASE = "/admin/agenda-pet";

// A navegação do módulo é o grupo "Pet" do menu lateral (uma entrada por tela); aqui ficam só as rotas.
export default function AgendaPet() {
  return (
    <PageWrapper>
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
    </PageWrapper>
  );
}
