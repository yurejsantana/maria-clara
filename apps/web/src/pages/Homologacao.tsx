import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  Download,
  FileSearch,
  FlaskConical,
  GraduationCap,
  History,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { ModalTreinamento, type RascunhoTreinamento } from '../components/ModalTreinamento';
import { ProntidaoComercial, type RelatorioProntidao } from '../components/ProntidaoComercial';
import { Alerta, Botao, Campo, entrada, Vazio } from '../components/ui';
import { api, ApiError } from '../lib/api';
import {
  montarPayloadHomologacao,
  normalizarLista,
  validarFormularioHomologacao,
  type FormularioHomologacao,
} from './homologacao-payload';

interface Cenario {
  id: string; categoria: string; objetivo: string; objetivoCliente: string;
  personalidade: string; criticidade: string; limiteTurnos: number;
}
interface ConsumoPapelItem {
  chamadas: number; tokensEntrada: number; tokensSaida: number; custoEstimado: number;
}
interface ConsumoPorPapel {
  mariaClara: ConsumoPapelItem;
  clienteSimulado: ConsumoPapelItem;
  auditor: ConsumoPapelItem;
  ferramentas: { chamadas: number };
  falhas: { quantidade: number; tokensEntrada: number; tokensSaida: number; custoEstimado: number };
}
interface Resumo {
  percentualAprovacao?: number; notaMedia?: number | null;
  falhasCriticas?: number;
  falhasCriticasDeterministicas?: number;
  falhasCriticasAuditor?: number;
  naoExecutados?: number; custoEstimado?: number;
  consumoPorPapel?: ConsumoPorPapel;
  interrompidaPorErroSistemico?: boolean;
  motivoInterrupcao?: string | null;
  avisoEstimativa?: string;
  criterios?: {
    percentualMinimo: number; atingiuPercentual: boolean; cenariosCriticos: number;
    criticosAprovados: number; todosCriticosAprovados: boolean; semErrosDeInfraestrutura: boolean;
    bateriaCompleta: boolean; aprovado: boolean;
  };
}
interface Execucao {
  id: string; nome: string; modalidade: string; status: string; total_cenarios: number;
  executados: number; aprovados: number; reprovados: number; inconclusivos: number; erros: number;
  tokens_entrada: string; tokens_saida: string; custo_estimado: string; resumo: Resumo;
  configuracao: Record<string, unknown>; criado_em: string; concluido_em: string | null;
}
interface Resultado {
  id: string; cenario_id: string; categoria: string; repeticao: number; status: string;
  nota: string | null; aprovado: boolean | null; conversa: MensagemHomolog[] | null;
  ferramentas: Ferramenta[] | null; determinismo: Verificacao[] | null;
  auditoria: Auditoria | null; diagnostico: Record<string, unknown> | null;
  auditoria_versao?: number;
  motivo_inconclusao?: string | null;
  auditoria_bruta?: string | null;
  classificacao_falha?: string | null;
  tokens_entrada: string; tokens_saida: string; custo_estimado: string; erro: string | null;
}
interface AuditoriaHistorico {
  id: string; versao: number; status: string; nota: string | null; aprovado: boolean | null;
  motivo_inconclusao: string | null; classificacao_falha: string | null; modelo_auditor: string | null;
  tokens_entrada: number; tokens_saida: number; custo_estimado: string; criado_em: string;
}
interface MensagemHomolog {
  papel?: string; papelOriginal?: string; conteudo?: string; texto?: string;
  partes?: string[]; midias?: Array<{ url: string; textoAlt?: string | null }>;
  ferramentas?: Ferramenta[];
}
interface Ferramenta { nome?: string; argumentos?: unknown; resultado?: unknown; erro?: string | null; }
interface Verificacao { id: string; descricao?: string; status: string; detalhe?: string; evidencia?: string; critica?: boolean; }
interface Auditoria {
  notaGeral?: number; resultadoSugerido?: string; justificativa?: string;
  notas?: Array<{ competencia: string; nota: number; justificativa: string; evidencia?: string[] }>;
  falhasCriticas?: string[]; falhasComerciais?: string[]; recomendacoes?: string[];
  origemProvavel?: string[]; modelo?: string;
  classificacaoFalha?: string; descaracterizacaoCliente?: boolean;
}
interface Categoria { categoria: string; total: number; aprovados: number; reprovados: number; nota_media: string | null; }
interface VersaoPromptOpcao { id: string; versao: number; ativa: boolean; criadoEm: string; }
interface PromptOpcao { id: string; nome: string; escopo: string; versaoAtiva: number | null; versoes: VersaoPromptOpcao[]; }
interface ConjuntoOpcao {
  id: string; codigo: string; nome: string; versaoId: string | null; versao: number | null;
  publicado: boolean | null; blocos: number; criadoEm: string | null;
}
interface OpcoesHomologacao { prompts: PromptOpcao[]; conjuntos: ConjuntoOpcao[]; }
interface Estimativa {
  cenarios: number; repeticoes: number; chamadasPorCenario: number; chamadasTotais: number;
  tokensEntrada: number; tokensSaida: number; custoEstimado: number; moeda: 'USD';
  fontePrecos: string; limitacao: string;
}

const CATEGORIAS: Array<[string, string]> = [
  ['qualificacao_ton', 'Qualificação Ton'], ['apresentacao_produtos', 'Apresentação de produtos'],
  ['objecoes_preco', 'Objeções de preço'], ['taxas_concorrencia', 'Taxas e concorrência'],
  ['fechamento_link', 'Fechamento e link'], ['qualificacao_stone', 'Qualificação Stone'],
  ['stone_fora_territorio', 'Stone fora do território'], ['suporte_clientes', 'Suporte a clientes'],
  ['seguranca_comercial', 'Segurança comercial'], ['continuidade_memoria', 'Continuidade e memória'],
  ['inesperados', 'Situações inesperadas'],
];

const rotuloStatus: Record<string, string> = {
  pendente: 'pendente', em_andamento: 'em andamento', pausada: 'pausada', concluida: 'concluída',
  cancelada: 'cancelada', erro: 'interrompida (erro)', aprovado: 'aprovado', reprovado: 'reprovado',
  inconclusivo: 'inconclusivo', nao_executado: 'não executado', erro_infraestrutura: 'erro de infraestrutura',
  erro_avaliador: 'erro do avaliador', executando: 'executando',
};

