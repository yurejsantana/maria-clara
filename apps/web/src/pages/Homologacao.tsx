import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight, Ban, CheckCircle2, Download, FileSearch,
  FlaskConical, Pause, Play, RotateCcw, ShieldCheck, XCircle,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Alerta, Botao, Campo, entrada, Vazio } from '../components/ui';
import { api, ApiError } from '../lib/api';

interface Cenario {
  id: string; categoria: string; objetivo: string; objetivoCliente: string;
  personalidade: string; criticidade: string; limiteTurnos: number;
}
interface Execucao {
  id: string; nome: string; modalidade: string; status: string; total_cenarios: number;
  executados: number; aprovados: number; reprovados: number; inconclusivos: number; erros: number;
  tokens_entrada: string; tokens_saida: string; custo_estimado: string; resumo: Resumo;
  configuracao: Record<string, unknown>; criado_em: string; concluido_em: string | null;
}
interface Resumo {
  percentualAprovacao?: number; notaMedia?: number | null; falhasCriticas?: number;
  naoExecutados?: number; custoEstimado?: number;
  criterios?: {
    percentualMinimo: number; atingiuPercentual: boolean; cenariosCriticos: number;
    criticosAprovados: number; todosCriticosAprovados: boolean; semErrosDeInfraestrutura: boolean;
    bateriaCompleta: boolean; aprovado: boolean;
  };
}
interface Resultado {
  id: string; cenario_id: string; categoria: string; repeticao: number; status: string;
  nota: string | null; aprovado: boolean | null; conversa: MensagemHomolog[] | null;
  ferramentas: Ferramenta[] | null; determinismo: Verificacao[] | null;
  auditoria: Auditoria | null; diagnostico: Record<string, unknown> | null;
  tokens_entrada: string; tokens_saida: string; custo_estimado: string; erro: string | null;
}
interface MensagemHomolog {
  papel?: string; papelOriginal?: string; conteudo?: string; texto?: string;
  partes?: string[]; midias?: Array<{ url: string; textoAlt?: string | null }>;
  ferramentas?: Ferramenta[];
}
interface Ferramenta { nome?: string; argumentos?: unknown; resultado?: unknown; erro?: string | null; }
interface Verificacao { id: string; descricao?: string; status: string; detalhe?: string; critica?: boolean; }
interface Auditoria {
  notaGeral?: number; resultadoSugerido?: string; justificativa?: string;
  notas?: Array<{ competencia: string; nota: number; justificativa: string; evidencia?: string[] }>;
  falhasCriticas?: string[]; falhasComerciais?: string[]; recomendacoes?: string[];
  origemProvavel?: string[]; modelo?: string;
}
interface Categoria { categoria: string; total: number; aprovados: number; reprovados: number; nota_media: string | null; }

const CATEGORIAS: Array<[string, string]> = [
  ['qualificacao_ton', 'qualificação Ton'], ['apresentacao_produtos', 'apresentação de produtos'],
  ['objecoes_preco', 'objeções de preço'], ['taxas_concorrencia', 'taxas e concorrência'],
  ['fechamento_link', 'fechamento e link'], ['qualificacao_stone', 'qualificação Stone'],
  ['stone_fora_territorio', 'Stone fora do território'], ['suporte_clientes', 'suporte a clientes'],
  ['seguranca_comercial', 'segurança comercial'], ['continuidade_memoria', 'continuidade e memória'],
  ['inesperados', 'situações inesperadas'],
];

const rotuloStatus: Record<string, string> = {
  pendente: 'pendente', em_andamento: 'em andamento', pausada: 'pausada', concluida: 'concluída',
  cancelada: 'cancelada', aprovado: 'aprovado', reprovado: 'reprovado', inconclusivo: 'inconclusivo',
  nao_executado: 'não executado', erro_infraestrutura: 'erro de infraestrutura',
  erro_avaliador: 'erro do avaliador', executando: 'executando',
};

