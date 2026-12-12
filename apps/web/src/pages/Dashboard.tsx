import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  CircleCheck,
  CircleDashed,
  Database,
  FlaskConical,
  Percent,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ProntidaoComercial } from '../components/ProntidaoComercial';
import { api } from '../lib/api';

interface Saude {
  status: string;
  banco: 'ok' | 'erro';
  versao: string;
  horario: string;
}

const ATALHOS = [
  {
    titulo: 'Catálogo unificado',
    descricao: 'Produtos, fotos, garantia, condições por modalidade, estoque e resolução de conflitos.',
    caminho: '/catalogo',
    icone: BookOpen,
  },
  {
    titulo: 'Taxas comerciais',
    descricao: 'Taxas oficiais vigentes por plano, bandeira, modalidade e parcelamento.',
    caminho: '/taxas',
    icone: Percent,
  },
  {
    titulo: 'Maria Clara & Treinamento',
    descricao: 'Prompts, técnicas, exemplos aprovados de treinamento, base de conhecimento e canais.',
    caminho: '/inteligencia',
    icone: BrainCircuit,
  },
  {
    titulo: 'Laboratório & Homologação',
    descricao: 'Testar conversas em 1 clique, ensinar respostas e rodar baterias de homologação.',
    caminho: '/laboratorio',
    icone: FlaskConical,
  },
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
        <p className="text-xs font-medium uppercase tracking-wider text-brand-600">consolidação comercial</p>
        <h2 className="mt-2 text-xl font-semibold text-slate-900">
          catálogo unificado, treinamento e prontidão sob controle
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          todos os produtos, fotos, condições comerciais por modalidade, estoque, canais oficiais e exemplos de
          treinamento da Maria Clara ficam organizados em fonte única, prontos para validação no Laboratório e
          homologação automatizada.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-brand-50 px-3 py-1 font-medium text-brand-700">
            versão 3.6.0
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">
            fonte comercial única · aprovação manual de prompts
          </span>
        </div>
      </section>

      <ProntidaoComercial modo="dashboard" />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {ATALHOS.map((item) => (
          <Link
            key={item.caminho}
            to={item.caminho}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-brand-300 hover:shadow-sm"
          >
            <div>
              <div className="inline-flex rounded-xl bg-brand-50 p-2.5 text-brand-700">
                <item.icone size={19} />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-slate-900 group-hover:text-brand-700">
                {item.titulo}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{item.descricao}</p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-brand-700">
              Abrir <ArrowUpRight size={14} />
            </span>
          </Link>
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
          <h3 className="text-sm font-semibold text-slate-900">fluxo recomendado antes da homologação real</h3>
          <ol className="mt-4 space-y-2.5 text-sm text-slate-600">
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
              Resolver eventuais conflitos cadastrais e publicar condições vigentes no Catálogo
            </li>
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
              Confirmar taxas vigentes e canais oficiais validados (Ton e Stone)
            </li>
            <li className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
              Validar respostas no Laboratório, registrar ensinamentos e rodar a bateria de Homologação
            </li>
          </ol>
          <Link
            to="/laboratorio?aba=homologacao"
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
          >
            ir para homologação <ArrowUpRight size={15} />
          </Link>
        </section>
      </div>
    </div>
  );
}
