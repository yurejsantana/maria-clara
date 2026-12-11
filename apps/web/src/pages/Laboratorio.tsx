import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, CheckCircle2, FlaskConical, RotateCcw, Send, ThumbsDown, ThumbsUp, User } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Alerta, BadgeEstado, Botao, Campo, entrada, Vazio } from '../components/ui';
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
  avaliacao?: { classificacao?: { perfil?: string; status?: string; motivo?: string }; territorio?: { resultado?: string } | null; intencao?: { intencao?: string }; funil?: string | null; proximaAcao?: string | null; camposFaltantes?: string[]; podeApresentarOferta?: boolean };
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

function dataHora(valor: string): string {
  return new Date(valor).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function Laboratorio() {
  const { token } = useAuth();
  const [aba, setAba] = useState<'conversas' | 'homologacao'>('conversas');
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
  const fim = useRef<HTMLDivElement>(null);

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

  async function criarSessao() {
    setErro(null);
    try {
      const corpo: Record<string, unknown> = {
        nome, modo, promptVersaoId: versaoId || null, conjuntoVersaoId: conjuntoVersaoId || null,
      };
      if (rascunho.trim()) corpo.promptRascunho = { identidade: rascunho };
      const resposta = await api<{ sessao: Sessao }>('/api/v1/laboratorio/sessoes', { metodo: 'POST', corpo, token });
      setSelecionada(resposta.sessao.id);
      setAviso('sessão criada. nenhum número da Meta ou efeito comercial é usado.');
      await carregar();
      await carregarDetalhe(resposta.sessao.id);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao criar sessão');
    }
  }

  async function enviar() {
    if (!selecionada || !mensagem.trim() || enviando) return;
    setEnviando(true);
    setErro(null);
    const texto = mensagem.trim();
    setMensagem('');
    try {
      const resposta = await api<{ ferramentas: Mensagem['ferramentas']; bloqueios: string[]; uso: { custoEstimado: number }; correcoes: number }>(
        `/api/v1/laboratorio/sessoes/${selecionada}/mensagens`,
        { metodo: 'POST', corpo: { mensagem: texto }, token },
      );
      setUltimoTurno({
        ferramentas: resposta.ferramentas, bloqueios: resposta.bloqueios,
        custo: resposta.uso.custoEstimado, correcoes: resposta.correcoes,
      });
      await carregarDetalhe(selecionada);
      const lista = await api<{ sessoes: Sessao[]; uso: Uso; parametros: Parametros } & UsoSeparado>('/api/v1/laboratorio/sessoes', { token });
      setSessoes(lista.sessoes); setUso({ ...lista.uso, usoSimulado: lista.usoSimulado, usoReal: lista.usoReal }); setParametros(lista.parametros);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao processar a mensagem');
      setMensagem(texto);
    } finally {
      setEnviando(false);
    }
  }

  async function reiniciar() {
    if (!selecionada) return;
    try {
      await api(`/api/v1/laboratorio/sessoes/${selecionada}/reiniciar`, { metodo: 'POST', token });
      setUltimoTurno(null);
      await carregarDetalhe(selecionada);
      setAviso('sessão reiniciada; as avaliações anteriores permanecem no histórico de auditoria.');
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
      setAviso('avaliação registrada sem alterar prompts publicados.');
      await carregarDetalhe(selecionada);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao avaliar');
    }
  }

  const ultimaMensagem = detalhe?.mensagens.filter((item) => item.papel === 'maria_clara').at(-1);
  const turnoAtual = detalhe?.mensagens.find((item) => item.id === turnoSelecionado) ?? ultimaMensagem;
  const diagnostico = turnoAtual?.diagnostico;
  const ferramentasTurno = turnoAtual?.ferramentas ?? ultimoTurno?.ferramentas ?? [];
  const bloqueiosTurno = turnoAtual?.bloqueios ?? ultimoTurno?.bloqueios ?? [];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">laboratório</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">conversas de teste</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            chat isolado, sem meta e sem efeitos comerciais. o custo exibido é uma estimativa, não o faturamento da openai.
          </p>
          <div className="mt-3 inline-flex rounded-xl bg-slate-100 p-1 text-xs">
            <button type="button" onClick={() => setAba('conversas')} className={`rounded-lg px-3 py-1.5 font-medium transition ${aba === 'conversas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>conversas de teste</button>
            <button type="button" onClick={() => setAba('homologacao')} className={`rounded-lg px-3 py-1.5 font-medium transition ${aba === 'homologacao' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>homologação automatizada</button>
          </div>
        </div>
        {uso && <div className="rounded-xl bg-white px-4 py-3 text-xs text-slate-600 ring-1 ring-slate-200">
          <p><strong className="text-slate-900">estimativa do mês:</strong> r$ {uso.custo.toFixed(4)} / r$ {(parametros?.limiteMensal ?? 0).toFixed(2)}</p>
          <p className="mt-1">{uso.sessoes} sessões · {uso.tokensEntrada + uso.tokensSaida} tokens</p>
          <p className="mt-1 text-slate-500">real: r$ {(uso.usoReal?.custo ?? 0).toFixed(4)} ({uso.usoReal?.tokensEntrada ?? 0} entrada + {uso.usoReal?.tokensSaida ?? 0} saída) · simulado: r$ {(uso.usoSimulado?.custo ?? 0).toFixed(4)}</p>
        </div>}
      </header>

      {erro && <Alerta>{erro}</Alerta>}
      {aviso && <Alerta tipo="sucesso">{aviso}</Alerta>}

      {aba === 'homologacao' ? <Homologacao /> : <div className="grid gap-5 xl:grid-cols-[260px_1fr_320px]">
        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">nova sessão</h2>
            <div className="mt-3 space-y-3">
              <Campo rotulo="nome"><input className={entrada} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
              <Campo rotulo="modo"><select className={entrada} value={modo} onChange={(e) => setModo(e.target.value as 'simulado' | 'openai')}>
                <option value="simulado">simulado (sem chave)</option>
                <option value="openai">openai real</option>
              </select></Campo>
              <Campo rotulo="versão de prompt" dica="inclui rascunhos inativos">
                <select className={entrada} value={versaoId} onChange={(e) => setVersaoId(e.target.value)}>
                  <option value="">blocos ativos</option>
                  {versoesPorPrompt.map((versao) => <option key={versao.id} value={versao.id}>{versao.nome} v{versao.versao}{versao.ativo ? ' (ativa)' : ' (rascunho)'}</option>)}
                </select>
              </Campo>
              <Campo rotulo="conjunto comercial" dica="V3 permanece em rascunho até publicação explícita">
                <select className={entrada} value={conjuntoVersaoId} onChange={(e) => setConjuntoVersaoId(e.target.value)}>
                  <option value="">V2 — blocos ativos</option>
                  {conjuntos.filter((conjunto) => conjunto.versao_id).map((conjunto) => (
                    <option key={conjunto.versao_id!} value={conjunto.versao_id!}>
                      {conjunto.codigo} v{conjunto.versao} {conjunto.publicado ? '(publicado)' : '(rascunho)'}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo rotulo="rascunho de identidade" dica="opcional; não altera a versão publicada">
                <textarea className={`${entrada} min-h-20`} value={rascunho} onChange={(e) => setRascunho(e.target.value)} placeholder="teste uma redação nova aqui" />
              </Campo>
              {modo === 'openai' && !parametros?.openaiConfigurada && <p className="text-xs text-amber-700">chave não configurada: o backend recusará este modo.</p>}
              <Botao className="w-full" onClick={() => void criarSessao()}><FlaskConical size={15} /> criar sessão</Botao>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-3">
            <h2 className="px-1 text-sm font-semibold text-slate-900">sessões anteriores</h2>
            <div className="mt-2 max-h-[420px] space-y-1 overflow-y-auto">
              {sessoes.map((sessao) => (
                <button key={sessao.id} type="button" onClick={() => { setSelecionada(sessao.id); void carregarDetalhe(sessao.id); }}
                  className={`w-full rounded-xl p-2 text-left text-xs transition ${selecionada === sessao.id ? 'bg-brand-50 text-brand-900' : 'hover:bg-slate-50'}`}>
                  <p className="truncate font-medium">{sessao.nome}</p>
                  <p className="mt-0.5 text-slate-500">{sessao.modo} · {dataHora(sessao.criado_em)} · r$ {Number(sessao.custo_estimado).toFixed(4)}</p>
                </button>
              ))}
              {sessoes.length === 0 && <p className="p-2 text-xs text-slate-500">nenhuma sessão ainda.</p>}
            </div>
          </section>
        </aside>

        <section className="flex min-h-[640px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#efeae2]">
          {!detalhe ? <div className="p-6"><Vazio titulo="selecione ou crie uma sessão" descricao="a conversa acontece aqui, com respostas separadas e sem enviar nada para fora." /></div> : (
            <>
              <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-white"><Bot size={17} /></div>
                  <div><p className="text-sm font-semibold text-slate-900">maria clara <span className="text-xs font-normal text-slate-500">· laboratório</span></p><p className="text-[11px] text-slate-500">{detalhe.sessao.modo} · {detalhe.sessao.modelo ?? 'modelo configurado'} · {detalhe.sessao.conjunto_codigo ? `${detalhe.sessao.conjunto_codigo} v${detalhe.sessao.conjunto_versao}` : 'V2'} · prompt {detalhe.sessao.prompt_versao ? `v${detalhe.sessao.prompt_versao}` : 'ativo'}</p></div>
                </div>
                <Botao variante="secundario" onClick={() => void reiniciar()}><RotateCcw size={14} /> reiniciar</Botao>
              </header>

              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {detalhe.mensagens.filter((item) => item.papel !== 'sistema').map((item) => (
                  <div key={item.id} className={`flex ${item.papel === 'cliente' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] space-y-1.5 ${turnoAtual?.id === item.id ? 'rounded-2xl ring-2 ring-brand-400' : ''}`}>
                      <div className="flex items-center gap-1 px-1 text-[10px] text-slate-500">{item.papel === 'cliente' ? <User size={11} /> : <Bot size={11} />}{item.papel === 'cliente' ? 'cliente' : 'maria clara'} · {dataHora(item.criado_em)}</div>
                      {(item.partes.length > 0 ? item.partes : [item.conteudo]).map((parte, indice) => (
                        <div key={indice} className={`break-words rounded-2xl px-3 py-2 text-sm shadow-sm [overflow-wrap:anywhere] ${item.papel === 'cliente' ? 'rounded-br-sm bg-[#d9fdd3] text-slate-800' : 'rounded-bl-sm bg-white text-slate-800'}`}>
                          <p className="whitespace-pre-wrap">{parte}</p>
                        </div>
                      ))}
                      {item.papel === 'maria_clara' && (item.midias ?? []).length > 0 && (
                        <div className="grid grid-cols-2 gap-1.5">
                          {(item.midias ?? []).map((midia) => (
                            <img key={midia.id ?? midia.url} src={midia.url} alt={midia.textoAlt ?? 'imagem do produto'} className="max-h-40 w-full rounded-xl border border-slate-200 object-contain bg-white" loading="lazy" />
                          ))}
                        </div>
                      )}
                      {item.papel === 'maria_clara' && (
                        <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-500">
                          <span>{item.tokens_entrada + item.tokens_saida} tokens</span>
                          <span>r$ {Number(item.custo_estimado).toFixed(5)}</span>
                          {item.correcoes > 0 && <span className="text-amber-700">{item.correcoes} correção(ões)</span>}
                          {item.bloqueios.length > 0 && <span className="text-red-600">bloqueado: {item.bloqueios.join(', ')}</span>}
                          <button type="button" onClick={() => setTurnoSelecionado(item.id)} className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 font-semibold text-brand-800 transition hover:bg-brand-100" aria-pressed={turnoAtual?.id === item.id}>
                            inspecionar
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={fim} />
              </div>

              <div className="border-t border-slate-200 bg-white p-3">
                <div className="flex gap-2">
                  <input className={entrada} value={mensagem} onChange={(e) => setMensagem(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); } }} placeholder="escreva como um cliente de teste" disabled={enviando} />
                  <Botao onClick={() => void enviar()} disabled={enviando || !mensagem.trim()}><Send size={15} /> {enviando ? '...' : 'enviar'}</Botao>
                </div>
                <p className="mt-1 text-[10px] text-slate-400">sem número da meta, sem crm, sem follow-up e sem notificação externa.</p>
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
                    <h2 className="text-sm font-semibold text-slate-900">diagnóstico do turno</h2>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {turnoAtual ? `inspecionando turno ${turnoAtual.ordem}` : 'nenhum turno'}
                      {diagnostico?.prompt?.principal ? ` · prompt ${diagnostico.prompt.principal}` : ''}
                    </p>
                  </div>
                  <BadgeEstado estado={diagnostico?.permissoes?.podeApresentarOferta ? 'ativo' : 'inativo'} />
                </div>
                {turnoAtual && turnoAtual.id !== ultimaMensagem?.id && (
                  <button type="button" onClick={() => setTurnoSelecionado(null)} className="mt-2 text-[11px] font-semibold text-brand-700 underline-offset-2 hover:underline">
                    voltar ao último turno
                  </button>
                )}
                <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-slate-50 p-2 text-[11px] whitespace-pre-wrap">{JSON.stringify(diagnostico?.fatos ?? detalhe.sessao.memoria, null, 2)}</pre>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">perfil</span><p className="font-semibold">{diagnostico?.avaliacao?.classificacao?.perfil ?? detalhe.avaliacao.classificacao.perfil}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">status</span><p className="font-semibold">{diagnostico?.avaliacao?.classificacao?.status ?? detalhe.avaliacao.classificacao.status}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">território</span><p className="font-semibold">{diagnostico?.avaliacao?.territorio?.resultado ?? detalhe.avaliacao.territorio?.resultado ?? 'desconhecido'}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">intenção</span><p className="font-semibold">{diagnostico?.avaliacao?.intencao?.intencao ?? detalhe.avaliacao.intencao.intencao}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">funil</span><p className="font-semibold">{diagnostico?.avaliacao?.funil ?? detalhe.avaliacao.funil ?? '—'}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">próxima ação</span><p className="font-semibold">{diagnostico?.avaliacao?.proximaAcao ?? detalhe.avaliacao.proximaAcao ?? '—'}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">oferta</span><p className="font-semibold">{(diagnostico?.permissoes?.podeApresentarOferta ?? detalhe.avaliacao.podeApresentarOferta) ? 'liberada' : 'bloqueada'}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">link</span><p className="font-semibold">{diagnostico?.permissoes?.podeEnviarLink ? 'liberado' : 'bloqueado'}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">fluxo</span><p className="font-semibold">{diagnostico?.contextoV3?.fluxo ?? diagnostico?.permissoes?.v3?.fluxo ?? 'V2'}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">preço público</span><p className="font-semibold">{diagnostico?.permissoes?.v3?.precoPublico ? 'liberado' : 'bloqueado'}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">intenção V3</span><p className="font-semibold">{diagnostico?.contextoV3?.intencao ?? '—'}</p></div>
                  <div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">objetivo pendente</span><p className="font-semibold">{diagnostico?.contextoV3?.objetivoPendente ?? '—'}</p></div>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">motivo: {diagnostico?.avaliacao?.classificacao?.motivo ?? detalhe.avaliacao.classificacao.motivo}</p>
                <p className="mt-1 text-[11px] text-slate-500">conjunto: {diagnostico?.prompt?.conjuntoVersao ?? diagnostico?.prompt?.conjunto ?? 'V2'} · blocos: {diagnostico?.prompt?.blocos?.join(', ') || '—'}</p>
                {diagnostico?.permissoes?.v3?.motivos && Object.keys(diagnostico.permissoes.v3.motivos).length > 0 && (
                  <p className="mt-1 text-[11px] text-amber-700">bloqueios declarados: {Object.entries(diagnostico.permissoes.v3.motivos).map(([chave, motivo]) => `${chave}=${motivo}`).join(' · ')}</p>
                )}
                {diagnostico?.restricoes && diagnostico.restricoes.length > 0 && (
                  <details className="mt-2 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                    <summary className="cursor-pointer font-medium text-slate-700">instruções determinísticas do turno ({diagnostico.restricoes.length})</summary>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {diagnostico.restricoes.map((restricao, indice) => <li key={`${indice}-${restricao.slice(0, 24)}`}>{restricao}</li>)}
                    </ul>
                  </details>
                )}
                <p className="mt-1 text-[11px] text-slate-500">pendências: {diagnostico?.avaliacao?.camposFaltantes?.join(', ') || '—'}</p>
                {diagnostico?.uso && <p className="mt-1 text-[11px] text-slate-500">tokens: {diagnostico.uso.tokensEntrada ?? 0} entrada ({diagnostico.uso.tokensEntradaCache ?? 0} cache) + {diagnostico.uso.tokensSaida ?? 0} saída · r$ {Number(diagnostico.uso.custoEstimado ?? 0).toFixed(5)}</p>}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">ferramentas e bloqueios</h2>
                <div className="mt-2 space-y-2">
                  {ferramentasTurno.map((ferramenta, indice) => (
                    <details key={`${ferramenta.nome}-${indice}`} className="rounded-xl bg-slate-50 p-2 text-xs">
                      <summary className="flex cursor-pointer items-center justify-between gap-2 font-medium"><span>{ferramenta.nome}</span>{ferramenta.erro ? <span className="text-red-600">erro</span> : <CheckCircle2 size={13} className="text-brand-600" />}</summary>
                      <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">argumentos enviados</p>
                      <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap rounded bg-white p-1.5 text-[10px]">{JSON.stringify(ferramenta.argumentos ?? null, null, 2)}</pre>
                      <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">retorno da ferramenta</p>
                      <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-white p-1.5 text-[10px]">{JSON.stringify(ferramenta.resultado ?? null, null, 2)}</pre>
                      {ferramenta.erro && <p className="mt-2 rounded bg-red-50 p-1.5 text-[10px] text-red-700">erro: {ferramenta.erro}</p>}
                    </details>
                  ))}
                  {ferramentasTurno.length === 0 && <p className="text-xs text-slate-500">nenhuma ferramenta registrada.</p>}
                  {bloqueiosTurno.map((bloqueio) => <p key={bloqueio} className="rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700">{bloqueio}</p>)}
                  {diagnostico?.permissoes?.niveis && (
                    <div className="flex flex-wrap gap-1 text-[10px] text-slate-600">
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5">informação geral: {diagnostico.permissoes.niveis.informacaoGeral ? 'sim' : 'não'}</span>
                      <span className="rounded bg-sky-50 px-1.5 py-0.5">recomendação: {diagnostico.permissoes.niveis.recomendacao ? 'sim' : 'não'}</span>
                      <span className="rounded bg-amber-50 px-1.5 py-0.5">oferta: {diagnostico.permissoes.niveis.oferta ? 'sim' : 'não'}</span>
                      <span className="rounded bg-violet-50 px-1.5 py-0.5">execução: {diagnostico.permissoes.niveis.execucao ? 'sim' : 'não'}</span>
                    </div>
                  )}
                  {diagnostico?.respostasRejeitadas && diagnostico.respostasRejeitadas.length > 0 && (
                    <details className="rounded-xl bg-amber-50 p-2 text-xs">
                      <summary className="cursor-pointer font-medium text-amber-800">respostas rejeitadas ({diagnostico.respostasRejeitadas.length})</summary>
                      {diagnostico.respostasRejeitadas.map((rejeitada) => (
                        <div key={`${rejeitada.passo}-${rejeitada.texto.slice(0, 12)}`} className="mt-2 rounded bg-white/70 p-2">
                          <p className="text-[10px] text-amber-700">tentativa {rejeitada.passo}: {rejeitada.problemas.join(', ')}</p>
                          <p className="mt-1 whitespace-pre-wrap text-[11px] text-slate-600">{rejeitada.texto}</p>
                        </div>
                      ))}
                    </details>
                  )}
                  {turnoAtual && <p className="text-[11px] text-slate-500">custo do turno: r$ {Number(turnoAtual.custo_estimado).toFixed(5)}</p>}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">avaliar resposta</h2>
                <p className="mt-1 text-xs text-slate-500">preserva a avaliação sem mudar prompts publicados.</p>
                <textarea className={`${entrada} mt-2 min-h-20`} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="observações opcionais" />
                <div className="mt-2 flex gap-2">
                  <Botao className="flex-1" onClick={() => void avaliar('satisfatoria')}><ThumbsUp size={14} /> satisfatória</Botao>
                  <Botao variante="perigo" className="flex-1" onClick={() => void avaliar('insatisfatoria')}><ThumbsDown size={14} /> insatisfatória</Botao>
                </div>
                {detalhe.sessao.avaliacao && <p className="mt-2 text-xs text-slate-600">última avaliação: <BadgeEstado estado={detalhe.sessao.avaliacao === 'satisfatoria' ? 'ativo' : 'inativo'} /> {detalhe.sessao.avaliacao}</p>}
                {detalhe.avaliacoes.length > 0 && <details className="mt-2 text-xs text-slate-500"><summary className="cursor-pointer">histórico ({detalhe.avaliacoes.length})</summary>{detalhe.avaliacoes.map((item) => <p key={item.id} className="mt-1">{item.avaliacao}: {item.observacoes ?? 'sem observação'}</p>)}</details>}
              </section>
            </>
          )}
        </aside>
      </div>}
    </div>
  );
}