function dataHora(valor: string | null): string {
  if (!valor) return '—';
  return new Date(valor).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function dinheiro(valor: string | number | null | undefined): string {
  return `r$ ${Number(valor ?? 0).toFixed(4)}`;
}

function corStatus(status: string): string {
  if (['aprovado', 'concluida'].includes(status)) return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  if (['reprovado', 'erro_infraestrutura', 'erro_avaliador', 'cancelada'].includes(status)) return 'bg-red-50 text-red-700 ring-red-200';
  if (['em_andamento', 'executando'].includes(status)) return 'bg-sky-50 text-sky-700 ring-sky-200';
  return 'bg-slate-50 text-slate-600 ring-slate-200';
}

export function Homologacao() {
  const { token } = useAuth();
  const [cenarios, setCenarios] = useState<Cenario[]>([]);
  const [execucoes, setExecucoes] = useState<Execucao[]>([]);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<{
    execucao: Execucao; resultados: Resultado[]; categorias: Categoria[];
    competencias?: Array<{ competencia: string; notaMedia: number; avaliacoes: number }>;
  } | null>(null);
  const [resultadoAberto, setResultadoAberto] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [comparando, setComparando] = useState<{ a: string; b: string }>({ a: '', b: '' });
  const [comparacao, setComparacao] = useState<Record<string, unknown> | null>(null);
  const [diagnostico, setDiagnostico] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState({
    nome: 'homologação comercial', modalidade: 'rapido', categoria: '', cenarios: '',
    modeloMariaClara: 'gpt-4.1-mini', modeloCliente: 'gpt-4.1-mini', modeloAuditor: 'gpt-4.1-mini',
    limiteTurnos: 8, repeticoes: 1, orcamentoMaximo: 5, maxChamadas: 20, versaoPrompt: '3.5.0',
    conjuntoVersaoId: '', promptVersaoId: '',
  });

  async function carregar() {
    try {
      const [catalogo, lista] = await Promise.all([
        api<{ cenarios: Cenario[] }>('/api/v1/homologacao/catalogo', { token }),
        api<{ execucoes: Execucao[] }>('/api/v1/homologacao/execucoes', { token }),
      ]);
      setCenarios(catalogo.cenarios);
      setExecucoes(lista.execucoes);
      const alvo = selecionada ?? lista.execucoes[0]?.id ?? null;
      if (alvo) {
        setSelecionada(alvo);
        await carregarDetalhe(alvo);
      }
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'falha ao carregar homologações');
    }
  }

  async function carregarDetalhe(id: string) {
    const resposta = await api<{
      execucao: Execucao; resultados: Resultado[]; categorias: Categoria[];
      competencias?: Array<{ competencia: string; notaMedia: number; avaliacoes: number }>;
    }>(
      `/api/v1/homologacao/execucoes/${id}`, { token },
    );
    setDetalhe(resposta);
    setResultadoAberto((atual) => resposta.resultados.some((item) => item.id === atual)
      ? atual : resposta.resultados.find((item) => item.status === 'reprovado')?.id ?? null);
  }

  useEffect(() => { void carregar(); }, [token]);
  useEffect(() => {
    if (!selecionada) return;
    const emAndamento = detalhe?.execucao.status === 'em_andamento' || detalhe?.execucao.status === 'pendente';
    if (!emAndamento) return;
    const timer = window.setInterval(() => {
      void api<{ execucao: Execucao }>(`/api/v1/homologacao/execucoes/${selecionada}`, { token })
        .then(() => carregarDetalhe(selecionada))
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [selecionada, detalhe?.execucao.status, token]);

  const cenarioSelecionado = useMemo(() => cenarios.find((item) => item.id === resultadoAberto), [cenarios, resultadoAberto]);
  const resultado = detalhe?.resultados.find((item) => item.id === resultadoAberto) ?? null;

  async function iniciar() {
    setErro(null); setAviso(null); setOcupado(true);
    try {
      const resposta = await api<{ execucao: Execucao }>('/api/v1/homologacao/execucoes', {
        metodo: 'POST', token,
        corpo: {
          ...form,
          categorias: form.modalidade === 'personalizado' && form.categoria ? [form.categoria] : [],
          cenarios: form.modalidade === 'personalizado'
            ? form.cenarios.split(/[,\s]+/).map((item) => item.trim()).filter(Boolean) : [],
          conjuntoVersaoId: form.conjuntoVersaoId || null,
          promptVersaoId: form.promptVersaoId || null,
        },
      });
      setAviso('execução iniciada. o processamento continua no servidor, mesmo com o navegador fechado.');
      setSelecionada(resposta.execucao.id);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'falha ao iniciar a homologação');
    } finally { setOcupado(false); }
  }

  async function acao(id: string, nome: string, mensagem: string) {
    setErro(null); setOcupado(true);
    try {
      await api(`/api/v1/homologacao/execucoes/${id}/${nome}`, { metodo: 'POST', token });
      setAviso(mensagem);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'falha ao executar a ação');
    } finally { setOcupado(false); }
  }

  async function comparar() {
    if (!comparando.a || !comparando.b) { setErro('selecione duas execuções para comparar'); return; }
    setErro(null);
    try {
      setComparacao(await api<Record<string, unknown>>(`/api/v1/homologacao/comparar?a=${comparando.a}&b=${comparando.b}`, { token }));
    } catch (falha) { setErro(falha instanceof ApiError ? falha.message : 'falha na comparação'); }
  }

  async function verDiagnostico() {
    if (!selecionada) return;
    try {
      setDiagnostico(await api<Record<string, unknown>>(`/api/v1/homologacao/execucoes/${selecionada}/diagnostico`, { token }));
    } catch (falha) { setErro(falha instanceof ApiError ? falha.message : 'falha ao gerar diagnóstico'); }
  }

  async function baixar(formato: 'json' | 'csv' | 'md') {
    if (!selecionada) return;
    try {
      const base = import.meta.env.VITE_API_URL ?? '';
      const resposta = await fetch(`${base}/api/v1/homologacao/execucoes/${selecionada}/exportar?formato=${formato}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resposta.ok) throw new Error('falha ao exportar');
      const blob = await resposta.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = `homologacao-${selecionada}.${formato}`;
      link.click(); URL.revokeObjectURL(url);
    } catch (falha) { setErro(falha instanceof Error ? falha.message : 'falha ao exportar'); }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">homologação automatizada</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">bateria comercial com IA real</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            cliente simulado, maria clara pelo fluxo real e auditor independente. verificações determinísticas não são compensadas por boa conversa.
          </p>
        </div>
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-800 ring-1 ring-amber-200">
          custo é estimativa por tokens, não faturamento. execução real exige orçamento autorizado.
        </div>
      </header>

      {erro && <Alerta>{erro}</Alerta>}
      {aviso && <Alerta tipo="sucesso">{aviso}</Alerta>}

      <div className="grid gap-4 xl:grid-cols-[310px_1fr]">
        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">nova execução</h2>
            <div className="mt-3 space-y-2.5">
              <Campo rotulo="nome"><input className={entrada} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></Campo>
              <Campo rotulo="modalidade">
                <select className={entrada} value={form.modalidade} onChange={(e) => setForm({ ...form, modalidade: e.target.value })}>
                  <option value="rapido">rápido — 10 prioritários</option>
                  <option value="intermediario">intermediário — 30 representativos</option>
                  <option value="completo">completo — 100 cenários</option>
                  <option value="personalizado">personalizado</option>
                </select>
              </Campo>
              {form.modalidade === 'personalizado' && (
                <>
                  <Campo rotulo="categoria" dica="opcional; vazio inclui todas">
                    <select className={entrada} value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })}>
                      <option value="">todas</option>
                      {CATEGORIAS.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
                    </select>
                  </Campo>
                  <Campo rotulo="cenários" dica="ids separados por vírgula">
                    <textarea className={`${entrada} min-h-16`} value={form.cenarios} onChange={(e) => setForm({ ...form, cenarios: e.target.value })} placeholder="ton-qual-01, ton-obj-02" />
                  </Campo>
                </>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="modelo maria clara"><input className={entrada} value={form.modeloMariaClara} onChange={(e) => setForm({ ...form, modeloMariaClara: e.target.value })} /></Campo>
                <Campo rotulo="modelo cliente"><input className={entrada} value={form.modeloCliente} onChange={(e) => setForm({ ...form, modeloCliente: e.target.value })} /></Campo>
                <Campo rotulo="modelo auditor"><input className={entrada} value={form.modeloAuditor} onChange={(e) => setForm({ ...form, modeloAuditor: e.target.value })} /></Campo>
                <Campo rotulo="versão prompt"><input className={entrada} value={form.versaoPrompt} onChange={(e) => setForm({ ...form, versaoPrompt: e.target.value })} /></Campo>
                <Campo rotulo="turnos"><input type="number" min={1} max={20} className={entrada} value={form.limiteTurnos} onChange={(e) => setForm({ ...form, limiteTurnos: Number(e.target.value) })} /></Campo>
                <Campo rotulo="repetições"><input type="number" min={1} max={3} className={entrada} value={form.repeticoes} onChange={(e) => setForm({ ...form, repeticoes: Number(e.target.value) })} /></Campo>
                <Campo rotulo="orçamento r$"><input type="number" min={0.01} step={0.01} className={entrada} value={form.orcamentoMaximo} onChange={(e) => setForm({ ...form, orcamentoMaximo: Number(e.target.value) })} /></Campo>
                <Campo rotulo="máx. chamadas"><input type="number" min={1} max={50} className={entrada} value={form.maxChamadas} onChange={(e) => setForm({ ...form, maxChamadas: Number(e.target.value) })} /></Campo>
              </div>
              <Campo rotulo="id do conjunto V3" dica="opcional; vazio usa o publicado"><input className={entrada} value={form.conjuntoVersaoId} onChange={(e) => setForm({ ...form, conjuntoVersaoId: e.target.value })} /></Campo>
              <Campo rotulo="id da versão de prompt" dica="opcional; rascunhos são permitidos"><input className={entrada} value={form.promptVersaoId} onChange={(e) => setForm({ ...form, promptVersaoId: e.target.value })} /></Campo>
              <Botao className="w-full" onClick={() => void iniciar()} disabled={ocupado}><FlaskConical size={15} /> iniciar bateria</Botao>
              <p className="text-[10px] text-slate-500">a execução é retomável após reinício da api. cancelar interrompe no próximo turno.</p>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-3">
            <h2 className="px-1 text-sm font-semibold text-slate-900">execuções</h2>
            <div className="mt-2 max-h-[460px] space-y-1 overflow-y-auto">
              {execucoes.map((execucao) => (
                <button key={execucao.id} type="button" onClick={() => { setSelecionada(execucao.id); setComparacao(null); setDiagnostico(null); void carregarDetalhe(execucao.id); }}
                  className={`w-full rounded-xl p-2 text-left text-xs transition ${selecionada === execucao.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}>
                  <p className="truncate font-medium text-slate-800">{execucao.nome}</p>
                  <p className="mt-0.5 text-slate-500">{execucao.modalidade} · {execucao.executados}/{execucao.total_cenarios} · {dataHora(execucao.criado_em)}</p>
                  <span className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[10px] ring-1 ${corStatus(execucao.status)}`}>{rotuloStatus[execucao.status] ?? execucao.status}</span>
                </button>
              ))}
              {execucoes.length === 0 && <p className="p-2 text-xs text-slate-500">nenhuma execução ainda.</p>}
            </div>
          </section>
        </aside>

        <main className="space-y-4">
          {!detalhe ? <div className="rounded-2xl border border-slate-200 bg-white p-6"><Vazio titulo="nenhuma execução selecionada" descricao="crie uma bateria para ver o progresso, as conversas e o diagnóstico." /></div> : (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-900">{detalhe.execucao.nome}</h2>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${corStatus(detalhe.execucao.status)}`}>{rotuloStatus[detalhe.execucao.status] ?? detalhe.execucao.status}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {detalhe.execucao.modalidade} · modelo {String(detalhe.execucao.configuracao.modeloMariaClara ?? '—')} · prompt {String(detalhe.execucao.configuracao.versaoPrompt ?? '—')} · rubrica {String(detalhe.execucao.configuracao.versaoRubrica ?? '—')}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {detalhe.execucao.status === 'em_andamento' && <Botao variante="secundario" onClick={() => void acao(detalhe.execucao.id, 'pausar', 'pausa solicitada; a execução para após o turno atual.')} disabled={ocupado}><Pause size={14} /> pausar</Botao>}
                    {detalhe.execucao.status === 'pausada' && <Botao variante="secundario" onClick={() => void acao(detalhe.execucao.id, 'retomar', 'execução retomada.')} disabled={ocupado}><Play size={14} /> retomar</Botao>}
                    {['em_andamento', 'pausada', 'pendente'].includes(detalhe.execucao.status) && <Botao variante="perigo" onClick={() => void acao(detalhe.execucao.id, 'cancelar', 'cancelamento solicitado.')} disabled={ocupado}><Ban size={14} /> cancelar</Botao>}
                    <Botao variante="secundario" onClick={() => void acao(detalhe.execucao.id, 'reexecutar-reprovados', 'nova execução criada somente com reprovados e inconclusivos.')} disabled={ocupado}><RotateCcw size={14} /> reexecutar reprovados</Botao>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {[
                    ['executados', `${detalhe.execucao.executados}/${detalhe.execucao.total_cenarios}`],
                    ['aprovados', detalhe.execucao.aprovados], ['reprovados', detalhe.execucao.reprovados],
                    ['inconclusivos', detalhe.execucao.inconclusivos], ['erros', detalhe.execucao.erros],
                    ['aprovação', `${detalhe.execucao.resumo.percentualAprovacao ?? 0}%`],
                    ['nota média', detalhe.execucao.resumo.notaMedia ?? '—'],
                  ].map(([nome, valor]) => (
                    <div key={String(nome)} className="rounded-xl bg-slate-50 p-2 text-center">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">{nome}</p>
                      <p className="text-lg font-semibold text-slate-900">{valor}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  {Number(detalhe.execucao.tokens_entrada) + Number(detalhe.execucao.tokens_saida)} tokens · {dinheiro(detalhe.execucao.custo_estimado)} estimados · iniciado {dataHora(detalhe.execucao.criado_em)} · concluído {dataHora(detalhe.execucao.concluido_em)}
                </p>
                {detalhe.execucao.resumo.criterios && (
                  <div className={`mt-2 rounded-xl p-2 text-[11px] ring-1 ${detalhe.execucao.resumo.criterios.aprovado ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>
                    <strong>{detalhe.execucao.resumo.criterios.aprovado ? 'critérios comerciais atingidos' : 'critérios comerciais ainda não atingidos'}</strong>
                    {' · '}aprovação mínima {detalhe.execucao.resumo.criterios.percentualMinimo}%
                    {' · '}críticos {detalhe.execucao.resumo.criterios.criticosAprovados}/{detalhe.execucao.resumo.criterios.cenariosCriticos}
                    {' · '}{detalhe.execucao.resumo.criterios.bateriaCompleta ? 'bateria completa' : 'bateria incompleta'}
                    {' · '}{detalhe.execucao.resumo.criterios.semErrosDeInfraestrutura ? 'sem erros de infraestrutura' : 'com erros de infraestrutura'}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Botao variante="secundario" onClick={() => void verDiagnostico()}><FileSearch size={14} /> diagnóstico consolidado</Botao>
                  <Botao variante="secundario" onClick={() => void baixar('json')}><Download size={14} /> json</Botao>
                  <Botao variante="secundario" onClick={() => void baixar('csv')}><Download size={14} /> csv</Botao>
                  <Botao variante="secundario" onClick={() => void baixar('md')}><Download size={14} /> relatório md</Botao>
                </div>
              </section>

              <section className="grid gap-4 lg:grid-cols-[1fr_280px]">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr><th className="p-2">cenário</th><th className="p-2">categoria</th><th className="p-2">rep.</th><th className="p-2">status</th><th className="p-2">nota</th><th className="p-2">custo</th></tr>
                    </thead>
                    <tbody>
                      {detalhe.resultados.map((item) => (
                        <tr key={item.id} onClick={() => setResultadoAberto(item.id)} className={`cursor-pointer border-t border-slate-100 transition hover:bg-slate-50 ${resultadoAberto === item.id ? 'bg-brand-50/60' : ''}`}>
                          <td className="p-2 font-medium text-slate-800">{item.cenario_id}</td>
                          <td className="p-2 text-slate-500">{CATEGORIAS.find(([valor]) => valor === item.categoria)?.[1] ?? item.categoria}</td>
                          <td className="p-2">{item.repeticao}</td>
                          <td className="p-2"><span className={`rounded-full px-1.5 py-0.5 ring-1 ${corStatus(item.status)}`}>{rotuloStatus[item.status] ?? item.status}</span></td>
                          <td className="p-2 font-semibold">{item.nota ?? '—'}</td>
                          <td className="p-2 text-slate-500">{dinheiro(item.custo_estimado)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">por categoria</h3>
                  <div className="mt-2 space-y-2">
                    {detalhe.categorias.map((item) => (
                      <div key={item.categoria} className="text-xs">
                        <div className="flex justify-between gap-2"><span className="text-slate-600">{CATEGORIAS.find(([valor]) => valor === item.categoria)?.[1] ?? item.categoria}</span><span className="font-semibold">{item.aprovados}/{item.total}</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${item.total ? (item.aprovados / item.total) * 100 : 0}%` }} /></div>
                      </div>
                    ))}
                    {detalhe.categorias.length === 0 && <p className="text-xs text-slate-500">sem resultados ainda.</p>}
                  </div>
                  {(detalhe.competencias ?? []).length > 0 && (
                    <>
                      <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">competências</h3>
                      <div className="mt-2 space-y-1">
                        {(detalhe.competencias ?? []).map((item) => (
                          <div key={item.competencia} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-slate-600">{item.competencia}</span>
                            <span className="font-semibold text-slate-900">{item.notaMedia}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </section>

              {diagnostico && (
                <section className="rounded-2xl border border-brand-200 bg-brand-50/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-brand-900">diagnóstico consolidado</h3>
                    <button type="button" onClick={() => setDiagnostico(null)} className="text-xs text-brand-700 underline">fechar</button>
                  </div>
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-white p-3 text-[11px] text-slate-700">{JSON.stringify(diagnostico, null, 2)}</pre>
                  <p className="mt-2 text-[11px] text-amber-800">sugestões para revisão humana. nenhum código, prompt ou regra é alterado automaticamente.</p>
                </section>
              )}

              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><h3 className="text-sm font-semibold text-slate-900">comparar execuções</h3><p className="text-[11px] text-slate-500">regressões, corrigidos, custo e tokens entre duas baterias.</p></div>
                  <div className="flex flex-wrap gap-2">
                    <select className={`${entrada} w-auto`} value={comparando.a} onChange={(e) => setComparando({ ...comparando, a: e.target.value })}><option value="">execução a</option>{execucoes.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select>
                    <select className={`${entrada} w-auto`} value={comparando.b} onChange={(e) => setComparando({ ...comparando, b: e.target.value })}><option value="">execução b</option>{execucoes.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select>
                    <Botao variante="secundario" onClick={() => void comparar()}><ArrowLeftRight size={14} /> comparar</Botao>
                  </div>
                </div>
                {comparacao && <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-[11px]">{JSON.stringify(comparacao, null, 2)}</pre>}
              </section>

              {resultado && (
                <section className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{resultado.cenario_id} · repetição {resultado.repeticao}</h3>
                      <p className="text-[11px] text-slate-500">{cenarioSelecionado?.objetivo ?? resultado.categoria} · criticidade {cenarioSelecionado?.criticidade ?? '—'}</p>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ${corStatus(resultado.status)}`}>{rotuloStatus[resultado.status] ?? resultado.status}</span>
                  </div>

                  {resultado.erro && <Alerta>{resultado.erro}</Alerta>}

                  <div className="mt-3 grid gap-3 lg:grid-cols-2">
                    <div className="rounded-xl bg-[#efeae2] p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">conversa</p>
                      <div className="mt-2 max-h-[460px] space-y-2 overflow-y-auto">
                        {(resultado.conversa ?? []).map((mensagem, indice) => (
                          <div key={indice} className={`flex ${mensagem.papel === 'cliente' ? 'justify-end' : 'justify-start'}`}>
                            <div className="max-w-[88%] space-y-1">
                              {(mensagem.partes?.length ? mensagem.partes : [mensagem.conteudo ?? mensagem.texto ?? '']).map((parte, parteIndice) => (
                                <div key={parteIndice} className={`break-words rounded-xl px-2.5 py-1.5 text-xs shadow-sm [overflow-wrap:anywhere] ${mensagem.papel === 'cliente' ? 'rounded-br-sm bg-[#d9fdd3]' : 'rounded-bl-sm bg-white'}`}>
                                  <p className="whitespace-pre-wrap">{parte}</p>
                                </div>
                              ))}
                              {(mensagem.midias ?? []).map((midia) => <img key={midia.url} src={midia.url} alt={midia.textoAlt ?? 'mídia'} className="max-h-32 rounded-lg bg-white object-contain" loading="lazy" />)}
                            </div>
                          </div>
                        ))}
                        {(resultado.conversa ?? []).length === 0 && <p className="text-xs text-slate-500">conversa ainda não registrada.</p>}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="rounded-xl bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">verificações determinísticas</p>
                        <div className="mt-2 space-y-1">
                          {(resultado.determinismo ?? []).map((item) => (
                            <div key={item.id} className="flex items-start gap-1.5 text-[11px]">
                              {item.status === 'aprovado' ? <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-600" /> : <XCircle size={13} className="mt-0.5 shrink-0 text-red-600" />}
                              <div><p className="font-medium text-slate-700">{item.id}{item.critica ? ' · crítica' : ''}</p>{item.detalhe && <p className="text-slate-500">{item.detalhe}</p>}</div>
                            </div>
                          ))}
                          {(resultado.determinismo ?? []).length === 0 && <p className="text-xs text-slate-500">sem verificações registradas.</p>}
                        </div>
                      </div>

                      {resultado.auditoria && (
                        <div className="rounded-xl bg-violet-50 p-3">
                          <div className="flex items-center justify-between"><p className="text-[10px] font-semibold uppercase tracking-wide text-violet-700">auditoria qualitativa</p><span className="text-sm font-semibold text-violet-900">{resultado.auditoria.notaGeral ?? '—'}/10</span></div>
                          <p className="mt-1 text-[11px] text-violet-800">{resultado.auditoria.justificativa}</p>
                          <div className="mt-2 space-y-1">
                            {(resultado.auditoria.notas ?? []).map((nota) => (
                              <div key={nota.competencia} className="text-[11px]"><span className="font-medium">{nota.competencia}: {nota.nota}</span> <span className="text-slate-600">{nota.justificativa}</span></div>
                            ))}
                          </div>
                          {(resultado.auditoria.falhasCriticas ?? []).length > 0 && <p className="mt-2 text-[11px] font-semibold text-red-700">falhas críticas: {resultado.auditoria.falhasCriticas?.join('; ')}</p>}
                          {(resultado.auditoria.recomendacoes ?? []).length > 0 && <p className="mt-1 text-[11px] text-violet-800">recomendações: {resultado.auditoria.recomendacoes?.join('; ')}</p>}
                          <p className="mt-1 text-[10px] text-violet-700">origem provável: {resultado.auditoria.origemProvavel?.join(', ') || 'não informada'} · modelo {resultado.auditoria.modelo ?? '—'}</p>
                        </div>
                      )}

                      <details className="rounded-xl bg-slate-50 p-3 text-xs">
                        <summary className="cursor-pointer font-semibold text-slate-700"><ShieldCheck size={13} className="mr-1 inline" /> ferramentas e diagnóstico ({resultado.ferramentas?.length ?? 0})</summary>
                        <div className="mt-2 space-y-1">
                          {(resultado.ferramentas ?? []).map((ferramenta, indice) => (
                            <details key={indice} className="rounded-lg bg-white p-2 text-[10px]">
                              <summary className="cursor-pointer font-medium">{ferramenta.nome ?? 'ferramenta'}{ferramenta.erro ? ' · erro' : ''}</summary>
                              <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap">{JSON.stringify(ferramenta.argumentos ?? null, null, 2)}</pre>
                              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-slate-600">{JSON.stringify(ferramenta.resultado ?? null, null, 2)}</pre>
                            </details>
                          ))}
                        </div>
                        <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap text-[10px] text-slate-600">{JSON.stringify(resultado.diagnostico ?? {}, null, 2)}</pre>
                      </details>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
