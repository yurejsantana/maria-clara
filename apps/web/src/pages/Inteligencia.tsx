import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  GitCompareArrows,
  GraduationCap,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Alerta, BadgeEstado, Botao, Campo, entrada, Modal, Vazio } from '../components/ui';
import { api, ApiError } from '../lib/api';

interface Prompt {
  id: string;
  nome: string;
  escopo: string;
  descricao: string | null;
  ativo: boolean;
  versao_id: string | null;
  versao: number | null;
  conteudo: string | null;
  versao_criada_em: string | null;
}

interface Versao {
  id: string;
  prompt_id: string;
  versao: number;
  conteudo: string;
  ativo: boolean;
  criado_em: string;
  autor_nome: string | null;
}

interface Objecao {
  id: string;
  categoria: string;
  gatilhos: string[];
  orientacao: string;
  exemplo: string | null;
  ativo: boolean;
}

interface ExemploTreinamento {
  id: string;
  origem: 'laboratorio' | 'homologacao' | 'manual';
  sessaoTesteId: string | null;
  homologacaoResultadoId: string | null;
  mensagemCliente: string;
  respostaOriginal: string | null;
  respostaDesejada: string;
  explicacao: string | null;
  marca: 'ton' | 'stone' | 'geral';
  fluxo: string;
  categoria: string;
  contexto: string | null;
  tags: string[];
  status: 'rascunho' | 'aprovado' | 'inativo';
  versao: number;
  criadoEm: string;
  atualizadoEm: string;
}

interface Conhecimento {
  id: string;
  titulo: string;
  conteudo: string;
  marca: 'ton' | 'stone' | null;
  tags: string[];
  ativo: boolean;
}

interface Canal {
  id: string;
  marca: 'ton' | 'stone';
  tipo: string;
  rotulo: string;
  telefone: string | null;
  url: string | null;
  validado_em: string | null;
  ativo: boolean;
  finalidade: string | null;
  contextos: string[];
  prioridade: number;
  atualizado_em: string;
}

interface CanalHistorico {
  id: string;
  canal_id: string | null;
  acao: string;
  criado_em: string;
}

const ABAS = ['prompts', 'objecoes', 'treinamento', 'conhecimento', 'canais'] as const;
type Aba = (typeof ABAS)[number];

const ROTULOS_ABA: Record<Aba, string> = {
  prompts: 'Prompts e personalidade',
  objecoes: 'Técnicas e objeções',
  treinamento: 'Exemplos de treinamento',
  conhecimento: 'Base de conhecimento',
  canais: 'Canais oficiais',
};