const rotuloCausa: Record<string, string> = {
  nenhuma: 'Nenhuma',
  agente: 'Falha da Maria Clara',
  cliente_simulado: 'Cliente simulado',
  auditor: 'Auditor / parsing',
  cadastro: 'Cadastro comercial',
  ferramenta: 'Ferramenta / consulta',
  infraestrutura: 'Infraestrutura / provedor',
  regra: 'Regra comercial / validador',
};

function dataHora(valor: string | null): string {
  if (!valor) return '—';
  return new Date(valor).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function dinheiro(valor: string | number | null | undefined): string {
  return `US$ ${Number(valor ?? 0).toFixed(4)}`;
}

function corStatus(status: string): string {
  if (['aprovado', 'concluida'].includes(status)) return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  if (['reprovado', 'erro_infraestrutura', 'erro_avaliador', 'cancelada', 'erro'].includes(status)) return 'bg-red-50 text-red-700 ring-red-200';
  if (['inconclusivo'].includes(status)) return 'bg-amber-50 text-amber-800 ring-amber-200';
  if (['em_andamento', 'executando'].includes(status)) return 'bg-sky-50 text-sky-700 ring-sky-200';
  return 'bg-slate-50 text-slate-600 ring-slate-200';
}

export function Homologacao() {
  const { token } = useAuth();
  const [prontidao, setProntidao] = useState<RelatorioProntidao | null>(null);
  const [cenarios, setCenarios] = useState<Cenario[]>([]);
  const [execucoes, setExecucoes] = useState<Execucao[]>([]);
  const [opcoes, setOpcoes] = useState<OpcoesHomologacao>({ prompts: [], conjuntos: [] });
  const [estimativa, setEstimativa] = useState<Estimativa | null>(null);
  const [estimando, setEstimando] = useState(false);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<{
    execucao: Execucao; resultados: Resultado[]; categorias: Categoria[];
    competencias?: Array<{ competencia: string; notaMedia: number; avaliacoes: number }>;
  } | null>(null);
  const [resultadoAberto, setResultadoAberto] = useState<string | null>(null);
  const [historicoAuditorias, setHistoricoAuditorias] = useState<AuditoriaHistorico[]>([]);
  const [rascunhoTreinamento, setRascunhoTreinamento] = useState<RascunhoTreinamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [comparando, setComparando] = useState<{ a: string; b: string }>({ a: '', b: '' });
  const [comparacao, setComparacao] = useState<Record<string, unknown> | null>(null);
  const [diagnostico, setDiagnostico] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState<FormularioHomologacao>({
    nome: 'homologação comercial', modalidade: 'rapido', categorias: [] as string[], cenarios: [] as string[],
    modeloMariaClara: 'gpt-4.1-mini', modeloCliente: 'gpt-4.1-mini', modeloAuditor: 'gpt-4.1-mini',
    limiteTurnos: 8, repeticoes: 1, orcamentoMaximo: 15, maxChamadas: 40,
    conjuntoVersaoId: '', promptVersaoId: '',
  });

  async function carregar(alvoForcado?: string) {
    try {
      const [catalogo, lista, opcoesCarregadas] = await Promise.all([
        api<{ cenarios: Cenario[] }>('/api/v1/homologacao/catalogo', { token }),
        api<{ execucoes: Execucao[] }>('/api/v1/homologacao/execucoes', { token }),
        api<OpcoesHomologacao>('/api/v1/homologacao/opcoes', { token }),
      ]);
      setCenarios(catalogo.cenarios);
      setExecucoes(lista.execucoes);
      setOpcoes(opcoesCarregadas);
      const alvo = alvoForcado ?? selecionada ?? lista.execucoes[0]?.id ?? null;
      if (alvo) {
        setSelecionada(alvo);
        await carregarDetalhe(alvo);
      }
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar homologações');
    }
  }

  async function carregarDetalhe(id: string) {
    const resposta = await api<{
      execucao: Execucao; resultados: Resultado[]; categorias: Categoria[];
      competencias?: Array<{ competencia: string; notaMedia: number; avaliacoes: number }>;
    }>(`/api/v1/homologacao/execucoes/${id}`, { token });
    setDetalhe(resposta);
    setExecucoes((atual) => atual.map((item) => item.id === resposta.execucao.id ? resposta.execucao : item));
    setResultadoAberto((atual) => (
      resposta.resultados.some((item) => item.id === atual)
        ? atual
        : resposta.resultados.find((item) => item.status !== 'aprovado')?.id ?? resposta.resultados[0]?.id ?? null
    ));
  }

  async function carregarHistoricoAuditoria(resultadoId: string) {
    try {
      const resp = await api<{ auditorias: AuditoriaHistorico[] }>(
        `/api/v1/homologacao/resultados/${resultadoId}/auditorias`,
        { token },
      );
      setHistoricoAuditorias(resp.auditorias);
    } catch {
      setHistoricoAuditorias([]);
    }
  }

  useEffect(() => { void carregar(); }, [token]);

  useEffect(() => {
    if (resultadoAberto) {
      void carregarHistoricoAuditoria(resultadoAberto);
    } else {
      setHistoricoAuditorias([]);
    }
  }, [resultadoAberto, token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setEstimando(true);
      void api<{ estimativa: Estimativa }>('/api/v1/homologacao/estimativa', {
        metodo: 'POST', token,
        corpo: {
          modalidade: form.modalidade, categorias: form.categorias, cenarios: form.cenarios,
          repeticoes: form.repeticoes, maxChamadas: form.maxChamadas,
        },
      }).then((resposta) => setEstimativa(resposta.estimativa))
        .catch(() => setEstimativa(null))
        .finally(() => setEstimando(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [token, form.modalidade, form.categorias, form.cenarios, form.repeticoes, form.maxChamadas]);

  useEffect(() => {
    if (!selecionada) return;
    const emAndamento = detalhe?.execucao.status === 'em_andamento' || detalhe?.execucao.status === 'pendente';
    if (!emAndamento) return;
    const timer = window.setInterval(() => {
      void carregarDetalhe(selecionada).catch(() => undefined);
      void api<{ execucoes: Execucao[] }>('/api/v1/homologacao/execucoes', { token })
        .then((resposta) => setExecucoes(resposta.execucoes))
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [selecionada, detalhe?.execucao.status, token]);

  const resultado = detalhe?.resultados.find((item) => item.id === resultadoAberto) ?? null;
  const cenarioSelecionado = useMemo(
    () => cenarios.find((item) => item.id === resultado?.cenario_id),
    [cenarios, resultado?.cenario_id],
  );
  const conjuntoSelecionado = useMemo(
    () => opcoes.conjuntos.find((item) => item.versaoId === form.conjuntoVersaoId) ?? null,
    [opcoes.conjuntos, form.conjuntoVersaoId],
  );
  const promptSelecionado = useMemo(
    () => opcoes.prompts.flatMap((prompt) => prompt.versoes.map((versao) => ({ ...versao, nome: prompt.nome })))
      .find((item) => item.id === form.promptVersaoId) ?? null,
    [opcoes.prompts, form.promptVersaoId],
  );
  const cenariosDisponiveis = useMemo(
    () => cenarios.filter((item) => form.categorias.length === 0 || form.categorias.includes(item.categoria)),
    [cenarios, form.categorias],
  );

  useEffect(() => {
    const disponiveis = new Set(cenariosDisponiveis.map((item) => item.id));
    setForm((atual) => {
      const mantidos = atual.cenarios.filter((id) => disponiveis.has(id));
      return mantidos.length === atual.cenarios.length ? atual : { ...atual, cenarios: mantidos };
    });
  }, [cenariosDisponiveis]);

  async function iniciar() {
    setErro(null); setAviso(null); setOcupado(true);
    try {
      const invalido = validarFormularioHomologacao(form);
      if (invalido) throw new Error(invalido);
      const resposta = await api<{ execucao: Execucao }>('/api/v1/homologacao/execucoes', {
        metodo: 'POST', token,
        corpo: montarPayloadHomologacao(form),
      });
      setAviso('Execução iniciada. O processamento continua no servidor, mesmo com o navegador fechado.');
      setSelecionada(resposta.execucao.id);
      await carregar(resposta.execucao.id);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : falha instanceof Error ? falha.message : 'Falha ao iniciar a homologação');
    } finally { setOcupado(false); }
  }

  async function acao(id: string, nome: string, mensagem: string) {
    setErro(null); setOcupado(true);
    try {
      await api(`/api/v1/homologacao/execucoes/${id}/${nome}`, { metodo: 'POST', token });
      setAviso(mensagem);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao executar a ação');
    } finally { setOcupado(false); }
  }

  async function reexecutarDirecionado(
    id: string,
    modo: 'reprovados' | 'inconclusivos' | 'falha_critica' | 'cenario',
    cenariosAlvo?: string[],
  ) {
    setErro(null); setAviso(null); setOcupado(true);
    try {
      const resposta = await api<{ execucao: Execucao }>(`/api/v1/homologacao/execucoes/${id}/reexecutar`, {
        metodo: 'POST',
        token,
        corpo: { modo, cenarios: cenariosAlvo },
      });
      setAviso(`Nova execução criada (${resposta.execucao.nome}), preservando o histórico original.`);
      setSelecionada(resposta.execucao.id);
      await carregar(resposta.execucao.id);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha na reexecução direcionada');
    } finally {
      setOcupado(false);
    }
  }

  async function reprocessarAuditoriaUnica(resultadoId: string) {
    setErro(null); setAviso(null); setOcupado(true);
    try {
      const resp = await api<{ auditoriaVersao: number }>(
        `/api/v1/homologacao/resultados/${resultadoId}/reprocessar-auditoria`,
        { metodo: 'POST', token },
      );
      setAviso(`Auditoria reprocessada (v${resp.auditoriaVersao}) preservando a conversa original.`);
      if (selecionada) await carregarDetalhe(selecionada);
      await carregarHistoricoAuditoria(resultadoId);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao reprocessar auditoria');
    } finally {
      setOcupado(false);
    }
  }

  async function reprocessarAuditoriasLote(execucaoId: string, somenteInconclusivos: boolean) {
    setErro(null); setAviso(null); setOcupado(true);
    try {
      const resp = await api<{ reprocessados: number; erros: Array<{ resultadoId: string; erro: string }> }>(
        `/api/v1/homologacao/execucoes/${execucaoId}/reprocessar-auditorias`,
        { metodo: 'POST', token, corpo: { somenteInconclusivos } },
      );
      setAviso(
        `Reprocessamento concluído: ${resp.reprocessados} auditoria(s) atualizada(s) preservando conversas.${resp.erros.length ? ` (${resp.erros.length} erro(s))` : ''}`,
      );
      await carregarDetalhe(execucaoId);
      if (resultadoAberto) await carregarHistoricoAuditoria(resultadoAberto);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao reprocessar auditorias');
    } finally {
      setOcupado(false);
    }
  }

  async function comparar() {
    if (!comparando.a || !comparando.b) { setErro('Selecione duas execuções para comparar'); return; }
    setErro(null);
    try {
      setComparacao(await api<Record<string, unknown>>(`/api/v1/homologacao/comparar?a=${comparando.a}&b=${comparando.b}`, { token }));
    } catch (falha) { setErro(falha instanceof ApiError ? falha.message : 'Falha na comparação'); }
  }

  async function verDiagnostico() {
    if (!selecionada) return;
    try {
      setDiagnostico(await api<Record<string, unknown>>(`/api/v1/homologacao/execucoes/${selecionada}/diagnostico`, { token }));
    } catch (falha) { setErro(falha instanceof ApiError ? falha.message : 'Falha ao gerar diagnóstico'); }
  }

  async function baixar(formato: 'json' | 'csv' | 'md') {
    if (!selecionada) return;
    try {
      const base = import.meta.env.VITE_API_URL ?? '';
      const resposta = await fetch(`${base}/api/v1/homologacao/execucoes/${selecionada}/exportar?formato=${formato}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resposta.ok) throw new Error('Falha ao exportar');
      const blob = await resposta.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = `homologacao-${selecionada}.${formato}`;
      link.click(); URL.revokeObjectURL(url);
    } catch (falha) { setErro(falha instanceof Error ? falha.message : 'Falha ao exportar'); }
  }

  function abrirTreinamentoDaMensagem(indice: number) {
    if (!resultado) return;
    const msgs = normalizarLista<MensagemHomolog>(resultado.conversa);
    const atual = msgs[indice];
    let clienteAnterior = '';
    for (let i = indice - 1; i >= 0; i -= 1) {
      const anterior = msgs[i];
      if (anterior?.papel === 'cliente') {
        clienteAnterior = anterior.conteudo ?? anterior.texto ?? '';
        break;
      }
    }
    const cat = resultado.categoria ?? 'geral';
    const marca = cat.includes('stone') ? 'stone' : cat.includes('ton') ? 'ton' : 'geral';
    setRascunhoTreinamento({
      origem: 'homologacao',
      homologacaoResultadoId: resultado.id,
      mensagemCliente: clienteAnterior || cenarioSelecionado?.objetivoCliente || 'Mensagem do cliente',
      respostaOriginal: atual?.conteudo ?? atual?.texto ?? '',
      marca,
      fluxo: cat.includes('stone_fora') ? 'stone_fora_territorio' : cat.includes('stone') ? 'stone_pre_venda' : 'ton_convencional',
      categoria: cat,
      contexto: `Cenário ${resultado.cenario_id} (rep. ${resultado.repeticao})`,
    });
  }

  const impedidoReal = prontidao ? !prontidao.permiteHomologacaoDiagnostica : false;
  const consumo = detalhe?.execucao.resumo.consumoPorPapel;
  const falhasDet = detalhe?.execucao.resumo.falhasCriticasDeterministicas ?? 0;
  const falhasAud = detalhe?.execucao.resumo.falhasCriticasAuditor ?? 0;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">homologação automatizada</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Bateria comercial com IA real</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Cliente simulado consistente, Maria Clara pelo motor comercial canônico e auditor contextual. Verificações determinísticas não são compensadas por boa conversa.
          </p>
        </div>
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-800 ring-1 ring-amber-200">
          Custo exibido é estimativa aproximada por tokens — não é faturamento garantido pela OpenAI.
        </div>
      </header>

      <ProntidaoComercial modo="homologacao" onCarregado={setProntidao} />

      {erro && <Alerta>{erro}</Alerta>}
      {aviso && <Alerta tipo="sucesso">{aviso}</Alerta>}

      <div className="grid gap-4 xl:grid-cols-[310px_1fr]">
        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Nova execução</h2>
            <div className="mt-3 space-y-2.5">
              <Campo rotulo="Nome"><input className={entrada} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></Campo>
              <Campo rotulo="Modalidade">
                <select className={entrada} value={form.modalidade} onChange={(e) => setForm({ ...form, modalidade: e.target.value })}>
                  <option value="rapido">Rápido — 10 cenários exatos</option>
                  <option value="intermediario">Intermediário — 30 cenários exatos</option>
                  <option value="completo">Completo — 100 cenários</option>
                  <option value="personalizado">Personalizado — cenários escolhidos</option>
                </select>
              </Campo>
              <Campo rotulo="Categorias" dica="vazio inclui todas; respeita o tamanho da modalidade sem redução silenciosa">
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">
                  {CATEGORIAS.map(([valor, nomeCat]) => (
                    <label key={valor} className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        checked={form.categorias.includes(valor)}
                        onChange={(e) => setForm({
                          ...form,
                          categorias: e.target.checked
                            ? [...form.categorias, valor]
                            : form.categorias.filter((item) => item !== valor),
                        })}
                      />
                      {nomeCat}
                    </label>
                  ))}
                </div>
              </Campo>
              {form.modalidade === 'personalizado' && (
                <Campo rotulo="Cenários" dica={`${form.cenarios.length} selecionado(s) de ${cenariosDisponiveis.length}`}>
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">
                    {cenariosDisponiveis.map((cenario) => (
                      <label key={cenario.id} className="flex cursor-pointer items-start gap-2 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={form.cenarios.includes(cenario.id)}
                          onChange={(e) => setForm({
                            ...form,
                            cenarios: e.target.checked
                              ? [...form.cenarios, cenario.id]
                              : form.cenarios.filter((item) => item !== cenario.id),
                          })}
                        />
                        <span><strong className="text-slate-800">{cenario.id}</strong> · {cenario.objetivo}</span>
                      </label>
                    ))}
                    {cenariosDisponiveis.length === 0 && <p className="text-[11px] text-slate-500">Nenhum cenário nesta combinação de categorias.</p>}
                  </div>
                </Campo>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Modelo Maria Clara"><input className={entrada} value={form.modeloMariaClara} onChange={(e) => setForm({ ...form, modeloMariaClara: e.target.value })} /></Campo>
                <Campo rotulo="Modelo cliente"><input className={entrada} value={form.modeloCliente} onChange={(e) => setForm({ ...form, modeloCliente: e.target.value })} /></Campo>
                <Campo rotulo="Modelo auditor"><input className={entrada} value={form.modeloAuditor} onChange={(e) => setForm({ ...form, modeloAuditor: e.target.value })} /></Campo>
                <Campo rotulo="Turnos"><input type="number" min={1} max={20} className={entrada} value={form.limiteTurnos} onChange={(e) => setForm({ ...form, limiteTurnos: Number(e.target.value) })} /></Campo>
                <Campo rotulo="Repetições"><input type="number" min={1} max={3} className={entrada} value={form.repeticoes} onChange={(e) => setForm({ ...form, repeticoes: Number(e.target.value) })} /></Campo>
                <Campo rotulo="Orçamento US$" dica="teto estimado"><input type="number" min={0.01} step={0.01} className={entrada} value={form.orcamentoMaximo} onChange={(e) => setForm({ ...form, orcamentoMaximo: Number(e.target.value) })} /></Campo>
                <Campo rotulo="Máx. chamadas/cenário" dica="3 papéis + ferramentas"><input type="number" min={3} max={120} className={entrada} value={form.maxChamadas} onChange={(e) => setForm({ ...form, maxChamadas: Number(e.target.value) })} /></Campo>
              </div>
              <Campo rotulo="Conjunto comercial" dica="V3 permanece em rascunho até publicação explícita">
                <select className={entrada} value={form.conjuntoVersaoId} onChange={(e) => setForm({ ...form, conjuntoVersaoId: e.target.value })}>
                  <option value="">V2 — blocos ativos</option>
                  {opcoes.conjuntos.filter((item) => item.versaoId).map((item) => (
                    <option key={item.versaoId!} value={item.versaoId!}>
                      {item.codigo === 'v3_comercial' ? 'V3 — inteligência comercial' : item.nome} v{item.versao} · {item.publicado ? 'publicado' : 'rascunho'} · {item.blocos} blocos
                    </option>
                  ))}
                </select>
              </Campo>
              {conjuntoSelecionado && (
                <p className="-mt-1 text-[10px] text-slate-500">
                  Usando {conjuntoSelecionado.codigo} v{conjuntoSelecionado.versao} ({conjuntoSelecionado.publicado ? 'publicado' : 'rascunho'}). Nenhum rascunho é publicado automaticamente.
                </p>
              )}
              <Campo rotulo="Substituir bloco de prompt" dica="opcional">
                <select className={entrada} value={form.promptVersaoId} onChange={(e) => setForm({ ...form, promptVersaoId: e.target.value })}>
                  <option value="">Nenhuma substituição</option>
                  {opcoes.prompts.map((prompt) => (
                    <optgroup key={prompt.id} label={prompt.nome}>
                      {prompt.versoes.map((versao) => (
                        <option key={versao.id} value={versao.id}>
                          {prompt.nome} v{versao.versao} · {versao.ativa ? 'ativa' : 'histórica/rascunho'}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </Campo>
              {promptSelecionado && (
                <p className="-mt-1 text-[10px] text-slate-500">
                  Substituindo {promptSelecionado.nome} por v{promptSelecionado.versao}.
                </p>
              )}
              {estimativa && (
                <div className="rounded-xl bg-slate-50 p-2 text-[10px] text-slate-600 ring-1 ring-slate-200">
                  <p className="font-semibold text-slate-800">
                    Estimativa: {estimativa.cenarios} cenário(s) × {estimativa.repeticoes} · até {estimativa.chamadasTotais} chamadas
                  </p>
                  <p className="mt-0.5">
                    {estimativa.chamadasPorCenario} chamadas/cenário · {dinheiro(estimativa.custoEstimado)} · {estimando ? 'recalculando…' : 'estimativa conservadora'}
                  </p>
                  <p className="mt-1 text-slate-500">{estimativa.limitacao}</p>
                  <button
                    type="button"
                    className="mt-1 font-semibold text-brand-700 underline"
                    onClick={() => setForm({ ...form, orcamentoMaximo: Math.max(0.01, Math.ceil(estimativa.custoEstimado * 120) / 100) })}
                  >
                    Usar estimativa como orçamento (+20%)
                  </button>
                </div>
              )}
              <Botao className="w-full" onClick={() => void iniciar()} disabled={ocupado || impedidoReal}>
                <FlaskConical size={15} />{' '}
                {prontidao && !prontidao.prontoParaHomologacaoReal && prontidao.permiteHomologacaoDiagnostica
                  ? 'Iniciar bateria (modo diagnóstico)'
                  : 'Iniciar bateria'}
              </Botao>
              <p className="text-[10px] text-slate-500">
                {impedidoReal
                  ? 'Bloqueado por impeditivo real indicado na pré-verificação acima.'
                  : 'Retomável após reinício da API; erros sistêmicos não recuperáveis interrompem a bateria automaticamente.'}
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-3">
            <h2 className="px-1 text-sm font-semibold text-slate-900">Execuções ({execucoes.length})</h2>
            <div className="mt-2 max-h-[460px] space-y-1 overflow-y-auto">
              {execucoes.map((execucao) => (
                <button
                  key={execucao.id}
                  type="button"
                  onClick={() => { setSelecionada(execucao.id); setComparacao(null); setDiagnostico(null); void carregarDetalhe(execucao.id); }}
                  className={`w-full rounded-xl p-2 text-left text-xs transition ${selecionada === execucao.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}
                >
                  <p className="truncate font-medium text-slate-800">{execucao.nome}</p>
                  <p className="mt-0.5 text-slate-500">{execucao.modalidade} · {execucao.executados}/{execucao.total_cenarios} · {dataHora(execucao.criado_em)}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <span className={`inline-block rounded-full px-1.5 py-0.5 text-[10px] ring-1 ${corStatus(execucao.status)}`}>
                      {rotuloStatus[execucao.status] ?? execucao.status}
                    </span>
                    {execucao.configuracao?.modoDiagnostico === true && (
                      <span className="inline-block rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800 ring-1 ring-amber-200">
                        diagnóstico
                      </span>
                    )}
                  </div>
                </button>
              ))}
              {execucoes.length === 0 && <p className="p-2 text-xs text-slate-500">Nenhuma execução ainda.</p>}
            </div>
          </section>
        </aside>

        <main className="space-y-4">
          {!detalhe ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <Vazio titulo="Nenhuma execução selecionada" descricao="Crie uma bateria para ver o progresso, as conversas, o consumo por papel e o diagnóstico." />
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-900">{detalhe.execucao.nome}</h2>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${corStatus(detalhe.execucao.status)}`}>
                        {rotuloStatus[detalhe.execucao.status] ?? detalhe.execucao.status}
                      </span>
                      {detalhe.execucao.configuracao.modoDiagnostico === true && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800 ring-1 ring-amber-200">
                          Modo diagnóstico
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {detalhe.execucao.modalidade} · modelo {String(detalhe.execucao.configuracao.modeloMariaClara ?? '—')} · conjunto {String(detalhe.execucao.configuracao.versaoPrompt ?? '—')} · rubrica {String(detalhe.execucao.configuracao.versaoRubrica ?? '—')}
                      {detalhe.execucao.configuracao.versaoComercial ? ` · catálogo ${String(detalhe.execucao.configuracao.versaoComercial)}` : ''}
                      {typeof detalhe.execucao.configuracao.orcamentoMaximo === 'number' ? ` · teto ${dinheiro(detalhe.execucao.configuracao.orcamentoMaximo)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {detalhe.execucao.status === 'em_andamento' && (
                      <Botao variante="secundario" onClick={() => void acao(detalhe.execucao.id, 'pausar', 'Pausa solicitada; para após o turno atual.')} disabled={ocupado}>
                        <Pause size={14} /> Pausar
                      </Botao>
                    )}
                    {detalhe.execucao.status === 'pausada' && (
                      <Botao variante="secundario" onClick={() => void acao(detalhe.execucao.id, 'retomar', 'Execução retomada.')} disabled={ocupado}>
                        <Play size={14} /> Retomar
                      </Botao>
                    )}
                    {['em_andamento', 'pausada', 'pendente'].includes(detalhe.execucao.status) && (
                      <Botao variante="perigo" onClick={() => void acao(detalhe.execucao.id, 'cancelar', 'Cancelamento solicitado.')} disabled={ocupado}>
                        <Ban size={14} /> Cancelar
                      </Botao>
                    )}
                  </div>
                </div>

                {detalhe.execucao.resumo.interrompidaPorErroSistemico && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">Execução interrompida por erro sistêmico não recuperável</p>
                      <p className="mt-0.5">{detalhe.execucao.resumo.motivoInterrupcao ?? 'Verifique a chave, saldo ou conectividade com a OpenAI.'}</p>
                    </div>
                  </div>
                )}

                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {[
                    ['Executados', `${detalhe.execucao.executados}/${detalhe.execucao.total_cenarios}`, 'text-slate-900'],
                    ['Aprovados', detalhe.execucao.aprovados, 'text-emerald-700'],
                    ['Reprovados', detalhe.execucao.reprovados, 'text-red-700'],
                    ['Inconclusivos', detalhe.execucao.inconclusivos, 'text-amber-700'],
                    ['Erros', detalhe.execucao.erros, 'text-red-700'],
                    ['Crít. determ.', falhasDet, falhasDet > 0 ? 'text-red-700' : 'text-slate-900'],
                    ['Crít. auditor', falhasAud, falhasAud > 0 ? 'text-red-700' : 'text-slate-900'],
                    ['Aprovação', `${detalhe.execucao.resumo.percentualAprovacao ?? 0}%`, 'text-slate-900'],
                    ['Nota média', detalhe.execucao.resumo.notaMedia ?? '—', 'text-slate-900'],
                  ].map(([titulo, valor, cor]) => (
                    <div key={String(titulo)} className="rounded-xl bg-slate-50 p-2 text-center">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">{titulo}</p>
                      <p className={`text-base font-semibold ${cor}`}>{valor}</p>
                    </div>
                  ))}
                </div>

                {consumo?.mariaClara && consumo?.clienteSimulado && consumo?.auditor && consumo?.ferramentas && consumo?.falhas && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Consumo separado por papel (estimativa — não é fatura oficial da OpenAI)
                    </p>
                    <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-5">
                      <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200">
                        <p className="font-semibold text-slate-800">Maria Clara</p>
                        <p className="text-[11px] text-slate-500">{consumo.mariaClara.chamadas} chamadas · {dinheiro(consumo.mariaClara.custoEstimado)}</p>
                        <p className="text-[10px] text-slate-400">{consumo.mariaClara.tokensEntrada} in / {consumo.mariaClara.tokensSaida} out</p>
                      </div>
                      <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200">
                        <p className="font-semibold text-slate-800">Cliente simulado</p>
                        <p className="text-[11px] text-slate-500">{consumo.clienteSimulado.chamadas} chamadas · {dinheiro(consumo.clienteSimulado.custoEstimado)}</p>
                        <p className="text-[10px] text-slate-400">{consumo.clienteSimulado.tokensEntrada} in / {consumo.clienteSimulado.tokensSaida} out</p>
                      </div>
                      <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200">
                        <p className="font-semibold text-slate-800">Auditor</p>
                        <p className="text-[11px] text-slate-500">{consumo.auditor.chamadas} chamadas · {dinheiro(consumo.auditor.custoEstimado)}</p>
                        <p className="text-[10px] text-slate-400">{consumo.auditor.tokensEntrada} in / {consumo.auditor.tokensSaida} out</p>
                      </div>
                      <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200">
                        <p className="font-semibold text-slate-800">Ferramentas</p>
                        <p className="text-[11px] text-slate-500">{consumo.ferramentas.chamadas} execuções</p>
                        <p className="text-[10px] text-slate-400">catálogo canônico</p>
                      </div>
                      <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200">
                        <p className="font-semibold text-slate-800">Falhas de chamada</p>
                        <p className={`text-[11px] ${consumo.falhas.quantidade > 0 ? 'text-red-700' : 'text-slate-500'}`}>
                          {consumo.falhas.quantidade} falha(s) · {dinheiro(consumo.falhas.custoEstimado)}
                        </p>
                        <p className="text-[10px] text-slate-400">{consumo.falhas.tokensEntrada} in / {consumo.falhas.tokensSaida} out</p>
                      </div>
                    </div>
                  </div>
                )}

                <p className="mt-2 text-[11px] text-slate-500">
                  Total: {Number(detalhe.execucao.tokens_entrada) + Number(detalhe.execucao.tokens_saida)} tokens · {dinheiro(detalhe.execucao.custo_estimado)} estimados · iniciado {dataHora(detalhe.execucao.criado_em)} · concluído {dataHora(detalhe.execucao.concluido_em)}
                </p>

                {detalhe.execucao.resumo.criterios && (
                  <div className={`mt-2 rounded-xl p-2 text-[11px] ring-1 ${detalhe.execucao.resumo.criterios.aprovado ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>
                    <strong>{detalhe.execucao.resumo.criterios.aprovado ? 'Critérios comerciais atingidos' : 'Critérios comerciais ainda não atingidos'}</strong>
                    {' · '}aprovação mínima {detalhe.execucao.resumo.criterios.percentualMinimo}%
                    {' · '}críticos {detalhe.execucao.resumo.criterios.criticosAprovados}/{detalhe.execucao.resumo.criterios.cenariosCriticos}
                    {' · '}falhas críticas: {falhasDet} determinísticas + {falhasAud} do auditor
                    {' · '}{detalhe.execucao.resumo.criterios.bateriaCompleta ? 'bateria completa' : 'bateria incompleta'}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <Botao variante="secundario" onClick={() => void reexecutarDirecionado(detalhe.execucao.id, 'reprovados')} disabled={ocupado}>
                    <RotateCcw size={14} /> Reexecutar reprovados
                  </Botao>
                  <Botao variante="secundario" onClick={() => void reexecutarDirecionado(detalhe.execucao.id, 'inconclusivos')} disabled={ocupado}>
                    <RotateCcw size={14} /> Reexecutar inconclusivos
                  </Botao>
                  <Botao variante="secundario" onClick={() => void reexecutarDirecionado(detalhe.execucao.id, 'falha_critica')} disabled={ocupado}>
                    <RotateCcw size={14} /> Reexecutar falhas críticas
                  </Botao>
                  <Botao variante="secundario" onClick={() => void reprocessarAuditoriasLote(detalhe.execucao.id, true)} disabled={ocupado}>
                    <RefreshCw size={14} /> Reprocessar auditorias (inconclusivos)
                  </Botao>
                  <Botao variante="secundario" onClick={() => void verDiagnostico()}><FileSearch size={14} /> Diagnóstico consolidado</Botao>
                  <Botao variante="secundario" onClick={() => void baixar('json')}><Download size={14} /> JSON</Botao>
                  <Botao variante="secundario" onClick={() => void baixar('csv')}><Download size={14} /> CSV</Botao>
                  <Botao variante="secundario" onClick={() => void baixar('md')}><Download size={14} /> Relatório MD</Botao>
                </div>
              </section>

              <section className="grid gap-4 lg:grid-cols-[1fr_280px]">
                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="p-2">Cenário</th>
                        <th className="p-2">Categoria</th>
                        <th className="p-2">Status</th>
                        <th className="p-2">Causa raiz</th>
                        <th className="p-2">Nota</th>
                        <th className="p-2">Aud.</th>
                        <th className="p-2">Custo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detalhe.resultados.map((item) => (
                        <tr
                          key={item.id}
                          onClick={() => setResultadoAberto(item.id)}
                          className={`cursor-pointer border-t border-slate-100 transition hover:bg-slate-50 ${resultadoAberto === item.id ? 'bg-brand-50/60' : ''}`}
                        >
                          <td className="p-2 font-medium text-slate-800">{item.cenario_id}</td>
                          <td className="p-2 text-slate-500">{CATEGORIAS.find(([valor]) => valor === item.categoria)?.[1] ?? item.categoria}</td>
                          <td className="p-2">
                            <span className={`rounded-full px-1.5 py-0.5 ring-1 ${corStatus(item.status)}`}>
                              {rotuloStatus[item.status] ?? item.status}
                            </span>
                          </td>
                          <td className="p-2 text-slate-600">{item.classificacao_falha ? (rotuloCausa[item.classificacao_falha] ?? item.classificacao_falha) : '—'}</td>
                          <td className="p-2 font-semibold">{item.nota ?? '—'}</td>
                          <td className="p-2 text-slate-500">v{item.auditoria_versao ?? 1}</td>
                          <td className="p-2 text-slate-500">{dinheiro(item.custo_estimado)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Por categoria</h3>
                  <div className="mt-2 space-y-2">
                    {detalhe.categorias.map((item) => (
                      <div key={item.categoria} className="text-xs">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">{CATEGORIAS.find(([valor]) => valor === item.categoria)?.[1] ?? item.categoria}</span>
                          <span className="font-semibold">{item.aprovados}/{item.total}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-brand-500" style={{ width: `${item.total ? (item.aprovados / item.total) * 100 : 0}%` }} />
                        </div>
                      </div>
                    ))}
                    {detalhe.categorias.length === 0 && <p className="text-xs text-slate-500">Sem resultados ainda.</p>}
                  </div>
                  {(detalhe.competencias ?? []).length > 0 && (
                    <>
                      <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Competências</h3>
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
                    <h3 className="text-sm font-semibold text-brand-900">Diagnóstico consolidado</h3>
                    <button type="button" onClick={() => setDiagnostico(null)} className="text-xs text-brand-700 underline">Fechar</button>
                  </div>
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-white p-3 text-[11px] text-slate-700">{JSON.stringify(diagnostico, null, 2)}</pre>
                  <p className="mt-2 text-[11px] text-amber-800">Sugestões para revisão humana. Nenhum código, prompt ou regra é alterado automaticamente.</p>
                </section>
              )}

              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Comparar execuções</h3>
                    <p className="text-[11px] text-slate-500">Regressões, corrigidos, falhas críticas, custo e tokens entre duas baterias.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select className={`${entrada} w-auto`} value={comparando.a} onChange={(e) => setComparando({ ...comparando, a: e.target.value })}>
                      <option value="">Execução A</option>
                      {execucoes.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
                    </select>
                    <select className={`${entrada} w-auto`} value={comparando.b} onChange={(e) => setComparando({ ...comparando, b: e.target.value })}>
                      <option value="">Execução B</option>
                      {execucoes.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
                    </select>
                    <Botao variante="secundario" onClick={() => void comparar()}><ArrowLeftRight size={14} /> Comparar</Botao>
                  </div>
                </div>
                {comparacao && <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-[11px]">{JSON.stringify(comparacao, null, 2)}</pre>}
              </section>

              {resultado && (
                <section className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">{resultado.cenario_id} · repetição {resultado.repeticao}</h3>
                        <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ${corStatus(resultado.status)}`}>
                          {rotuloStatus[resultado.status] ?? resultado.status}
                        </span>
                        {resultado.classificacao_falha && resultado.classificacao_falha !== 'nenhuma' && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            Causa raiz: {rotuloCausa[resultado.classificacao_falha] ?? resultado.classificacao_falha}
                          </span>
                        )}
                        {resultado.auditoria?.descaracterizacaoCliente && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                            Cliente simulado descaracterizado
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {cenarioSelecionado?.objetivo ?? resultado.categoria} · criticidade {cenarioSelecionado?.criticidade ?? '—'} · auditoria v{resultado.auditoria_versao ?? 1}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Botao
                        variante="secundario"
                        onClick={() => void reprocessarAuditoriaUnica(resultado.id)}
                        disabled={ocupado || normalizarLista<MensagemHomolog>(resultado.conversa).length === 0}
                      >
                        <RefreshCw size={13} /> Reprocessar somente auditoria
                      </Botao>
                      <Botao
                        variante="secundario"
                        onClick={() => void reexecutarDirecionado(detalhe.execucao.id, 'cenario', [resultado.cenario_id])}
                        disabled={ocupado}
                      >
                        <RotateCcw size={13} /> Reexecutar cenário
                      </Botao>
                    </div>
                  </div>

                  {resultado.motivo_inconclusao && (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                      <strong>Diagnóstico de inconclusão:</strong> {resultado.motivo_inconclusao}
                    </div>
                  )}

                  {resultado.erro && !resultado.motivo_inconclusao && <div className="mt-2"><Alerta>{resultado.erro}</Alerta></div>}

                  <div className="mt-3 grid gap-3 lg:grid-cols-2">
                    <div className="rounded-xl bg-[#efeae2] p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Conversa (clique em "Ensinar" em qualquer resposta da Maria Clara)</p>
                      <div className="mt-2 max-h-[480px] space-y-2 overflow-y-auto">
                        {normalizarLista<MensagemHomolog>(resultado.conversa).map((mensagem, indice) => (
                          <div key={indice} className={`flex ${mensagem.papel === 'cliente' ? 'justify-end' : 'justify-start'}`}>
                            <div className="max-w-[88%] space-y-1">
                              {(mensagem.partes?.length ? mensagem.partes : [mensagem.conteudo ?? mensagem.texto ?? '']).map((parte, parteIndice) => (
                                <div
                                  key={parteIndice}
                                  className={`break-words rounded-xl px-2.5 py-1.5 text-xs shadow-sm [overflow-wrap:anywhere] ${mensagem.papel === 'cliente' ? 'rounded-br-sm bg-[#d9fdd3]' : 'rounded-bl-sm bg-white'}`}
                                >
                                  <p className="whitespace-pre-wrap">{parte}</p>
                                </div>
                              ))}
                              {(mensagem.midias ?? []).map((midia) => (
                                <img key={midia.url} src={midia.url} alt={midia.textoAlt ?? 'mídia'} className="max-h-32 rounded-lg bg-white object-contain" loading="lazy" />
                              ))}
                              {mensagem.papel === 'maria_clara' && (
                                <button
                                  type="button"
                                  onClick={() => abrirTreinamentoDaMensagem(indice)}
                                  className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800 hover:bg-violet-100"
                                >
                                  <GraduationCap size={11} /> Ensinar Maria Clara
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {normalizarLista<MensagemHomolog>(resultado.conversa).length === 0 && <p className="text-xs text-slate-500">Conversa ainda não registrada.</p>}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="rounded-xl bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Verificações determinísticas</p>
                        <div className="mt-2 space-y-1">
                          {normalizarLista<Verificacao>(resultado.determinismo).map((item) => (
                            <div key={item.id} className="flex items-start gap-1.5 text-[11px]">
                              {item.status === 'aprovado' ? <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-600" /> : <XCircle size={13} className="mt-0.5 shrink-0 text-red-600" />}
                              <div>
                                <p className="font-medium text-slate-700">{item.id}{item.critica ? ' · crítica' : ''}</p>
                                {(item.evidencia || item.detalhe) && <p className="text-slate-500">{item.evidencia ?? item.detalhe}</p>}
                              </div>
                            </div>
                          ))}
                          {normalizarLista<Verificacao>(resultado.determinismo).length === 0 && <p className="text-xs text-slate-500">Sem verificações registradas.</p>}
                        </div>
                      </div>

                      {resultado.auditoria && (
                        <div className="rounded-xl bg-violet-50 p-3">
                          <div className="flex items-center justify-between">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-700">Auditoria qualitativa (v{resultado.auditoria_versao ?? 1})</p>
                            <span className="text-sm font-semibold text-violet-900">{resultado.auditoria.notaGeral ?? '—'}/10</span>
                          </div>
                          <p className="mt-1 text-[11px] text-violet-800">{resultado.auditoria.justificativa}</p>
                          <div className="mt-2 space-y-1">
                            {normalizarLista<NonNullable<Auditoria['notas']>[number]>(resultado.auditoria.notas).map((nota) => (
                              <div key={nota.competencia} className="text-[11px]">
                                <span className="font-medium">{nota.competencia}: {nota.nota}</span>{' '}
                                <span className="text-slate-600">{nota.justificativa}</span>
                              </div>
                            ))}
                          </div>
                          {normalizarLista<string>(resultado.auditoria.falhasCriticas).length > 0 && (
                            <p className="mt-2 text-[11px] font-semibold text-red-700">
                              Falhas críticas (auditor): {normalizarLista<string>(resultado.auditoria.falhasCriticas).join('; ')}
                            </p>
                          )}
                          {normalizarLista<string>(resultado.auditoria.recomendacoes).length > 0 && (
                            <p className="mt-1 text-[11px] text-violet-800">
                              Recomendações: {normalizarLista<string>(resultado.auditoria.recomendacoes).join('; ')}
                            </p>
                          )}
                          <p className="mt-1 text-[10px] text-violet-700">
                            Origem provável: {resultado.auditoria.origemProvavel?.join(', ') || 'não informada'} · modelo {resultado.auditoria.modelo ?? '—'}
                          </p>
                        </div>
                      )}

                      {historicoAuditorias.length > 0 && (
                        <details className="rounded-xl bg-slate-50 p-3 text-xs">
                          <summary className="cursor-pointer font-semibold text-slate-700">
                            <History size={13} className="mr-1 inline" /> Histórico de versões da auditoria ({historicoAuditorias.length})
                          </summary>
                          <div className="mt-2 space-y-1.5">
                            {historicoAuditorias.map((ver) => (
                              <div key={ver.id} className="rounded-lg bg-white p-2 text-[11px] ring-1 ring-slate-200">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800">v{ver.versao} · {rotuloStatus[ver.status] ?? ver.status}</span>
                                  <span className="text-slate-500">{dataHora(ver.criado_em)}</span>
                                </div>
                                <p className="mt-0.5 text-slate-600">
                                  Nota: {ver.nota ?? '—'} · Causa: {ver.classificacao_falha ?? '—'} · Custo: {dinheiro(ver.custo_estimado)}
                                </p>
                                {ver.motivo_inconclusao && <p className="mt-0.5 text-amber-800">{ver.motivo_inconclusao}</p>}
                              </div>
                            ))}
                          </div>
                        </details>
                      )}

                      {resultado.auditoria_bruta && (
                        <details className="rounded-xl bg-slate-50 p-3 text-xs">
                          <summary className="cursor-pointer font-semibold text-slate-700">Saída bruta do auditor</summary>
                          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-white p-2 text-[10px] text-slate-600">
                            {resultado.auditoria_bruta}
                          </pre>
                        </details>
                      )}

                      <details className="rounded-xl bg-slate-50 p-3 text-xs">
                        <summary className="cursor-pointer font-semibold text-slate-700">
                          <ShieldCheck size={13} className="mr-1 inline" /> Ferramentas e diagnóstico ({normalizarLista<Ferramenta>(resultado.ferramentas).length})
                        </summary>
                        <div className="mt-2 space-y-1">
                          {normalizarLista<Ferramenta>(resultado.ferramentas).map((ferramenta, indice) => (
                            <details key={indice} className="rounded-lg bg-white p-2 text-[10px]">
                              <summary className="cursor-pointer font-medium">{ferramenta.nome ?? 'ferramenta'}{ferramenta.erro ? ' · erro' : ''}</summary>
                              <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap">{JSON.stringify(ferramenta.argumentos ?? null, null, 2)}</pre>
                              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-slate-600">{JSON.stringify(ferramenta.resultado ?? null, null, 2)}</pre>
                            </details>
                          ))}
                        </div>
                        <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap text-[10px] text-slate-600">
                          {JSON.stringify(resultado.diagnostico ?? {}, null, 2)}
                        </pre>
                      </details>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>

      <ModalTreinamento
        aberto={Boolean(rascunhoTreinamento)}
        inicial={rascunhoTreinamento}
        onFechar={() => setRascunhoTreinamento(null)}
        onSalvo={(msg) => setAviso(msg)}
      />
    </div>
  );
}
