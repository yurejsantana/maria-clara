import { useEffect, useState } from 'react';
import { ArrowUpRight, CircleCheck, CircleDashed, Database, MessagesSquare, ShoppingBag, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';

interface Saude {
  status: string;
  banco: 'ok' | 'erro';
  versao: string;
  horario: string;
}

const INDICADORES = [
  { rotulo: 'Leads recebidos', valor: '—', icone: Users, etapa: 'etapa 5' },
  { rotulo: 'Conversas ativas', valor: '—', icone: MessagesSquare, etapa: 'etapa 5' },
  { rotulo: 'Vendas confirmadas', valor: '—', icone: ShoppingBag, etapa: 'etapa 4' },
];

export function Dashboard() {
  const [saude, setSaude] = useState<Saude | null>(null);
  const [falha, setFalha] = useState(false);

  useEffect(() => {
    api<Saude>('/health')
      .then(setSaude)
      .catch(() => setFalha(true));
  }, []);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-medium uppercase tracking-wider text-brand-600">catálogo comercial</p>
        <h2 className="mt-2 text-xl font-semibold text-slate-900">produtos, ofertas e taxas sob controle</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          o catálogo já permite editar produtos, fotos, preços, cupons e taxas com estados de
          publicação. ofertas publicadas guardam versões congeladas das condições apresentadas.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-brand-50 px-3 py-1 font-medium text-brand-700">
            etapa 3.1 de 9
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">
            próxima: fluxos comerciais
          </span>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {INDICADORES.map((item) => (
          <article key={item.rotulo} className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-slate-500">{item.rotulo}</p>
                <p className="mt-2 text-3xl font-semibold text-slate-900">{item.valor}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 text-slate-500">
                <item.icone size={20} />
              </div>
            </div>
            <p className="mt-4 text-xs text-slate-400">disponível na {item.etapa}</p>
          </article>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">ambiente</h3>
          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-slate-600">
                <Database size={16} className="text-slate-400" />
                banco de dados
              </span>
              {saude?.banco === 'ok' ? (
                <span className="flex items-center gap-1.5 text-xs font-medium text-brand-700">
                  <CircleCheck size={14} /> conectado
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <CircleDashed size={14} /> {falha ? 'sem resposta' : 'verificando'}
                </span>
              )}
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-slate-600">versão da api</span>
              <span className="text-xs text-slate-500">{saude?.versao ?? '—'}</span>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-slate-600">fuso da operação</span>
              <span className="text-xs text-slate-500">america/fortaleza</span>
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">próximas entregas</h3>
          <ol className="mt-4 space-y-3 text-sm text-slate-600">
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
              catálogo, ofertas e taxas editáveis
            </li>
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
              classificação, território e clientes existentes
            </li>
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
              inteligência e laboratório de conversas
            </li>
          </ol>
          <Link
            to="/configuracoes"
            className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
          >
            revisar parâmetros <ArrowUpRight size={15} />
          </Link>
        </section>
      </div>
    </div>
  );
}
