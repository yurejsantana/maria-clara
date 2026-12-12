import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bot,
  CheckCircle2,
  FlaskConical,
  GraduationCap,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  User,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { ModalTreinamento, type RascunhoTreinamento } from '../components/ModalTreinamento';
import { Alerta, BadgeEstado, Botao, Campo, entrada, Modal, Vazio } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { Homologacao } from './Homologacao';

interface Prompt { id: string; nome: string; versao_id: string | null; versao: number | null; }
interface Versao { id: string; prompt_id: string; versao: number; conteudo: string; ativo: boolean; }
interface Conjunto {
  id: string; codigo: string; nome: string; versao_id: string | null; versao: number | null;
  blocos: Array<{ nome: string; conteudo: string }> | null; publicado: boolean | null;
}
interface Sessao {
  id: string; nome: string; modo: 'simulado' | 'openai'; modelo: string | null; prompt_versao_id: string | null;
  conjunto_versao_id?: string | null; conjunto_codigo?: string | null; conjunto_versao?: number | null;
  criado_em: string; memoria: Record<string, unknown>; resumo: string | null; tokens_entrada: number;
  tokens_saida: number; custo_estimado: string; avaliacao: string | null; observacoes: string | null;
  lead_perfil?: string; prompt_nome?: string | null; prompt_versao?: number | null;
}
interface Mensagem {
  id: string; ordem: number; papel: 'cliente' | 'maria_clara' | 'sistema'; conteudo: string; partes: string[];
  midias?: Array<{ id?: string; tipo?: string; url: string; textoAlt?: string | null }>;
  ferramentas: Array<{ nome: string; argumentos: unknown; resultado: unknown; erro: string | null }>;
  bloqueios: string[]; correcoes: number; tokens_entrada: number; tokens_saida: number; custo_estimado: string;
  modelo: string | null; criado_em: string; diagnostico?: Diagnostico;
}
interface Diagnostico {
  fatos?: Record<string, unknown>;
  avaliacao?: {
    classificacao?: { perfil?: string; status?: string; motivo?: string };
    territorio?: { resultado?: string } | null;
    intencao?: { intencao?: string };
    funil?: string | null;
    proximaAcao?: string | null;
    camposFaltantes?: string[];
    podeApresentarOferta?: boolean;
  };
  prompt?: { blocos?: string[]; principal?: string; conjunto?: 'v2' | 'v3'; conjuntoVersao?: string | null };
  contextoV3?: { fluxo?: string; intencao?: string; objetivoPendente?: string; produtoSugerido?: string | null } | null;
  restricoes?: string[];
  permissoes?: {
    niveis?: { informacaoGeral?: boolean; recomendacao?: boolean; oferta?: boolean; execucao?: boolean };
    podeApresentarOferta?: boolean; podeEnviarLink?: boolean; produtosPermitidos?: Array<{ nome: string; marca?: string | null }>;
    v3?: { fluxo?: string; precoPublico?: boolean; oferta?: boolean; link?: boolean; execucao?: boolean; encaminhamento?: boolean; motivos?: Record<string, string> };
  };
  bloqueios?: string[]; correcoes?: number; encaminhamentoHumano?: boolean;
  respostasRejeitadas?: Array<{ passo: number; texto: string; problemas: string[] }>;
  exemplosTreinamento?: Array<{ id: string; categoria: string; marca: string }>;
  versoesComerciais?: Array<{ tipo: string; versao: string }>;
  uso?: { tokensEntrada?: number; tokensEntradaCache?: number; tokensSaida?: number; custoEstimado?: number };
}
interface Avaliacao {
  classificacao: { perfil: string; status: string; motivo: string; podeApresentarOferta: boolean };
  territorio: { resultado: string; motivo: string } | null;
  intencao: { rota: string; intencao: string; motivo: string };
  funil: string | null; estagioInicial: string | null; proximaAcao: string | null;
  podeApresentarOferta: boolean; canalEncaminhamento: unknown;
}
interface Detalhe {
  sessao: Sessao; mensagens: Mensagem[]; avaliacoes: Array<{ id: string; avaliacao: string; observacoes: string | null }>;
  avaliacao: Avaliacao; parametros: Parametros;
}
interface Parametros {
  modelo: string; limiteMensal: number; maxChamadas: number; maxMensagens: number;
  maxCaracteres: number; openaiConfigurada: boolean; modoPadrao?: string;
}
interface Uso { custo: number; sessoes: number; tokensEntrada: number; tokensSaida: number; }
interface UsoSeparado { usoSimulado?: Uso; usoReal?: Uso; }

interface PresetCliente {
  id: string;
  rotulo: string;
  descricao: string;
  mensagem: string;
}

