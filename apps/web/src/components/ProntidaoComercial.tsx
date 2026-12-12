import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpRight, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';

export type NivelProntidao = 'completo' | 'atencao' | 'bloqueador';

export interface ItemProntidao {
  id: string;
  titulo: string;
  nivel: NivelProntidao;
  resumo: string;
  detalhes: string[];
  linkCorrecao: string;
  rotuloAcao: string;
  bloqueiaHomologacaoReal?: boolean;
}

export interface RelatorioProntidao {
  geradoEm: string;
  statusGeral: NivelProntidao;
  prontoParaHomologacaoReal: boolean;
  permiteHomologacaoDiagnostica: boolean;
  impeditivosHomologacao: string[];
  avisosDiagnosticos: string[];
  resumoContagens: {
    completos: number;
    atencao: number;
    bloqueadores: number;
  };
  versaoComercial: {
    assinatura: string;
    totalVersoes: number;
    condicoesPublicadas: number;
    conflitosPendentes: number;
    ultimaAtualizacao: string | null;
  };
  itens: ItemProntidao[];
}

function corNivel(nivel: NivelProntidao): string {
  if (nivel === 'completo') return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  if (nivel === 'atencao') return 'bg-amber-50 text-amber-800 ring-amber-200';
  return 'bg-red-50 text-red-700 ring-red-200';
}

function rotuloNivel(nivel: NivelProntidao): string {
  if (nivel === 'completo') return 'Completo';
  if (nivel === 'atencao') return 'Atenção';
  return 'Bloqueador';
}

function IconeNivel({ nivel }: { nivel: NivelProntidao }) {
  if (nivel === 'completo') return <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />;
  if (nivel === 'atencao') return <AlertTriangle size={15} className="shrink-0 text-amber-600" />;
  return <ShieldAlert size={15} className="shrink-0 text-red-600" />;
}

export function ProntidaoComercial({
  modo = 'dashboard',
  onCarregado,
}: {
  modo?: 'dashboard' | 'homologacao';
  onCarregado?: (relatorio: RelatorioProntidao) => void;
}) {
  const { token } = useAuth();
  const [relatorio, setRelatorio] = useState<RelatorioProntidao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [expandido, setExpandido] = useState(modo === 'dashboard');

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      const resposta = await api<{ prontidao: RelatorioProntidao }>('/api/v1/prontidao', { token });
      setRelatorio(resposta.prontidao);
      onCarregado?.(resposta.prontidao);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao verificar prontidão comercial');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, [token]);

  if (carregando && !relatorio) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <p className="text-sm text-slate-500">Verificando prontidão comercial (sem consumo de IA)...</p>
      </section>
    );
  }

  if (erro || !relatorio) {
    return (
      <section className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {erro ?? 'Não foi possível verificar a prontidão comercial.'}
      </section>
    );
  }

  const pendentes = relatorio.itens.filter((item) => item.nivel !== 'completo');
  const itensExibidos = expandido ? relatorio.itens : pendentes;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {modo === 'homologacao' ? 'Pré-verificação de prontidão comercial' : 'Central de Prontidão Comercial'}
            </h3>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ${corNivel(relatorio.statusGeral)}`}>
              {rotuloNivel(relatorio.statusGeral)}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
              Catálogo {relatorio.versaoComercial.assinatura}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Verificação determinística sem gasto de IA: {relatorio.resumoContagens.completos} completo(s),{' '}
            {relatorio.resumoContagens.atencao} em atenção e {relatorio.resumoContagens.bloqueadores} bloqueador(es).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExpandido((atual) => !atual)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            {expandido ? 'Mostrar só pendências' : `Ver todos (${relatorio.itens.length})`}
          </button>
          <button
            type="button"
            onClick={() => void carregar()}
            disabled={carregando}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={12} className={carregando ? 'animate-spin' : ''} />
            Atualizar
          </button>
        </div>
      </div>

      {modo === 'homologacao' && !relatorio.permiteHomologacaoDiagnostica && (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <p className="font-semibold">Impeditivo real para homologação com IA:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {relatorio.impeditivosHomologacao.map((msg) => <li key={msg}>{msg}</li>)}
          </ul>
        </div>
      )}

      {modo === 'homologacao' && relatorio.permiteHomologacaoDiagnostica && !relatorio.prontoParaHomologacaoReal && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-semibold">
            Modo diagnóstico disponível: existem pendências comerciais, mas a bateria pode ser rodada para diagnóstico.
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {relatorio.avisosDiagnosticos.map((aviso) => <li key={aviso}>{aviso}</li>)}
          </ul>
        </div>
      )}

      {itensExibidos.length === 0 ? (
        <div className="mt-3 rounded-xl bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-800">
          Todas as verificações comerciais estão completas para esta versão do catálogo.
        </div>
      ) : (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {itensExibidos.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <IconeNivel nivel={item.nivel} />
                    <h4 className="text-xs font-semibold text-slate-900">{item.titulo}</h4>
                  </div>
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ring-1 ${corNivel(item.nivel)}`}>
                    {rotuloNivel(item.nivel)}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600">{item.resumo}</p>
                {item.detalhes.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-500">
                    {item.detalhes.slice(0, 2).map((det) => (
                      <li key={det} className="truncate" title={det}>• {det}</li>
                    ))}
                  </ul>
                )}
              </div>
              {!(modo === 'homologacao' && item.id === 'homologacao') && (
                <Link
                  to={item.linkCorrecao}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800"
                >
                  {item.rotuloAcao} <ArrowUpRight size={13} />
                </Link>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
