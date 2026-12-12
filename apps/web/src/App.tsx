import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  CalendarClock,
  ChartNoAxesCombined,
  MessagesSquare,
} from 'lucide-react';
import { useAuth } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Catalogo } from './pages/Catalogo';
import { Configuracoes } from './pages/Configuracoes';
import { Dashboard } from './pages/Dashboard';
import { Inteligencia } from './pages/Inteligencia';
import { Laboratorio } from './pages/Laboratorio';
import { Login } from './pages/Login';
import { NotFound } from './pages/NotFound';
import { Placeholder } from './pages/Placeholder';
import { Taxas } from './pages/Taxas';
import { Usuarios } from './pages/Usuarios';

function AdminRoute({ children }: { children: ReactNode }) {
  const { perfil } = useAuth();
  return perfil?.papel === 'admin' ? <>{children}</> : <Navigate to="/" replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />

          <Route
            path="conversas"
            element={
              <Placeholder
                titulo="conversas"
                etapa="etapa 5"
                descricao="histórico completo de cada lead, com mensagens recebidas e enviadas, mídia, pausa e retomada da agente."
                itens={[
                  'histórico com texto, imagem e áudio',
                  'pausa e retomada da inteligência',
                  'intervenção humana autorizada',
                  'atualização em tempo real',
                ]}
                icone={MessagesSquare}
              />
            }
          />

          <Route path="laboratorio" element={<Laboratorio />} />
          <Route path="homologacao" element={<Navigate to="/laboratorio?aba=homologacao" replace />} />

          <Route
            path="crm"
            element={
              <Placeholder
                titulo="crm comercial"
                etapa="etapa 8"
                descricao="funis separados para ton e stone, com lista, kanban e histórico de cada mudança de estágio."
                itens={[
                  'cadastro automático de leads',
                  'funil ton e funil stone',
                  'motivos de perda',
                  'histórico de transições',
                ]}
                icone={ChartNoAxesCombined}
              />
            }
          />

          <Route path="catalogo" element={<Catalogo />} />

          <Route path="taxas" element={<Taxas />} />

          <Route path="inteligencia" element={<Inteligencia />} />

          <Route
            path="followup"
            element={
              <Placeholder
                titulo="follow-up"
                etapa="etapa 6"
                descricao="cadências editáveis por estágio, com horário comercial, retorno combinado e histórico de execução."
                itens={[
                  'cadências e passos',
                  'agendamento persistente',
                  'cancelamento automático',
                  'histórico de disparos',
                ]}
                icone={CalendarClock}
              />
            }
          />

          <Route path="configuracoes" element={<Configuracoes />} />
          <Route
            path="usuarios"
            element={(
              <AdminRoute>
                <Usuarios />
              </AdminRoute>
            )}
          />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