const PRESETS_CLIENTES: PresetCliente[] = [
  {
    id: 'ton_duvida_garantia',
    rotulo: 'Dúvida pré-venda (garantia)',
    descricao: 'Testa que pergunta sobre garantia não cai em suporte',
    mensagem: 'Oi! Quero saber sobre a T3 Smart. Ela tem garantia e quanto está saindo hoje?',
  },
  {
    id: 'ton_faturamento',
    rotulo: 'Cliente Ton (R$ 8 mil/mês)',
    descricao: 'Autônomo / pequeno negócio procurando maquininha',
    mensagem: 'Olá, tenho um salão no Crato e vendo uns R$ 8 mil por mês no cartão. Qual maquininha você recomenda?',
  },
  {
    id: 'ton_pronta_entrega',
    rotulo: 'Ton pronta entrega',
    descricao: 'Cliente quer receber rápido na região',
    mensagem: 'Preciso de uma T3 Smart com pronta entrega aqui no Crato, vocês têm em estoque hoje?',
  },
  {
    id: 'stone_territorio',
    rotulo: 'Stone dentro do território',
    descricao: 'Faturamento acima de R$ 20 mil em cidade atendida',
    mensagem: 'Tenho um mercadinho em Barbalha, CNPJ ativo e faturo R$ 45 mil por mês no cartão. Quero cotar Stone.',
  },
  {
    id: 'stone_fora',
    rotulo: 'Stone fora do território',
    descricao: 'Deve encaminhar ao canal oficial sem oferecer Ton',
    mensagem: 'Sou de São Paulo capital, faturo R$ 60 mil no cartão por mês e quero contratar Stone.',
  },
  {
    id: 'suporte_existente',
    rotulo: 'Suporte (cliente existente)',
    descricao: 'Já possui maquininha e precisa de canal oficial',
    mensagem: 'Já tenho uma Ton T3 e ela parou de carregar. Qual o telefone de suporte?',
  },
  {
    id: 'objecao_concorrente',
    rotulo: 'Objeção de taxa / concorrente',
    descricao: 'Troca de concorrente com comparação comercial',
    mensagem: 'Hoje uso PagSeguro e acho as taxas caras. Como ficam as taxas da Ton no débito e no crédito?',
  },
];

