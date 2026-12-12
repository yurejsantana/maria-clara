import { useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BookOpen,
  BrainCircuit,
  CalendarClock,
  ChartNoAxesCombined,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  MessagesSquare,
  Percent,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

interface ItemNavegacao {
  rotulo: string;
  caminho: string;
  icone: ComponentType<{ size?: number; className?: string }>;
  somenteAdmin?: boolean;
}

interface GrupoNavegacao {
  titulo: string;
  itens: ItemNavegacao[];
}

const GRUPOS: GrupoNavegacao[] = [
  {
    titulo: 'Visão geral',
    itens: [{ rotulo: 'Dashboard', caminho: '/', icone: LayoutDashboard }],
  },
  {
    titulo: 'Atendimento',
    itens: [
      { rotulo: 'Conversas', caminho: '/conversas', icone: MessagesSquare },
      { rotulo: 'CRM', caminho: '/crm', icone: ChartNoAxesCombined },
      { rotulo: 'Follow-up', caminho: '/followup', icone: CalendarClock },
    ],
  },
  {
    titulo: 'Comercial',
    itens: [
      { rotulo: 'Catálogo', caminho: '/catalogo', icone: BookOpen },
      { rotulo: 'Taxas', caminho: '/taxas', icone: Percent },
    ],
  },
  {
    titulo: 'Inteligência',
    itens: [
      { rotulo: 'Maria Clara', caminho: '/inteligencia', icone: BrainCircuit },
      { rotulo: 'Laboratório', caminho: '/laboratorio', icone: FlaskConical },
    ],
  },
  {
    titulo: 'Gestão',
    itens: [
      { rotulo: 'Configurações', caminho: '/configuracoes', icone: Settings },
      { rotulo: 'Usuários', caminho: '/usuarios', icone: Users, somenteAdmin: true },
    ],
  },
];

const TITULOS: Record<string, string> = {
  '/': 'Dashboard',
  '/conversas': 'Conversas',
  '/crm': 'CRM comercial',
  '/followup': 'Follow-up',
  '/catalogo': 'Catálogo comercial',
  '/taxas': 'Taxas',
  '/inteligencia': 'Inteligência da Maria Clara',
  '/laboratorio': 'Laboratório e Homologação',
  '/homologacao': 'Homologação comercial',
  '/configuracoes': 'Configurações',
  '/usuarios': 'Usuários',
};

function iniciais(nome: string): string {
  return nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? '')
    .join('');
}

export function Layout() {
  const { perfil, sair } = useAuth();
  const [menuAberto, setMenuAberto] = useState(false);
  const localizacao = useLocation();
  const titulo = TITULOS[localizacao.pathname] ?? 'Maria Clara';

  return (
    <div className="flex min-h-screen bg-[#f5f7f5]">
      {menuAberto && (
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 z-20 bg-slate-900/30 lg:hidden"
          onClick={() => setMenuAberto(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          menuAberto ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white">
            MC
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-slate-900">maria clara</p>
            <p className="text-[11px] text-slate-500">inteligência comercial</p>
          </div>
          <button
            type="button"
            className="ml-auto rounded-lg p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
            onClick={() => setMenuAberto(false)}
            aria-label="Fechar menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
          {GRUPOS.map((grupo) => {
            const itens = grupo.itens.filter((item) => !item.somenteAdmin || perfil?.papel === 'admin');
            if (itens.length === 0) return null;

            return (
              <div key={grupo.titulo}>
                <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {grupo.titulo}
                </p>
                <ul className="space-y-1">
                  {itens.map((item) => (
                    <li key={item.caminho}>
                      <NavLink
                        to={item.caminho}
                        end={item.caminho === '/'}
                        onClick={() => setMenuAberto(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition ${
                            isActive
                              ? 'bg-brand-50 font-medium text-brand-700'
                              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                          }`
                        }
                      >
                        <item.icone size={17} />
                        {item.rotulo}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 px-5 py-4 text-[11px] text-slate-400">
          v3.6.0 · consolidação e prontidão comercial
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            onClick={() => setMenuAberto(true)}
            aria-label="Abrir menu"
          >
            <Menu size={20} />
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-slate-900">{titulo}</h1>
            <p className="hidden text-xs text-slate-500 sm:block">
              operação stone e ton · america/fortaleza
            </p>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-800">{perfil?.nome}</p>
              <p className="text-[11px] capitalize text-slate-500">{perfil?.papel}</p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
              {perfil ? iniciais(perfil.nome) : 'MC'}
            </div>
            <button
              type="button"
              onClick={sair}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="Sair"
              title="Sair"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