export function Inteligencia() {
  const { perfil, token } = useAuth();
  const podeEditar = perfil?.papel === 'admin' || perfil?.papel === 'gestor';
  const [searchParams, setSearchParams] = useSearchParams();

  const paramAba = searchParams.get('aba');
  const [aba, setAba] = useState<Aba>(
    paramAba && (ABAS as readonly string[]).includes(paramAba) ? (paramAba as Aba) : 'prompts',
  );
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [objecoes, setObjecoes] = useState<Objecao[]>([]);
  const [exemplos, setExemplos] = useState<ExemploTreinamento[]>([]);
  const [conhecimentos, setConhecimentos] = useState<Conhecimento[]>([]);
  const [canais, setCanais] = useState<Canal[]>([]);
  const [historicoCanais, setHistoricoCanais] = useState<CanalHistorico[]>([]);

  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [versoes, setVersoes] = useState<Versao[]>([]);
  const [modalVersoes, setModalVersoes] = useState(false);
  const [comparar, setComparar] = useState(false);

  const [objecaoEditando, setObjecaoEditando] = useState<Objecao | null>(null);
  const [conhecimentoEditando, setConhecimentoEditando] = useState<Conhecimento | null>(null);
  const [canalEditando, setCanalEditando] = useState<Partial<Canal> | null>(null);

  // Filtros e edição de exemplos de treinamento
  const [filtroStatusTreino, setFiltroStatusTreino] = useState<string>('todos');
  const [filtroMarcaTreino, setFiltroMarcaTreino] = useState<string>('todas');
  const [buscaTreino, setBuscaTreino] = useState('');
  const [exemploEditando, setExemploEditando] = useState<Partial<ExemploTreinamento> | null>(null);

  useEffect(() => {
    const p = searchParams.get('aba');
    if (p && (ABAS as readonly string[]).includes(p)) setAba(p as Aba);
  }, [searchParams]);

  function trocarAba(nova: Aba) {
    setAba(nova);
    setErro(null);
    if (nova === 'prompts') setSearchParams({});
    else setSearchParams({ aba: nova });
  }

  async function carregar() {
    setCarregando(true);
    try {
      const [p, o, t, c, ca] = await Promise.all([
        api<{ prompts: Prompt[] }>('/api/v1/ia/prompts', { token }),
        api<{ objecoes: Objecao[] }>('/api/v1/ia/objecoes', { token }),
        api<{ exemplos: ExemploTreinamento[] }>('/api/v1/treinamento/exemplos', { token }),
        api<{ conhecimentos: Conhecimento[] }>('/api/v1/ia/conhecimento', { token }),
        api<{ canais: Canal[]; historico: CanalHistorico[] }>('/api/v1/ia/canais', { token }),
      ]);
      setPrompts(p.prompts);
      setObjecoes(o.objecoes);
      setExemplos(t.exemplos);
      setConhecimentos(c.conhecimentos);
      setCanais(ca.canais);
      setHistoricoCanais(ca.historico);
      if (!selecionado && p.prompts[0]) {
        setSelecionado(p.prompts[0].id);
        setTexto(p.prompts[0].conteudo ?? '');
      }
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar inteligência');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, [token]);

  const promptAtual = useMemo(() => prompts.find((prompt) => prompt.id === selecionado) ?? null, [prompts, selecionado]);

  const exemplosFiltrados = useMemo(() => {
    const q = buscaTreino.trim().toLowerCase();
    return exemplos.filter((ex) => {
      if (filtroStatusTreino !== 'todos' && ex.status !== filtroStatusTreino) return false;
      if (filtroMarcaTreino !== 'todas' && ex.marca !== filtroMarcaTreino) return false;
      if (!q) return true;
      return `${ex.mensagemCliente} ${ex.respostaDesejada} ${ex.explicacao ?? ''} ${ex.categoria} ${ex.fluxo} ${ex.tags.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [exemplos, filtroStatusTreino, filtroMarcaTreino, buscaTreino]);

  function selecionarPrompt(prompt: Prompt) {
    setSelecionado(prompt.id);
    setTexto(prompt.conteudo ?? '');
    setErro(null);
    setAviso(null);
  }

  async function criarVersao(ativar: boolean) {
    if (!promptAtual || texto.trim().length < 20) {
      setErro('O prompt precisa ter pelo menos 20 caracteres');
      return;
    }
    try {
      const resposta = await api<{ versao: Versao }>(`/api/v1/ia/prompts/${promptAtual.id}/versoes`, {
        metodo: 'POST',
        corpo: { conteudo: texto, ativar },
        token,
      });
      setAviso(
        ativar
          ? `versão ${resposta.versao.versao} publicada manualmente`
          : `rascunho v${resposta.versao.versao} salvo sem alterar a versão ativa`,
      );
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar versão');
    }
  }

  async function abrirVersoes() {
    if (!promptAtual) return;
    try {
      const resposta = await api<{ versoes: Versao[] }>(`/api/v1/ia/prompts/${promptAtual.id}/versoes`, { token });
      setVersoes(resposta.versoes);
      setModalVersoes(true);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar versões');
    }
  }

  async function ativarVersao(versao: Versao) {
    try {
      await api(`/api/v1/ia/prompts/${promptAtual!.id}/versoes/${versao.id}/ativar`, { metodo: 'POST', token });
      setAviso(`versão ${versao.versao} ativada`);
      setModalVersoes(false);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao ativar versão');
    }
  }

  async function restaurarVersao(versao: Versao) {
    try {
      const resposta = await api<{ versao: Versao }>(
        `/api/v1/ia/prompts/${promptAtual!.id}/versoes/${versao.id}/restaurar`,
        { metodo: 'POST', token },
      );
      setAviso(`versão ${versao.versao} restaurada como v${resposta.versao.versao}`);
      setModalVersoes(false);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao restaurar versão');
    }
  }

  async function salvarObjecao() {
    if (!objecaoEditando) return;
    try {
      await api('/api/v1/ia/objecoes', {
        metodo: 'POST',
        corpo: {
          id: objecaoEditando.id || null,
          categoria: objecaoEditando.categoria,
          gatilhos: objecaoEditando.gatilhos,
          orientacao: objecaoEditando.orientacao,
          exemplo: objecaoEditando.exemplo,
          ativo: objecaoEditando.ativo,
        },
        token,
      });
      setObjecaoEditando(null);
      setAviso('objeção salva');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar objeção');
    }
  }

  async function salvarExemploTreinamento() {
    if (!exemploEditando) return;
    setErro(null);
    const corpo = {
      origem: exemploEditando.origem ?? 'manual',
      mensagemCliente: (exemploEditando.mensagemCliente ?? '').trim(),
      respostaOriginal: exemploEditando.respostaOriginal?.trim() || null,
      respostaDesejada: (exemploEditando.respostaDesejada ?? '').trim(),
      explicacao: exemploEditando.explicacao?.trim() || null,
      marca: exemploEditando.marca ?? 'geral',
      fluxo: exemploEditando.fluxo ?? 'geral',
      categoria: exemploEditando.categoria ?? 'geral',
      contexto: exemploEditando.contexto?.trim() || null,
      tags: exemploEditando.tags ?? [],
      status: exemploEditando.status ?? 'rascunho',
    };
    try {
      if (exemploEditando.id) {
        await api(`/api/v1/treinamento/exemplos/${exemploEditando.id}`, { metodo: 'PUT', corpo, token });
        setAviso('Exemplo de treinamento atualizado e versionado.');
      } else {
        await api('/api/v1/treinamento/exemplos', { metodo: 'POST', corpo, token });
        setAviso('Exemplo de treinamento cadastrado.');
      }
      setExemploEditando(null);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar exemplo de treinamento');
    }
  }

  async function mudarStatusExemplo(exemplo: ExemploTreinamento, status: 'rascunho' | 'aprovado' | 'inativo') {
    try {
      await api(`/api/v1/treinamento/exemplos/${exemplo.id}/status`, {
        metodo: 'PATCH',
        corpo: { status },
        token,
      });
      setAviso(`Exemplo marcado como ${status}.`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao alterar status do exemplo');
    }
  }

  async function salvarConhecimento() {
    if (!conhecimentoEditando) return;
    try {
      await api('/api/v1/ia/conhecimento', {
        metodo: 'POST',
        corpo: {
          id: conhecimentoEditando.id || null,
          titulo: conhecimentoEditando.titulo,
          conteudo: conhecimentoEditando.conteudo,
          marca: conhecimentoEditando.marca,
          tags: conhecimentoEditando.tags,
          ativo: conhecimentoEditando.ativo,
        },
        token,
      });
      setConhecimentoEditando(null);
      setAviso('conhecimento salvo');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar conhecimento');
    }
  }

  async function salvarCanal() {
    if (!canalEditando) return;
    const corpo = {
      marca: canalEditando.marca ?? 'stone',
      tipo: canalEditando.tipo ?? 'encaminhamento',
      rotulo: canalEditando.rotulo ?? '',
      telefone: canalEditando.telefone || null,
      url: canalEditando.url || null,
      validadoEm: canalEditando.validado_em || null,
      ativo: Boolean(canalEditando.ativo),
      finalidade: canalEditando.finalidade || null,
      contextos: canalEditando.contextos ?? [],
      prioridade: canalEditando.prioridade ?? 100,
    };
    try {
      await api(canalEditando.id ? `/api/v1/ia/canais/${canalEditando.id}` : '/api/v1/ia/canais', {
        metodo: canalEditando.id ? 'PUT' : 'POST',
        corpo,
        token,
      });
      setCanalEditando(null);
      setAviso('canal salvo com registro no histórico; a IA só usa canais ativos e validados');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar canal');
    }
  }

  async function excluirCanal(canal: Canal) {
    if (!window.confirm(`excluir o canal ${canal.rotulo}? o histórico será preservado.`)) return;
    try {
      await api(`/api/v1/ia/canais/${canal.id}`, { metodo: 'DELETE', token });
      setAviso('canal excluído; histórico preservado');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao excluir canal');
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">inteligência</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Maria Clara</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            prompts, técnicas, exemplos aprovados de treinamento, base de conhecimento e canais oficiais.
            preços, condições e estoque ficam unificados no Catálogo.
          </p>
        </div>
        <div className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600">
          regras determinísticas e catálogo vigente sempre prevalecem sobre prompts e exemplos
        </div>
      </header>

      {erro && <Alerta>{erro}</Alerta>}
      {aviso && <Alerta tipo="sucesso">{aviso}</Alerta>}

      <div className="flex flex-wrap gap-2">
        {ABAS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => trocarAba(item)}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
              aba === item ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {ROTULOS_ABA[item]}
            {item === 'treinamento' && (
              <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${aba === item ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {exemplos.filter((e) => e.status === 'aprovado').length}
              </span>
            )}
          </button>
        ))}
      </div>

      {carregando ? (
        <p className="text-sm text-slate-500">carregando...</p>
      ) : aba === 'prompts' ? (
        <div className="grid gap-5 xl:grid-cols-[280px_1fr]">
          <aside className="space-y-2">
            {prompts.map((prompt) => (
              <button
                key={prompt.id}
                type="button"
                onClick={() => selecionarPrompt(prompt)}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  selecionado === prompt.id ? 'border-brand-300 bg-brand-50/60' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">{prompt.nome}</span>
                  <BadgeEstado estado={prompt.versao ? `v${prompt.versao}` : 'sem versão'} />
                </div>
                <p className="mt-1 text-xs text-slate-500">{prompt.escopo} · {prompt.descricao ?? 'bloco editável'}</p>
              </button>
            ))}
            <div className="rounded-2xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
              rascunhos ficam inativos e podem ser testados no Laboratório. nenhum prompt é publicado automaticamente.
            </div>
          </aside>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            {!promptAtual ? (
              <Vazio titulo="nenhum prompt" descricao="execute as migrations para carregar os blocos iniciais." />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{promptAtual.nome}</h2>
                    <p className="text-xs text-slate-500">
                      {promptAtual.versao ? `versão ativa v${promptAtual.versao}` : 'sem versão ativa'} · publicação exclusivamente manual
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Botao variante="secundario" onClick={() => void abrirVersoes()}>
                      <GitCompareArrows size={15} /> versões
                    </Botao>
                    {podeEditar && (
                      <Botao variante="secundario" onClick={() => void criarVersao(false)}>
                        <Save size={15} /> salvar rascunho
                      </Botao>
                    )}
                    {podeEditar && (
                      <Botao onClick={() => void criarVersao(true)}>
                        <Sparkles size={15} /> publicar versão
                      </Botao>
                    )}
                  </div>
                </div>
                <textarea
                  value={texto}
                  onChange={(evento) => setTexto(evento.target.value)}
                  readOnly={!podeEditar}
                  className={`${entrada} mt-4 min-h-[360px] font-mono text-[13px] leading-6`}
                />
                <p className="mt-2 text-xs text-slate-500">
                  não inclua taxas, preços ou links fixos aqui: esses dados sempre vêm do Catálogo e das Taxas vigentes.
                </p>
              </>
            )}
          </section>
        </div>
      ) : aba === 'objecoes' ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">técnicas comerciais e objeções</h2>
              <p className="text-sm text-slate-500">gatilhos e orientações comerciais; nenhuma delas autoriza desconto ou taxa inventada.</p>
            </div>
            {podeEditar && (
              <Botao onClick={() => setObjecaoEditando({ id: '', categoria: '', gatilhos: [], orientacao: '', exemplo: '', ativo: true })}>
                nova objeção
              </Botao>
            )}
          </div>
          {objecoes.length === 0 ? (
            <Vazio titulo="biblioteca vazia" descricao="cadastre as objeções mais comuns da operação." />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {objecoes.map((item) => (
                <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-800">{item.categoria}</h3>
                    <BadgeEstado estado={item.ativo ? 'ativo' : 'inativo'} />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">gatilhos: {item.gatilhos.join(', ') || 'não informados'}</p>
                  <p className="mt-2 line-clamp-3 text-sm text-slate-700">{item.orientacao}</p>
                  {podeEditar && <Botao variante="texto" className="mt-2" onClick={() => setObjecaoEditando(item)}>editar</Botao>}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : aba === 'treinamento' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">exemplos de treinamento comercial</h2>
              <p className="text-sm text-slate-500">
                ensinamentos registrados a partir do Laboratório, da Homologação ou manualmente. a Maria Clara recupera
                até 3 exemplos aprovados relevantes por turno para guiar estilo e condução — sem substituir preços, taxas ou links vigentes e sem alterar prompts.
              </p>
            </div>
            {podeEditar && (
              <Botao
                onClick={() => setExemploEditando({
                  origem: 'manual',
                  mensagemCliente: '',
                  respostaOriginal: '',
                  respostaDesejada: '',
                  explicacao: '',
                  marca: 'geral',
                  fluxo: 'geral',
                  categoria: 'geral',
                  contexto: '',
                  tags: [],
                  status: 'aprovado',
                })}
              >
                <Plus size={15} /> novo exemplo
              </Botao>
            )}
          </div>

          <div className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-3 md:grid-cols-3">
            <input
              className={entrada}
              placeholder="Buscar por mensagem, resposta ou tag..."
              value={buscaTreino}
              onChange={(e) => setBuscaTreino(e.target.value)}
            />
            <select className={entrada} value={filtroStatusTreino} onChange={(e) => setFiltroStatusTreino(e.target.value)}>
              <option value="todos">Todos os status ({exemplos.length})</option>
              <option value="aprovado">Aprovados ({exemplos.filter((e) => e.status === 'aprovado').length})</option>
              <option value="rascunho">Rascunhos ({exemplos.filter((e) => e.status === 'rascunho').length})</option>
              <option value="inativo">Inativos ({exemplos.filter((e) => e.status === 'inativo').length})</option>
            </select>
            <select className={entrada} value={filtroMarcaTreino} onChange={(e) => setFiltroMarcaTreino(e.target.value)}>
              <option value="todas">Todas as marcas</option>
              <option value="geral">Geral</option>
              <option value="ton">Ton</option>
              <option value="stone">Stone</option>
            </select>
          </div>

          {exemplosFiltrados.length === 0 ? (
            <Vazio
              titulo="nenhum exemplo de treinamento"
              descricao="teste uma conversa no Laboratório ou abra um cenário na Homologação e clique em 'Ensinar Maria Clara', ou cadastre manualmente aqui."
            />
          ) : (
            <div className="space-y-3">
              {exemplosFiltrados.map((ex) => (
                <article key={ex.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <GraduationCap size={16} className="text-brand-600" />
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                        {ex.categoria.replace(/_/g, ' ')}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{ex.marca}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                        {ex.fluxo.replace(/_/g, ' ')}
                      </span>
                      <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] text-brand-700">origem: {ex.origem}</span>
                      <span className="text-[11px] text-slate-400">v{ex.versao}</span>
                    </div>
                    <BadgeEstado estado={ex.status} />
                  </div>

                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl bg-slate-50 p-3 text-xs">
                      <p className="font-semibold text-slate-500">Mensagem do cliente</p>
                      <p className="mt-1 whitespace-pre-wrap text-slate-800">{ex.mensagemCliente}</p>
                      {ex.respostaOriginal && (
                        <>
                          <p className="mt-2 font-semibold text-slate-400">Resposta original</p>
                          <p className="mt-0.5 whitespace-pre-wrap text-slate-500">{ex.respostaOriginal}</p>
                        </>
                      )}
                    </div>
                    <div className="rounded-xl bg-emerald-50/70 p-3 text-xs">
                      <p className="font-semibold text-emerald-800">Resposta desejada</p>
                      <p className="mt-1 whitespace-pre-wrap text-slate-800">{ex.respostaDesejada}</p>
                      {ex.explicacao && (
                        <>
                          <p className="mt-2 font-semibold text-emerald-700">Por quê</p>
                          <p className="mt-0.5 whitespace-pre-wrap text-slate-700">{ex.explicacao}</p>
                        </>
                      )}
                    </div>
                  </div>

                  {podeEditar && (
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                      <Botao variante="texto" onClick={() => setExemploEditando(ex)}>editar</Botao>
                      {ex.status !== 'aprovado' && (
                        <Botao variante="secundario" onClick={() => void mudarStatusExemplo(ex, 'aprovado')}>
                          <CheckCircle2 size={14} /> aprovar
                        </Botao>
                      )}
                      {ex.status !== 'inativo' && (
                        <Botao variante="texto" onClick={() => void mudarStatusExemplo(ex, 'inativo')}>
                          desativar
                        </Botao>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : aba === 'conhecimento' ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">base de conhecimento</h2>
              <p className="text-sm text-slate-500">conteúdo aprovado que a IA pode consultar. não substitui ofertas, taxas ou canais oficiais.</p>
            </div>
            {podeEditar && (
              <Botao onClick={() => setConhecimentoEditando({ id: '', titulo: '', conteudo: '', marca: null, tags: [], ativo: true })}>
                novo conteúdo
              </Botao>
            )}
          </div>
          {conhecimentos.length === 0 ? (
            <Vazio titulo="base vazia" descricao="cadastre orientações comerciais aprovadas." />
          ) : (
            <div className="space-y-3">
              {conhecimentos.map((item) => (
                <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BookOpen size={16} className="text-brand-600" />
                      <h3 className="text-sm font-semibold text-slate-800">{item.titulo}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <BadgeEstado estado={item.ativo ? 'ativo' : 'inativo'} />
                      {item.marca && <BadgeEstado estado={item.marca} />}
                    </div>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{item.conteudo}</p>
                  {podeEditar && <Botao variante="texto" className="mt-2" onClick={() => setConhecimentoEditando(item)}>editar</Botao>}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">canais oficiais</h2>
              <p className="text-sm text-slate-500">
                contratação, atendimento, suporte e encaminhamento fora do território. a IA só usa canais ativos e com data de validação.
              </p>
            </div>
            {podeEditar && (
              <Botao onClick={() => setCanalEditando({ marca: 'stone', tipo: 'encaminhamento', rotulo: '', ativo: false, contextos: [], prioridade: 100 })}>
                novo canal
              </Botao>
            )}
          </div>
          <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
            telefones não validados (como 0800 inativos) são bloqueados deterministicamente pelo validador e nunca podem ser inventados pela Maria Clara.
          </div>
          {canais.length === 0 ? (
            <Vazio titulo="nenhum canal" descricao="cadastre os canais oficiais aprovados pela operação." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">canal</th>
                    <th className="px-4 py-3">tipo / finalidade</th>
                    <th className="px-4 py-3">contato</th>
                    <th className="px-4 py-3">contextos</th>
                    <th className="px-4 py-3">status</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {canais.map((canal) => (
                    <tr key={canal.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{canal.rotulo}</p>
                        <p className="text-xs text-slate-500">{canal.marca} · prioridade {canal.prioridade}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {canal.tipo}
                        <p className="text-xs text-slate-500">{canal.finalidade ?? 'sem finalidade'}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {canal.telefone ?? '—'}
                        {canal.url && <p className="max-w-56 truncate text-xs text-brand-700">{canal.url}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{canal.contextos.join(', ') || 'geral'}</td>
                      <td className="px-4 py-3">
                        <BadgeEstado estado={canal.ativo ? 'ativo' : 'inativo'} />
                        <p className="mt-1 text-[11px] text-slate-500">
                          {canal.validado_em ? `validado em ${String(canal.validado_em).slice(0, 10)}` : 'sem validação'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {podeEditar && (
                          <div className="flex justify-end gap-1">
                            <Botao variante="texto" onClick={() => setCanalEditando(canal)}>editar</Botao>
                            <Botao variante="texto" onClick={() => void excluirCanal(canal)}>excluir</Botao>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-800">histórico de alterações</h3>
            {historicoCanais.length === 0 ? (
              <p className="text-sm text-slate-500">nenhuma alteração registrada.</p>
            ) : (
              <div className="space-y-2">
                {historicoCanais.slice(0, 20).map((item) => (
                  <div key={item.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                    <span className="font-medium text-slate-800">{item.acao}</span> ·{' '}
                    {new Date(item.criado_em).toLocaleString('pt-BR')} · canal {item.canal_id?.slice(0, 8) ?? 'removido'}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* MODAIS */}
      <Modal
        aberto={modalVersoes}
        titulo={`versões de ${promptAtual?.nome ?? ''}`}
        descricao="ativação e restauração preservam o histórico"
        onFechar={() => setModalVersoes(false)}
        largura="max-w-4xl"
      >
        <div className="mb-3 flex justify-end">
          <Botao variante="secundario" onClick={() => setComparar((valor) => !valor)}>
            <GitCompareArrows size={15} /> {comparar ? 'ocultar comparação' : 'comparar com a ativa'}
          </Botao>
        </div>
        <div className="space-y-3">
          {versoes.map((versao) => (
            <article key={versao.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold">v{versao.versao}</span>{' '}
                  <span className="text-xs text-slate-500">
                    {versao.ativo ? 'ativa' : 'rascunho/histórica'} · {new Date(versao.criado_em).toLocaleString('pt-BR')}
                  </span>
                </div>
                <div className="flex gap-2">
                  {!versao.ativo && <Botao variante="secundario" onClick={() => void ativarVersao(versao)}>ativar</Botao>}
                  {!versao.ativo && (
                    <Botao variante="secundario" onClick={() => void restaurarVersao(versao)}>
                      <RotateCcw size={14} /> restaurar
                    </Botao>
                  )}
                </div>
              </div>
              {comparar && (
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-[11px]">{versao.conteudo}</pre>
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-brand-50 p-2 text-[11px]">{promptAtual?.conteudo}</pre>
                </div>
              )}
            </article>
          ))}
        </div>
      </Modal>

      <Modal
        aberto={Boolean(exemploEditando)}
        titulo={exemploEditando?.id ? 'Editar exemplo de treinamento' : 'Novo exemplo de treinamento'}
        descricao="Orienta estilo e abordagem comercial sem substituir preços, taxas ou links vigentes."
        onFechar={() => setExemploEditando(null)}
        largura="max-w-3xl"
      >
        {exemploEditando && (
          <div className="space-y-3">
            <Campo rotulo="Mensagem do cliente">
              <textarea
                className={`${entrada} min-h-20`}
                value={exemploEditando.mensagemCliente ?? ''}
                onChange={(e) => setExemploEditando({ ...exemploEditando, mensagemCliente: e.target.value })}
              />
            </Campo>
            <Campo rotulo="Resposta original (opcional)">
              <textarea
                className={`${entrada} min-h-20`}
                value={exemploEditando.respostaOriginal ?? ''}
                onChange={(e) => setExemploEditando({ ...exemploEditando, respostaOriginal: e.target.value })}
              />
            </Campo>
            <Campo rotulo="Resposta desejada">
              <textarea
                className={`${entrada} min-h-28`}
                value={exemploEditando.respostaDesejada ?? ''}
                onChange={(e) => setExemploEditando({ ...exemploEditando, respostaDesejada: e.target.value })}
              />
            </Campo>
            <Campo rotulo="Explicação / ensinamento">
              <textarea
                className={`${entrada} min-h-20`}
                value={exemploEditando.explicacao ?? ''}
                onChange={(e) => setExemploEditando({ ...exemploEditando, explicacao: e.target.value })}
              />
            </Campo>
            <div className="grid gap-3 sm:grid-cols-4">
              <Campo rotulo="Marca">
                <select
                  className={entrada}
                  value={exemploEditando.marca ?? 'geral'}
                  onChange={(e) => setExemploEditando({ ...exemploEditando, marca: e.target.value as 'ton' | 'stone' | 'geral' })}
                >
                  <option value="geral">Geral</option>
                  <option value="ton">Ton</option>
                  <option value="stone">Stone</option>
                </select>
              </Campo>
              <Campo rotulo="Fluxo">
                <input
                  className={entrada}
                  value={exemploEditando.fluxo ?? 'geral'}
                  onChange={(e) => setExemploEditando({ ...exemploEditando, fluxo: e.target.value })}
                />
              </Campo>
              <Campo rotulo="Categoria">
                <input
                  className={entrada}
                  value={exemploEditando.categoria ?? 'geral'}
                  onChange={(e) => setExemploEditando({ ...exemploEditando, categoria: e.target.value })}
                />
              </Campo>
              <Campo rotulo="Status">
                <select
                  className={entrada}
                  value={exemploEditando.status ?? 'rascunho'}
                  onChange={(e) => setExemploEditando({ ...exemploEditando, status: e.target.value as 'rascunho' | 'aprovado' | 'inativo' })}
                >
                  <option value="rascunho">Rascunho</option>
                  <option value="aprovado">Aprovado</option>
                  <option value="inativo">Inativo</option>
                </select>
              </Campo>
            </div>
            <Campo rotulo="Tags" dica="separe por vírgula">
              <input
                className={entrada}
                value={(exemploEditando.tags ?? []).join(', ')}
                onChange={(e) => setExemploEditando({
                  ...exemploEditando,
                  tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                })}
              />
            </Campo>
            <div className="flex justify-end gap-2 pt-2">
              <Botao variante="secundario" onClick={() => setExemploEditando(null)}>Cancelar</Botao>
              <Botao onClick={() => void salvarExemploTreinamento()}>Salvar exemplo</Botao>
            </div>
          </div>
        )}
      </Modal>

      <Modal aberto={Boolean(objecaoEditando)} titulo="objeção" onFechar={() => setObjecaoEditando(null)}>
        {objecaoEditando && (
          <div className="space-y-4">
            <Campo rotulo="categoria">
              <input className={entrada} value={objecaoEditando.categoria} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, categoria: e.target.value })} />
            </Campo>
            <Campo rotulo="gatilhos" dica="separe por vírgula">
              <input className={entrada} value={objecaoEditando.gatilhos.join(', ')} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, gatilhos: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) })} />
            </Campo>
            <Campo rotulo="orientação">
              <textarea className={`${entrada} min-h-32`} value={objecaoEditando.orientacao} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, orientacao: e.target.value })} />
            </Campo>
            <Campo rotulo="exemplo">
              <textarea className={`${entrada} min-h-24`} value={objecaoEditando.exemplo ?? ''} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, exemplo: e.target.value })} />
            </Campo>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={objecaoEditando.ativo} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, ativo: e.target.checked })} /> ativa
            </label>
            <div className="flex justify-end gap-2">
              <Botao variante="secundario" onClick={() => setObjecaoEditando(null)}>cancelar</Botao>
              <Botao onClick={() => void salvarObjecao()}>salvar</Botao>
            </div>
          </div>
        )}
      </Modal>

      <Modal aberto={Boolean(conhecimentoEditando)} titulo="conteúdo da base" onFechar={() => setConhecimentoEditando(null)}>
        {conhecimentoEditando && (
          <div className="space-y-4">
            <Campo rotulo="título">
              <input className={entrada} value={conhecimentoEditando.titulo} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, titulo: e.target.value })} />
            </Campo>
            <Campo rotulo="conteúdo">
              <textarea className={`${entrada} min-h-44`} value={conhecimentoEditando.conteudo} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, conteudo: e.target.value })} />
            </Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="marca">
                <select className={entrada} value={conhecimentoEditando.marca ?? ''} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, marca: (e.target.value || null) as 'ton' | 'stone' | null })}>
                  <option value="">geral</option>
                  <option value="ton">ton</option>
                  <option value="stone">stone</option>
                </select>
              </Campo>
              <Campo rotulo="tags" dica="separe por vírgula">
                <input className={entrada} value={conhecimentoEditando.tags.join(', ')} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, tags: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) })} />
              </Campo>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={conhecimentoEditando.ativo} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, ativo: e.target.checked })} /> ativo
            </label>
            <div className="flex justify-end gap-2">
              <Botao variante="secundario" onClick={() => setConhecimentoEditando(null)}>cancelar</Botao>
              <Botao onClick={() => void salvarConhecimento()}>salvar</Botao>
            </div>
          </div>
        )}
      </Modal>

      <Modal aberto={Boolean(canalEditando)} titulo={canalEditando?.id ? 'editar canal oficial' : 'novo canal oficial'} onFechar={() => setCanalEditando(null)}>
        {canalEditando && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="marca">
                <select className={entrada} value={canalEditando.marca ?? 'stone'} onChange={(e) => setCanalEditando({ ...canalEditando, marca: e.target.value as 'ton' | 'stone' })}>
                  <option value="stone">stone</option>
                  <option value="ton">ton</option>
                </select>
              </Campo>
              <Campo rotulo="tipo">
                <input className={entrada} value={canalEditando.tipo ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, tipo: e.target.value })} placeholder="suporte, relacionamento, site..." />
              </Campo>
            </div>
            <Campo rotulo="rótulo">
              <input className={entrada} value={canalEditando.rotulo ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, rotulo: e.target.value })} />
            </Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="telefone">
                <input className={entrada} value={canalEditando.telefone ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, telefone: e.target.value || null })} />
              </Campo>
              <Campo rotulo="url">
                <input className={entrada} value={canalEditando.url ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, url: e.target.value || null })} />
              </Campo>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo rotulo="finalidade">
                <input className={entrada} value={canalEditando.finalidade ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, finalidade: e.target.value || null })} placeholder="suporte, encaminhamento..." />
              </Campo>
              <Campo rotulo="validado em">
                <input type="date" className={entrada} value={canalEditando.validado_em ? String(canalEditando.validado_em).slice(0, 10) : ''} onChange={(e) => setCanalEditando({ ...canalEditando, validado_em: e.target.value || null })} />
              </Campo>
              <Campo rotulo="prioridade">
                <input type="number" className={entrada} value={canalEditando.prioridade ?? 100} onChange={(e) => setCanalEditando({ ...canalEditando, prioridade: Number(e.target.value) })} />
              </Campo>
            </div>
            <Campo rotulo="contextos" dica="separe por vírgula">
              <input className={entrada} value={(canalEditando.contextos ?? []).join(', ')} onChange={(e) => setCanalEditando({ ...canalEditando, contextos: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) })} />
            </Campo>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={Boolean(canalEditando.ativo)} onChange={(e) => setCanalEditando({ ...canalEditando, ativo: e.target.checked })} /> ativo
            </label>
            <div className="flex justify-end gap-2">
              <Botao variante="secundario" onClick={() => setCanalEditando(null)}>cancelar</Botao>
              <Botao onClick={() => void salvarCanal()}>salvar canal</Botao>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