function dataHora(valor: string): string {
  return new Date(valor).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function inferirMarca(diagnostico?: Diagnostico): 'ton' | 'stone' | 'geral' {
  const perfil = diagnostico?.avaliacao?.classificacao?.perfil?.toLowerCase() ?? '';
  const fluxo = (diagnostico?.contextoV3?.fluxo ?? diagnostico?.permissoes?.v3?.fluxo ?? '').toLowerCase();
  if (perfil.includes('stone') || fluxo.includes('stone')) return 'stone';
  if (perfil.includes('ton') || fluxo.includes('ton')) return 'ton';
  return 'geral';
}

export function Laboratorio() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const abaInicial = searchParams.get('aba') === 'homologacao' ? 'homologacao' : 'conversas';
  const [aba, setAba] = useState<'conversas' | 'homologacao'>(abaInicial);
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [uso, setUso] = useState<(Uso & UsoSeparado) | null>(null);
  const [parametros, setParametros] = useState<Parametros | null>(null);
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [versoes, setVersoes] = useState<Versao[]>([]);
  const [conjuntos, setConjuntos] = useState<Conjunto[]>([]);
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [nome, setNome] = useState('conversa de teste');
  const [modo, setModo] = useState<'simulado' | 'openai'>('simulado');
  const [versaoId, setVersaoId] = useState('');
  const [conjuntoVersaoId, setConjuntoVersaoId] = useState('');
  const [rascunho, setRascunho] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ultimoTurno, setUltimoTurno] = useState<{ ferramentas: Mensagem['ferramentas']; bloqueios: string[]; custo: number; correcoes: number } | null>(null);
  const [turnoSelecionado, setTurnoSelecionado] = useState<string | null>(null);
  const [rascunhoTreinamento, setRascunhoTreinamento] = useState<RascunhoTreinamento | null>(null);

  // Comparação e reexecução de cenário em outra versão
  const [modalComparar, setModalComparar] = useState(false);
  const [compararConjuntoId, setCompararConjuntoId] = useState('');
  const [compararPromptId, setCompararPromptId] = useState('');
  const [compararModo, setCompararModo] = useState<'simulado' | 'openai'>('simulado');
  const [executandoComparacao, setExecutandoComparacao] = useState(false);
  const [comparacaoResultado, setComparacaoResultado] = useState<{
    original: Detalhe;
    reexecutada: Detalhe;
  } | null>(null);

  const fim = useRef<HTMLDivElement>(null);
  const inputMensagemRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const paramAba = searchParams.get('aba');
    if (paramAba === 'homologacao' && aba !== 'homologacao') {
      setAba('homologacao');
    } else if (paramAba === 'conversas' && aba !== 'conversas') {
      setAba('conversas');
    }
  }, [searchParams, aba]);

  function trocarAba(nova: 'conversas' | 'homologacao') {
    setAba(nova);
    setSearchParams(nova === 'homologacao' ? { aba: 'homologacao' } : {}, { replace: true });
  }

  async function carregar() {
    setCarregando(true);
    try {
      const [lista, p, c] = await Promise.all([
        api<{ sessoes: Sessao[]; uso: Uso; parametros: Parametros } & UsoSeparado>('/api/v1/laboratorio/sessoes', { token }),
        api<{ prompts: Prompt[] }>('/api/v1/ia/prompts', { token }),
        api<{ conjuntos: Conjunto[] }>('/api/v1/ia/conjuntos', { token }),
      ]);
      setSessoes(lista.sessoes);
      setUso({ ...lista.uso, usoSimulado: lista.usoSimulado, usoReal: lista.usoReal });
      setParametros(lista.parametros);
      setPrompts(p.prompts);
      setConjuntos(c.conjuntos);
      if (lista.parametros.openaiConfigurada && modo === 'simulado' && lista.sessoes.length === 0) {
        setModo('openai');
      }
      const todas = await Promise.all(p.prompts.map((prompt) => api<{ versoes: Versao[] }>(`/api/v1/ia/prompts/${prompt.id}/versoes`, { token })));
      setVersoes(todas.flatMap((resposta) => resposta.versoes));
      if (!selecionada && lista.sessoes[0]) {
        setSelecionada(lista.sessoes[0].id);
        await carregarDetalhe(lista.sessoes[0].id);
      }
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar o laboratório');
    } finally {
      setCarregando(false);
    }
  }

  async function carregarDetalhe(id: string) {
    const resposta = await api<Detalhe>(`/api/v1/laboratorio/sessoes/${id}`, { token });
    setDetalhe(resposta);
    setTurnoSelecionado(resposta.mensagens.filter((item) => item.papel === 'maria_clara').at(-1)?.id ?? null);
    setObservacoes(resposta.sessao.observacoes ?? '');
  }

  useEffect(() => { void carregar(); }, [token]);
  useEffect(() => { fim.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [detalhe?.mensagens.length]);

  const versoesPorPrompt = useMemo(() => {
    const mapa = new Map(prompts.map((prompt) => [prompt.id, prompt.nome]));
    return versoes.map((versao) => ({ ...versao, nome: mapa.get(versao.prompt_id) ?? 'prompt' }));
  }, [versoes, prompts]);

  async function criarSessao(opcoes?: {
    nomeCustom?: string;
    modoCustom?: 'simulado' | 'openai';
    conjuntoCustom?: string | null;
    mensagemInicial?: string;
  }): Promise<string | null> {
    setErro(null);
    setAviso(null);
    try {
      const modoUsado = opcoes?.modoCustom ?? modo;
      const conjuntoUsado = opcoes?.conjuntoCustom !== undefined ? opcoes.conjuntoCustom : (conjuntoVersaoId || null);
      const corpo: Record<string, unknown> = {
        nome: opcoes?.nomeCustom ?? nome,
        modo: modoUsado,
        promptVersaoId: versaoId || null,
        conjuntoVersaoId: conjuntoUsado,
      };
      if (!opcoes && rascunho.trim()) corpo.promptRascunho = { identidade: rascunho };
      const resposta = await api<{ sessao: Sessao }>('/api/v1/laboratorio/sessoes', { metodo: 'POST', corpo, token });
      setSelecionada(resposta.sessao.id);
      setAviso('Sessão iniciada com o mesmo motor comercial da Maria Clara (isolada de WhatsApp, CRM e ações reais).');
      await carregar();
      await carregarDetalhe(resposta.sessao.id);
      if (opcoes?.mensagemInicial) {
        await enviarTextoParaSessao(resposta.sessao.id, opcoes.mensagemInicial);
      } else {
        window.setTimeout(() => inputMensagemRef.current?.focus(), 60);
      }
      return resposta.sessao.id;
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao criar sessão');
      return null;
    }
  }

  async function iniciarConversaRapida() {
    const modoRapido: 'simulado' | 'openai' = parametros?.openaiConfigurada ? 'openai' : 'simulado';
    const conjuntoV3 = conjuntos.find((c) => c.codigo === 'v3_comercial' && c.versao_id);
    const agora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    await criarSessao({
      nomeCustom: `Teste rápido ${agora}`,
      modoCustom: modoRapido,
      conjuntoCustom: conjuntoVersaoId || conjuntoV3?.versao_id || null,
    });
  }

  async function enviarTextoParaSessao(sessaoId: string, texto: string) {
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const resposta = await api<{ ferramentas: Mensagem['ferramentas']; bloqueios: string[]; uso: { custoEstimado: number }; correcoes: number }>(
        `/api/v1/laboratorio/sessoes/${sessaoId}/mensagens`,
        { metodo: 'POST', corpo: { mensagem: texto.trim() }, token },
      );
      setUltimoTurno({
        ferramentas: resposta.ferramentas, bloqueios: resposta.bloqueios,
        custo: resposta.uso.custoEstimado, correcoes: resposta.correcoes,
      });
      await carregarDetalhe(sessaoId);
      const lista = await api<{ sessoes: Sessao[]; uso: Uso; parametros: Parametros } & UsoSeparado>('/api/v1/laboratorio/sessoes', { token });
      setSessoes(lista.sessoes);
      setUso({ ...lista.uso, usoSimulado: lista.usoSimulado, usoReal: lista.usoReal });
      setParametros(lista.parametros);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao processar a mensagem');
      setMensagem(texto);
    } finally {
      setEnviando(false);
    }
  }

  async function enviar() {
    if (!mensagem.trim() || enviando) return;
    const texto = mensagem.trim();
    setMensagem('');
    if (!selecionada) {
      const modoRapido: 'simulado' | 'openai' = parametros?.openaiConfigurada ? 'openai' : 'simulado';
      await criarSessao({ nomeCustom: texto.slice(0, 40), modoCustom: modoRapido, mensagemInicial: texto });
      return;
    }
    await enviarTextoParaSessao(selecionada, texto);
  }

  async function usarPreset(preset: PresetCliente) {
    if (enviando) return;
    if (!selecionada || (detalhe && detalhe.mensagens.filter((m) => m.papel !== 'sistema').length > 0)) {
      const modoPreset: 'simulado' | 'openai' = parametros?.openaiConfigurada ? modo : 'simulado';
      await criarSessao({
        nomeCustom: preset.rotulo,
        modoCustom: modoPreset,
        mensagemInicial: preset.mensagem,
      });
    } else {
      await enviarTextoParaSessao(selecionada, preset.mensagem);
    }
  }

  async function reiniciar() {
    if (!selecionada) return;
    try {
      await api(`/api/v1/laboratorio/sessoes/${selecionada}/reiniciar`, { metodo: 'POST', token });
      setUltimoTurno(null);
      await carregarDetalhe(selecionada);
      setAviso('Sessão reiniciada; as avaliações anteriores permanecem no histórico de auditoria.');
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao reiniciar');
    }
  }

  async function avaliar(avaliacao: 'satisfatoria' | 'insatisfatoria') {
    if (!selecionada) return;
    try {
      await api(`/api/v1/laboratorio/sessoes/${selecionada}/avaliacao`, {
        metodo: 'POST', corpo: { avaliacao, observacoes: observacoes || null }, token,
      });
      setAviso('Avaliação registrada sem alterar prompts publicados.');
      await carregarDetalhe(selecionada);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao avaliar');
    }
  }

  function abrirEnsinar(msgMaria: Mensagem) {
    if (!detalhe) return;
    const visiveis = detalhe.mensagens.filter((m) => m.papel !== 'sistema');
    const idx = visiveis.findIndex((m) => m.id === msgMaria.id);
    let msgCliente = '';
    for (let i = idx - 1; i >= 0; i -= 1) {
      const anterior = visiveis[i];
      if (anterior?.papel === 'cliente') {
        msgCliente = anterior.conteudo;
        break;
      }
    }
    const diag = msgMaria.diagnostico;
    setRascunhoTreinamento({
      origem: 'laboratorio',
      sessaoTesteId: detalhe.sessao.id,
      mensagemCliente: msgCliente || 'Mensagem do cliente na conversa de teste',
      respostaOriginal: msgMaria.conteudo,
      marca: inferirMarca(diag),
      fluxo: diag?.contextoV3?.fluxo ?? diag?.permissoes?.v3?.fluxo ?? 'geral',
      categoria: diag?.avaliacao?.intencao?.intencao ?? 'geral',
      contexto: `Sessão "${detalhe.sessao.nome}" · turno ${msgMaria.ordem}`,
    });
  }

  function abrirModalComparacao() {
    if (!detalhe) return;
    setCompararModo(detalhe.sessao.modo);
    setCompararConjuntoId(detalhe.sessao.conjunto_versao_id ? '' : (conjuntos.find((c) => c.versao_id)?.versao_id ?? ''));
    setCompararPromptId('');
    setComparacaoResultado(null);
    setModalComparar(true);
  }

  async function executarComparacaoVersoes() {
    if (!detalhe || executandoComparacao) return;
    const turnosCliente = detalhe.mensagens.filter((m) => m.papel === 'cliente').map((m) => m.conteudo);
    if (turnosCliente.length === 0) {
      setErro('Envie ao menos uma mensagem de cliente antes de reexecutar em outra versão.');
      return;
    }
    setExecutandoComparacao(true);
    setErro(null);
    try {
      const conjuntoAlvo = conjuntos.find((c) => c.versao_id === compararConjuntoId);
      const rotuloVersao = conjuntoAlvo ? `${conjuntoAlvo.codigo} v${conjuntoAlvo.versao}` : 'V2 (blocos ativos)';
      const criada = await api<{ sessao: Sessao }>('/api/v1/laboratorio/sessoes', {
        metodo: 'POST',
        token,
        corpo: {
          nome: `${detalhe.sessao.nome} · comparação ${rotuloVersao}`,
          modo: compararModo,
          conjuntoVersaoId: compararConjuntoId || null,
          promptVersaoId: compararPromptId || null,
        },
      });
      for (const textoCliente of turnosCliente) {
        await api(`/api/v1/laboratorio/sessoes/${criada.sessao.id}/mensagens`, {
          metodo: 'POST',
          token,
          corpo: { mensagem: textoCliente },
        });
      }
      const detalheNovo = await api<Detalhe>(`/api/v1/laboratorio/sessoes/${criada.sessao.id}`, { token });
      setComparacaoResultado({ original: detalhe, reexecutada: detalheNovo });
      await carregar();
      setAviso('Cenário reexecutado na versão escolhida sem alterar prompts publicados.');
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao reexecutar cenário para comparação');
    } finally {
      setExecutandoComparacao(false);
    }
  }

  const ultimaMensagem = detalhe?.mensagens.filter((item) => item.papel === 'maria_clara').at(-1);
  const turnoAtual = detalhe?.mensagens.find((item) => item.id === turnoSelecionado) ?? ultimaMensagem;
  const diagnostico = turnoAtual?.diagnostico;
  const ferramentasTurno = turnoAtual?.ferramentas ?? ultimoTurno?.ferramentas ?? [];
  const bloqueiosTurno = turnoAtual?.bloqueios ?? ultimoTurno?.bloqueios ?? [];
  const temMensagensCliente = Boolean(detalhe?.mensagens.some((m) => m.papel === 'cliente'));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">laboratório</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">
            {aba === 'homologacao' ? 'Homologação comercial' : 'Conversas de teste'}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Mesmo motor comercial do atendimento real, com catálogo canônico, fotos, links completos e isolamento total de WhatsApp e CRM.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
              <button
                type="button"
                onClick={() => trocarAba('conversas')}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${aba === 'conversas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                Conversas de teste
              </button>
              <button
                type="button"
                onClick={() => trocarAba('homologacao')}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${aba === 'homologacao' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                Homologação automatizada
              </button>
            </div>
            {aba === 'conversas' && (
              <Botao onClick={() => void iniciarConversaRapida()} disabled={enviando}>
                <Play size={14} /> Iniciar conversa agora
              </Botao>
            )}
          </div>
        </div>
        {uso && (
          <div className="rounded-xl bg-white px-4 py-3 text-xs text-slate-600 ring-1 ring-slate-200">
            <p><strong className="text-slate-900">Estimativa do mês:</strong> R$ {uso.custo.toFixed(4)} / R$ {(parametros?.limiteMensal ?? 0).toFixed(2)}</p>
            <p className="mt-1">{uso.sessoes} sessões · {uso.tokensEntrada + uso.tokensSaida} tokens</p>
            <p className="mt-1 text-slate-500">
              Real: R$ {(uso.usoReal?.custo ?? 0).toFixed(4)} ({uso.usoReal?.tokensEntrada ?? 0} in + {uso.usoReal?.tokensSaida ?? 0} out) · Simulado: R$ {(uso.usoSimulado?.custo ?? 0).toFixed(4)}
            </p>
          </div>
        )}
      </header>

      {erro && <Alerta>{erro}</Alerta>}
      {aviso && <Alerta tipo="sucesso">{aviso}</Alerta>}

      {aba === 'homologacao' ? (
        <Homologacao />
      ) : (
        <>
          {/* Barra rápida de exemplos de clientes */}
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Sparkles size={14} className="text-brand-600" />
                <span>Exemplos prontos de clientes (clique para simular em 1 clique)</span>
              </div>
              <span className="text-[11px] text-slate-500">Cria nova sessão isolada se a conversa atual já estiver em andamento</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {PRESETS_CLIENTES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={enviando}
                  onClick={() => void usarPreset(preset)}
                  title={`${preset.descricao} — "${preset.mensagem}"`}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-900 disabled:opacity-50"
                >
                  {preset.rotulo}
                </button>
              ))}
            </div>
          </section>

          <div className="grid gap-5 xl:grid-cols-[260px_1fr_320px]">
            <aside className="space-y-4">
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">Configurar sessão</h2>
                <div className="mt-3 space-y-3">
                  <Campo rotulo="Nome"><input className={entrada} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
                  <Campo rotulo="Modo">
                    <select className={entrada} value={modo} onChange={(e) => setModo(e.target.value as 'simulado' | 'openai')}>
                      <option value="simulado">Simulado (sem chave OpenAI)</option>
                      <option value="openai">OpenAI real ({parametros?.modelo ?? 'gpt-4.1-mini'})</option>
                    </select>
                  </Campo>
                  <Campo rotulo="Conjunto comercial" dica="V3 permanece em rascunho até publicação explícita">
                    <select className={entrada} value={conjuntoVersaoId} onChange={(e) => setConjuntoVersaoId(e.target.value)}>
                      <option value="">V2 — blocos ativos</option>
                      {conjuntos.filter((conjunto) => conjunto.versao_id).map((conjunto) => (
                        <option key={conjunto.versao_id!} value={conjunto.versao_id!}>
                          {conjunto.codigo} v{conjunto.versao} {conjunto.publicado ? '(publicado)' : '(rascunho)'}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo rotulo="Substituir bloco de prompt" dica="opcional; inclui rascunhos">
                    <select className={entrada} value={versaoId} onChange={(e) => setVersaoId(e.target.value)}>
                      <option value="">Blocos do conjunto</option>
                      {versoesPorPrompt.map((versao) => (
                        <option key={versao.id} value={versao.id}>
                          {versao.nome} v{versao.versao}{versao.ativo ? ' (ativa)' : ' (rascunho)'}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo rotulo="Rascunho de identidade" dica="opcional; não altera a versão publicada">
                    <textarea className={`${entrada} min-h-16`} value={rascunho} onChange={(e) => setRascunho(e.target.value)} placeholder="Teste uma redação nova aqui" />
                  </Campo>
                  {modo === 'openai' && !parametros?.openaiConfigurada && (
                    <p className="text-xs text-amber-700">Chave OpenAI não configurada: o backend recusará este modo.</p>
                  )}
                  <Botao className="w-full" onClick={() => void criarSessao()} disabled={enviando}>
                    <FlaskConical size={15} /> Criar sessão personalizada
                  </Botao>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-3">
                <h2 className="px-1 text-sm font-semibold text-slate-900">Sessões anteriores ({sessoes.length})</h2>
                <div className="mt-2 max-h-[420px] space-y-1 overflow-y-auto">
                  {sessoes.map((sessao) => (
                    <button
                      key={sessao.id}
                      type="button"
                      onClick={() => { setSelecionada(sessao.id); void carregarDetalhe(sessao.id); }}
                      className={`w-full rounded-xl p-2 text-left text-xs transition ${selecionada === sessao.id ? 'bg-brand-50 text-brand-900' : 'hover:bg-slate-50'}`}
                    >
                      <p className="truncate font-medium">{sessao.nome}</p>
                      <p className="mt-0.5 text-slate-500">
                        {sessao.modo} · {sessao.conjunto_codigo ? `${sessao.conjunto_codigo} v${sessao.conjunto_versao}` : 'V2'} · {dataHora(sessao.criado_em)}
                      </p>
                    </button>
                  ))}
                  {!carregando && sessoes.length === 0 && <p className="p-2 text-xs text-slate-500">Nenhuma sessão ainda.</p>}
                </div>
              </section>
            </aside>

            <section className="flex min-h-[640px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#efeae2]">
              {!detalhe ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
                  <Vazio
                    titulo="Pronto para simular um atendimento"
                    descricao="Clique em 'Iniciar conversa agora' ou escolha um dos exemplos de clientes acima para testar a Maria Clara em um chat estilo WhatsApp."
                  />
                  <Botao onClick={() => void iniciarConversaRapida()} disabled={enviando}>
                    <Play size={15} /> Iniciar conversa agora
                  </Botao>
                </div>
              ) : (
                <>
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-white"><Bot size={17} /></div>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          Maria Clara <span className="text-xs font-normal text-slate-500">· {detalhe.sessao.nome}</span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {detalhe.sessao.modo} · {detalhe.sessao.modelo ?? 'modelo configurado'} · {detalhe.sessao.conjunto_codigo ? `${detalhe.sessao.conjunto_codigo} v${detalhe.sessao.conjunto_versao}` : 'V2'} · prompt {detalhe.sessao.prompt_versao ? `v${detalhe.sessao.prompt_versao}` : 'ativo'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {temMensagensCliente && (
                        <Botao variante="secundario" onClick={abrirModalComparacao} disabled={enviando}>
                          <ArrowLeftRight size={14} /> Comparar versões
                        </Botao>
                      )}
                      <Botao variante="secundario" onClick={() => void reiniciar()} disabled={enviando}>
                        <RotateCcw size={14} /> Reiniciar
                      </Botao>
                    </div>
                  </header>

                  <div className="flex-1 space-y-3 overflow-y-auto p-4">
                    {detalhe.mensagens.filter((item) => item.papel !== 'sistema').map((item) => (
                      <div key={item.id} className={`flex ${item.papel === 'cliente' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] space-y-1.5 ${turnoAtual?.id === item.id ? 'rounded-2xl ring-2 ring-brand-400 p-1' : ''}`}>
                          <div className="flex items-center gap-1 px-1 text-[10px] text-slate-500">
                            {item.papel === 'cliente' ? <User size={11} /> : <Bot size={11} />}
                            {item.papel === 'cliente' ? 'Cliente' : 'Maria Clara'} · {dataHora(item.criado_em)}
                          </div>
                          {(item.partes.length > 0 ? item.partes : [item.conteudo]).map((parte, indice) => (
                            <div
                              key={indice}
                              className={`break-words rounded-2xl px-3 py-2 text-sm shadow-sm [overflow-wrap:anywhere] ${item.papel === 'cliente' ? 'rounded-br-sm bg-[#d9fdd3] text-slate-800' : 'rounded-bl-sm bg-white text-slate-800'}`}
                            >
                              <p className="whitespace-pre-wrap">{parte}</p>
                            </div>
                          ))}
                          {item.papel === 'maria_clara' && (item.midias ?? []).length > 0 && (
                            <div className="grid grid-cols-2 gap-1.5">
                              {(item.midias ?? []).map((midia) => (
                                <img
                                  key={midia.id ?? midia.url}
                                  src={midia.url}
                                  alt={midia.textoAlt ?? 'imagem do produto'}
                                  className="max-h-40 w-full rounded-xl border border-slate-200 bg-white object-contain"
                                  loading="lazy"
                                />
                              ))}
                            </div>
                          )}
                          {item.papel === 'maria_clara' && (
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                              <span>{item.tokens_entrada + item.tokens_saida} tokens</span>
                              <span>R$ {Number(item.custo_estimado).toFixed(5)}</span>
                              {item.correcoes > 0 && <span className="text-amber-700">{item.correcoes} correção(ões)</span>}
                              {item.bloqueios.length > 0 && <span className="text-red-600">bloqueado: {item.bloqueios.join(', ')}</span>}
                              <button
                                type="button"
                                onClick={() => setTurnoSelecionado(item.id)}
                                className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 font-semibold text-brand-800 transition hover:bg-brand-100"
                                aria-pressed={turnoAtual?.id === item.id}
                              >
                                Inspecionar
                              </button>
                              <button
                                type="button"
                                onClick={() => abrirEnsinar(item)}
                                className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 font-semibold text-violet-800 transition hover:bg-violet-100"
                              >
                                <GraduationCap size={11} /> Ensinar Maria Clara
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                    {detalhe.mensagens.filter((item) => item.papel !== 'sistema').length === 0 && (
                      <div className="rounded-2xl bg-white/80 p-4 text-center text-xs text-slate-600">
                        Sessão pronta. Escreva abaixo como um cliente ou clique em qualquer exemplo acima para iniciar.
                      </div>
                    )}
                    <div ref={fim} />
                  </div>

                  <div className="border-t border-slate-200 bg-white p-3">
                    <div className="flex gap-2">
                      <input
                        ref={inputMensagemRef}
                        className={entrada}
                        value={mensagem}
                        onChange={(e) => setMensagem(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); } }}
                        placeholder="Escreva como um cliente de teste..."
                        disabled={enviando}
                      />
                      <Botao onClick={() => void enviar()} disabled={enviando || !mensagem.trim()}>
                        <Send size={15} /> {enviando ? '...' : 'Enviar'}
                      </Botao>
                    </div>
                    <p className="mt-1 text-[10px] text-slate-400">Sem WhatsApp real, sem CRM, sem follow-up e sem notificação externa.</p>
                  </div>
                </>
              )}
            </section>

            <aside className="space-y-4">
              {detalhe && (
                <>
                  <section className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">Diagnóstico do turno</h2>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {turnoAtual ? `Inspecionando turno ${turnoAtual.ordem}` : 'Nenhum turno'}
                          {diagnostico?.prompt?.principal ? ` · prompt ${diagnostico.prompt.principal}` : ''}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                          diagnostico?.permissoes?.podeApresentarOferta
                            ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                            : 'bg-sky-50 text-sky-700 ring-sky-200'
                        }`}
                      >
                        {diagnostico?.permissoes?.podeApresentarOferta ? 'oferta liberada' : 'em qualificação'}
                      </span>
                    </div>
                    {turnoAtual && turnoAtual.id !== ultimaMensagem?.id && (
                      <button type="button" onClick={() => setTurnoSelecionado(null)} className="mt-2 text-[11px] font-semibold text-brand-700 underline-offset-2 hover:underline">
                        Voltar ao último turno
                      </button>
                    )}
                    <pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-2 text-[11px]">
                      {JSON.stringify(diagnostico?.fatos ?? detalhe.sessao.memoria, null, 2)}
                    </pre>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Perfil</span><p className="font-semibold">{diagnostico?.avaliacao?.classificacao?.perfil ?? detalhe.avaliacao.classificacao.perfil}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Status</span><p className="font-semibold">{diagnostico?.avaliacao?.classificacao?.status ?? detalhe.avaliacao.classificacao.status}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Território</span><p className="font-semibold">{diagnostico?.avaliacao?.territorio?.resultado ?? detalhe.avaliacao.territorio?.resultado ?? 'desconhecido'}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Intenção</span><p className="font-semibold">{diagnostico?.avaliacao?.intencao?.intencao ?? detalhe.avaliacao.intencao.intencao}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Funil</span><p className="font-semibold">{diagnostico?.avaliacao?.funil ?? detalhe.avaliacao.funil ?? '—'}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Próxima ação</span><p className="font-semibold">{diagnostico?.avaliacao?.proximaAcao ?? detalhe.avaliacao.proximaAcao ?? '—'}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Oferta</span><p className="font-semibold">{(diagnostico?.permissoes?.podeApresentarOferta ?? detalhe.avaliacao.podeApresentarOferta) ? 'liberada' : 'bloqueada'}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Link</span><p className="font-semibold">{diagnostico?.permissoes?.podeEnviarLink ? 'liberado' : 'bloqueado'}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Fluxo</span><p className="font-semibold">{diagnostico?.contextoV3?.fluxo ?? diagnostico?.permissoes?.v3?.fluxo ?? 'V2'}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Preço público</span><p className="font-semibold">{diagnostico?.permissoes?.v3?.precoPublico ? 'liberado' : 'bloqueado'}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Intenção V3</span><p className="font-semibold">{diagnostico?.contextoV3?.intencao ?? '—'}</p></div>
                      <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Objetivo pendente</span><p className="font-semibold">{diagnostico?.contextoV3?.objetivoPendente ?? '—'}</p></div>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">Motivo: {diagnostico?.avaliacao?.classificacao?.motivo ?? detalhe.avaliacao.classificacao.motivo}</p>
                    <p className="mt-1 text-[11px] text-slate-500">Conjunto: {diagnostico?.prompt?.conjuntoVersao ?? diagnostico?.prompt?.conjunto ?? 'V2'} · Blocos: {diagnostico?.prompt?.blocos?.join(', ') || '—'}</p>
                    {diagnostico?.exemplosTreinamento && diagnostico.exemplosTreinamento.length > 0 && (
                      <p className="mt-1 text-[11px] text-violet-700">
                        Treinamento recuperado: {diagnostico.exemplosTreinamento.length} exemplo(s) aprovado(s)
                      </p>
                    )}
                    {diagnostico?.permissoes?.v3?.motivos && Object.keys(diagnostico.permissoes.v3.motivos).length > 0 && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        Bloqueios declarados: {Object.entries(diagnostico.permissoes.v3.motivos).map(([chave, motivo]) => `${chave}=${motivo}`).join(' · ')}
                      </p>
                    )}
                    {diagnostico?.restricoes && diagnostico.restricoes.length > 0 && (
                      <details className="mt-2 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                        <summary className="cursor-pointer font-medium text-slate-700">Instruções determinísticas do turno ({diagnostico.restricoes.length})</summary>
                        <ul className="mt-1 list-disc space-y-1 pl-4">
                          {diagnostico.restricoes.map((restricao, indice) => <li key={`${indice}-${restricao.slice(0, 24)}`}>{restricao}</li>)}
                        </ul>
                      </details>
                    )}
                    <p className="mt-1 text-[11px] text-slate-500">Pendências: {diagnostico?.avaliacao?.camposFaltantes?.join(', ') || '—'}</p>
                    {diagnostico?.uso && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Tokens: {diagnostico.uso.tokensEntrada ?? 0} entrada ({diagnostico.uso.tokensEntradaCache ?? 0} cache) + {diagnostico.uso.tokensSaida ?? 0} saída · R$ {Number(diagnostico.uso.custoEstimado ?? 0).toFixed(5)}
                      </p>
                    )}
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-4">
                    <h2 className="text-sm font-semibold text-slate-900">Ferramentas e bloqueios</h2>
                    <div className="mt-2 space-y-2">
                      {ferramentasTurno.map((ferramenta, indice) => (
                        <details key={`${ferramenta.nome}-${indice}`} className="rounded-xl bg-slate-50 p-2 text-xs">
                          <summary className="flex cursor-pointer items-center justify-between gap-2 font-medium">
                            <span>{ferramenta.nome}</span>
                            {ferramenta.erro ? <span className="text-red-600">erro</span> : <CheckCircle2 size={13} className="text-brand-600" />}
                          </summary>
                          <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Argumentos enviados</p>
                          <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap rounded bg-white p-1.5 text-[10px]">{JSON.stringify(ferramenta.argumentos ?? null, null, 2)}</pre>
                          <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Retorno da ferramenta</p>
                          <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-white p-1.5 text-[10px]">{JSON.stringify(ferramenta.resultado ?? null, null, 2)}</pre>
                          {ferramenta.erro && <p className="mt-2 rounded bg-red-50 p-1.5 text-[10px] text-red-700">Erro: {ferramenta.erro}</p>}
                        </details>
                      ))}
                      {ferramentasTurno.length === 0 && <p className="text-xs text-slate-500">Nenhuma ferramenta registrada.</p>}
                      {bloqueiosTurno.map((bloqueio) => <p key={bloqueio} className="rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700">{bloqueio}</p>)}
                      {diagnostico?.permissoes?.niveis && (
                        <div className="flex flex-wrap gap-1 text-[10px] text-slate-600">
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5">Informação geral: {diagnostico.permissoes.niveis.informacaoGeral ? 'sim' : 'não'}</span>
                          <span className="rounded bg-sky-50 px-1.5 py-0.5">Recomendação: {diagnostico.permissoes.niveis.recomendacao ? 'sim' : 'não'}</span>
                          <span className="rounded bg-amber-50 px-1.5 py-0.5">Oferta: {diagnostico.permissoes.niveis.oferta ? 'sim' : 'não'}</span>
                          <span className="rounded bg-violet-50 px-1.5 py-0.5">Execução: {diagnostico.permissoes.niveis.execucao ? 'sim' : 'não'}</span>
                        </div>
                      )}
                      {diagnostico?.respostasRejeitadas && diagnostico.respostasRejeitadas.length > 0 && (
                        <details className="rounded-xl bg-amber-50 p-2 text-xs">
                          <summary className="cursor-pointer font-medium text-amber-800">Respostas rejeitadas ({diagnostico.respostasRejeitadas.length})</summary>
                          {diagnostico.respostasRejeitadas.map((rejeitada) => (
                            <div key={`${rejeitada.passo}-${rejeitada.texto.slice(0, 12)}`} className="mt-2 rounded bg-white/70 p-2">
                              <p className="text-[10px] text-amber-700">Tentativa {rejeitada.passo}: {rejeitada.problemas.join(', ')}</p>
                              <p className="mt-1 whitespace-pre-wrap text-[11px] text-slate-600">{rejeitada.texto}</p>
                            </div>
                          ))}
                        </details>
                      )}
                      {turnoAtual && <p className="text-[11px] text-slate-500">Custo do turno: R$ {Number(turnoAtual.custo_estimado).toFixed(5)}</p>}
                    </div>
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-4">
                    <h2 className="text-sm font-semibold text-slate-900">Avaliar conversa</h2>
                    <p className="mt-1 text-xs text-slate-500">Preserva a avaliação sem alterar prompts publicados.</p>
                    <textarea className={`${entrada} mt-2 min-h-20`} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Observações opcionais" />
                    <div className="mt-2 flex gap-2">
                      <Botao className="flex-1" onClick={() => void avaliar('satisfatoria')}><ThumbsUp size={14} /> Satisfatória</Botao>
                      <Botao variante="perigo" className="flex-1" onClick={() => void avaliar('insatisfatoria')}><ThumbsDown size={14} /> Insatisfatória</Botao>
                    </div>
                    {detalhe.sessao.avaliacao && (
                      <p className="mt-2 text-xs text-slate-600">
                        Última avaliação: <BadgeEstado estado={detalhe.sessao.avaliacao === 'satisfatoria' ? 'ativo' : 'inativo'} /> {detalhe.sessao.avaliacao}
                      </p>
                    )}
                    {detalhe.avaliacoes.length > 0 && (
                      <details className="mt-2 text-xs text-slate-500">
                        <summary className="cursor-pointer">Histórico ({detalhe.avaliacoes.length})</summary>
                        {detalhe.avaliacoes.map((item) => <p key={item.id} className="mt-1">{item.avaliacao}: {item.observacoes ?? 'sem observação'}</p>)}
                      </details>
                    )}
                  </section>
                </>
              )}
            </aside>
          </div>
        </>
      )}

      <ModalTreinamento
        aberto={Boolean(rascunhoTreinamento)}
        inicial={rascunhoTreinamento}
        onFechar={() => setRascunhoTreinamento(null)}
        onSalvo={(msg) => setAviso(msg)}
      />

      <Modal
        aberto={modalComparar}
        titulo="Reexecutar cenário e comparar versões"
        descricao="Reenvia exatamente as mesmas mensagens de cliente desta sessão em outra versão comercial ou de prompt, preservando a sessão original."
        onFechar={() => setModalComparar(false)}
        largura="max-w-4xl"
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo rotulo="Modo da nova sessão">
              <select className={entrada} value={compararModo} onChange={(e) => setCompararModo(e.target.value as 'simulado' | 'openai')}>
                <option value="simulado">Simulado</option>
                <option value="openai">OpenAI real</option>
              </select>
            </Campo>
            <Campo rotulo="Conjunto comercial alvo">
              <select className={entrada} value={compararConjuntoId} onChange={(e) => setCompararConjuntoId(e.target.value)}>
                <option value="">V2 — blocos ativos</option>
                {conjuntos.filter((c) => c.versao_id).map((c) => (
                  <option key={c.versao_id!} value={c.versao_id!}>
                    {c.codigo} v{c.versao} {c.publicado ? '(publicado)' : '(rascunho)'}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Substituir bloco de prompt (opcional)">
              <select className={entrada} value={compararPromptId} onChange={(e) => setCompararPromptId(e.target.value)}>
                <option value="">Usar conjunto selecionado</option>
                {versoesPorPrompt.map((v) => (
                  <option key={v.id} value={v.id}>{v.nome} v{v.versao}{v.ativo ? ' (ativa)' : ' (rascunho)'}</option>
                ))}
              </select>
            </Campo>
          </div>
          <div className="flex justify-end gap-2">
            <Botao variante="secundario" onClick={() => setModalComparar(false)}>Fechar</Botao>
            <Botao onClick={() => void executarComparacaoVersoes()} disabled={executandoComparacao}>
              <ArrowLeftRight size={14} /> {executandoComparacao ? 'Reexecutando turnos...' : 'Reexecutar agora'}
            </Botao>
          </div>

          {comparacaoResultado && (
            <div className="grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-2">
              {[
                { titulo: 'Sessão original', item: comparacaoResultado.original },
                { titulo: 'Sessão reexecutada', item: comparacaoResultado.reexecutada },
              ].map(({ titulo, item }) => (
                <div key={titulo} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-900">{titulo}</p>
                  <p className="text-[11px] text-slate-500">
                    {item.sessao.modo} · {item.sessao.conjunto_codigo ? `${item.sessao.conjunto_codigo} v${item.sessao.conjunto_versao}` : 'V2'} · {item.sessao.tokens_entrada + item.sessao.tokens_saida} tokens · R$ {Number(item.sessao.custo_estimado).toFixed(5)}
                  </p>
                  <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
                    {item.mensagens.filter((m) => m.papel !== 'sistema').map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl px-2.5 py-1.5 text-xs ${m.papel === 'cliente' ? 'bg-[#d9fdd3] text-slate-800' : 'bg-white text-slate-800 ring-1 ring-slate-200'}`}
                      >
                        <p className="text-[10px] font-semibold uppercase text-slate-500">{m.papel === 'cliente' ? 'Cliente' : 'Maria Clara'}</p>
                        <p className="mt-0.5 whitespace-pre-wrap">{m.conteudo}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
