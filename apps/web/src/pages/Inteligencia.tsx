import { useEffect, useMemo, useState } from 'react';
import { BookOpen, GitCompareArrows, RotateCcw, Save, ShieldCheck, Sparkles, Truck } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Alerta, BadgeEstado, Botao, Campo, entrada, Modal, Vazio } from '../components/ui';
import { api, ApiError } from '../lib/api';

interface Prompt {
  id: string; nome: string; escopo: string; descricao: string | null; ativo: boolean;
  versao_id: string | null; versao: number | null; conteudo: string | null; versao_criada_em: string | null;
}
interface Versao {
  id: string; prompt_id: string; versao: number; conteudo: string; ativo: boolean;
  criado_em: string; autor_nome: string | null;
}
interface Objecao {
  id: string; categoria: string; gatilhos: string[]; orientacao: string; exemplo: string | null; ativo: boolean;
}
interface Condicao {
  id: string; codigo: 'ton_convencional' | 'ton_pronta_entrega'; versao: number; produto_id: string | null;
  produto_nome: string | null; valor_tabela: string | null; desconto_percentual: string; parcelas_max: number;
  link_contratacao: string | null; link_cartao: string | null; frete_gratis: boolean; prazo_min_dias: number | null;
  prazo_max_dias: number | null; simulacao: boolean; publicada: boolean; vigencia_inicio: string;
  vigencia_fim: string | null; territorio: string[];
}
interface Produto { id: string; codigo: string; nome: string; marca: string; ativo: boolean; }
interface Estoque { produtoId: string; codigo: string; nome: string; quantidade: number; reservado: number; disponivel: number; }
interface Conhecimento {
  id: string; titulo: string; conteudo: string; marca: 'ton' | 'stone' | null; tags: string[]; ativo: boolean;
}
interface Canal {
  id: string; marca: 'ton' | 'stone'; tipo: string; rotulo: string; telefone: string | null;
  url: string | null; validado_em: string | null; ativo: boolean; finalidade: string | null;
  contextos: string[]; prioridade: number; atualizado_em: string;
}
interface CanalHistorico {
  id: string; canal_id: string | null; acao: string; antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null; criado_em: string;
}
interface Pedido {
  id: string; leadId: string; produtoId: string; status: string; nomeCompleto: string;
  cpfMascarado: string; valorTabela: number; descontoPercentual: number; parcelas: number;
  total: number; frete: number; meioPagamento: 'pix' | 'cartao'; reservaExpiraEm: string | null;
  pagamentoConfirmadoEm: string | null; simulado: boolean; criadoEm: string;
}

const ABAS = ['prompts', 'condicoes', 'pedidos', 'objecoes', 'conhecimento', 'canais'] as const;
type Aba = (typeof ABAS)[number];

export function Inteligencia() {
  const { perfil, token } = useAuth();
  const podeEditar = perfil?.papel === 'admin' || perfil?.papel === 'gestor';
  const [aba, setAba] = useState<Aba>('prompts');
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [objecoes, setObjecoes] = useState<Objecao[]>([]);
  const [conhecimentos, setConhecimentos] = useState<Conhecimento[]>([]);
  const [canais, setCanais] = useState<Canal[]>([]);
  const [historicoCanais, setHistoricoCanais] = useState<CanalHistorico[]>([]);
  const [condicoes, setCondicoes] = useState<Condicao[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [estoque, setEstoque] = useState<Estoque[]>([]);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [condicaoEditando, setCondicaoEditando] = useState<Record<string, unknown> | null>(null);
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

  async function carregar() {
    setCarregando(true);
    try {
      const [p, o, c, v, pr, es, pe, ca] = await Promise.all([
        api<{ prompts: Prompt[] }>('/api/v1/ia/prompts', { token }),
        api<{ objecoes: Objecao[] }>('/api/v1/ia/objecoes', { token }),
        api<{ conhecimentos: Conhecimento[] }>('/api/v1/ia/conhecimento', { token }),
        api<{ condicoes: Condicao[] }>('/api/v1/comercial/v3/condicoes', { token }),
        api<{ produtos: Produto[] }>('/api/v1/produtos', { token }),
        api<{ estoque: Estoque[] }>('/api/v1/comercial/v3/estoque', { token }),
        api<{ pedidos: Pedido[] }>('/api/v1/comercial/v3/pedidos', { token }),
        api<{ canais: Canal[]; historico: CanalHistorico[] }>('/api/v1/ia/canais', { token }),
      ]);
      setPrompts(p.prompts);
      setObjecoes(o.objecoes);
      setConhecimentos(c.conhecimentos);
      setCondicoes(v.condicoes);
      setProdutos(pr.produtos);
      setEstoque(es.estoque);
      setPedidos(pe.pedidos);
      setCanais(ca.canais);
      setHistoricoCanais(ca.historico);
      if (!selecionado && p.prompts[0]) {
        setSelecionado(p.prompts[0].id);
        setTexto(p.prompts[0].conteudo ?? '');
      }
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar a inteligência');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => { void carregar(); }, [token]);

  const promptAtual = useMemo(() => prompts.find((prompt) => prompt.id === selecionado) ?? null, [prompts, selecionado]);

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
        metodo: 'POST', corpo: { conteudo: texto, ativar }, token,
      });
      setAviso(ativar ? `versão ${resposta.versao.versao} publicada` : `rascunho v${resposta.versao.versao} salvo sem alterar a versão ativa`);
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
      const resposta = await api<{ versao: Versao }>(`/api/v1/ia/prompts/${promptAtual!.id}/versoes/${versao.id}/restaurar`, {
        metodo: 'POST', token,
      });
      setAviso(`versão ${versao.versao} restaurada como v${resposta.versao.versao}`);
      setModalVersoes(false);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao restaurar versão');
    }
  }

  async function salvarCondicao() {
    if (!condicaoEditando) return;
    try {
      await api('/api/v1/comercial/v3/condicoes', { metodo: 'POST', corpo: condicaoEditando, token });
      setCondicaoEditando(null);
      setAviso('nova versão da condição criada; versões anteriores permanecem no histórico');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar condição');
    }
  }

  async function salvarEstoque(item: Estoque, quantidade: number) {
    try {
      await api('/api/v1/comercial/v3/estoque', {
        metodo: 'POST', corpo: { produtoId: item.produtoId, quantidade }, token,
      });
      setAviso(`estoque de ${item.nome} atualizado`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao atualizar estoque');
    }
  }

  async function confirmarPagamentoPedido(pedido: Pedido) {
    try {
      await api(`/api/v1/comercial/v3/pedidos/${pedido.id}/pagamento/confirmar`, { metodo: 'POST', token });
      setAviso(`pagamento de ${pedido.nomeCompleto} confirmado manualmente`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao confirmar pagamento');
    }
  }

  async function cancelarPedido(pedido: Pedido) {
    try {
      await api(`/api/v1/comercial/v3/pedidos/${pedido.id}/cancelar`, { metodo: 'POST', token });
      setAviso(`pedido de ${pedido.nomeCompleto} cancelado`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao cancelar pedido');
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
        metodo: canalEditando.id ? 'PUT' : 'POST', corpo, token,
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
            identidade, personalidade e conhecimento editáveis. as regras comerciais determinísticas continuam prevalecendo sobre qualquer prompt.
          </p>
        </div>
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
          modelo real pendente de validação com chave da OpenAI
        </div>
      </header>

      {erro && <Alerta>{erro}</Alerta>}
      {aviso && <Alerta tipo="sucesso">{aviso}</Alerta>}

      <div className="flex gap-2 overflow-x-auto">
        {ABAS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setAba(item)}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition ${aba === item ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
          >
            {item === 'prompts' ? 'prompts e personalidade' : item === 'condicoes' ? 'condições V3' : item === 'pedidos' ? 'pedidos e reservas' : item === 'objecoes' ? 'objeções' : item === 'conhecimento' ? 'base de conhecimento' : 'canais oficiais'}
          </button>
        ))}
      </div>

      {carregando ? <p className="text-sm text-slate-500">carregando...</p> : aba === 'prompts' ? (
        <div className="grid gap-5 xl:grid-cols-[280px_1fr]">
          <aside className="space-y-2">
            {prompts.map((prompt) => (
              <button
                key={prompt.id}
                type="button"
                onClick={() => selecionarPrompt(prompt)}
                className={`w-full rounded-2xl border p-4 text-left transition ${selecionado === prompt.id ? 'border-brand-300 bg-brand-50/60' : 'border-slate-200 bg-white hover:border-slate-300'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">{prompt.nome}</span>
                  <BadgeEstado estado={prompt.versao ? `v${prompt.versao}` : 'sem versão'} />
                </div>
                <p className="mt-1 text-xs text-slate-500">{prompt.escopo} · {prompt.descricao ?? 'bloco editável'}</p>
              </button>
            ))}
            <div className="rounded-2xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
              rascunhos ficam inativos e podem ser testados no laboratório. publicar cria uma nova versão ativa, sem apagar o histórico.
            </div>
          </aside>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            {!promptAtual ? <Vazio titulo="nenhum prompt" descricao="execute as migrations para carregar os blocos iniciais." /> : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{promptAtual.nome}</h2>
                    <p className="text-xs text-slate-500">
                      {promptAtual.versao ? `versão ativa v${promptAtual.versao}` : 'sem versão ativa'} · as regras de negócio não podem ser sobrescritas
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Botao variante="secundario" onClick={() => void abrirVersoes()}>
                      <GitCompareArrows size={15} /> versões
                    </Botao>
                    {podeEditar && <Botao variante="secundario" onClick={() => void criarVersao(false)}><Save size={15} /> salvar rascunho</Botao>}
                    {podeEditar && <Botao onClick={() => void criarVersao(true)}><Sparkles size={15} /> publicar versão</Botao>}
                  </div>
                </div>
                <textarea
                  value={texto}
                  onChange={(evento) => setTexto(evento.target.value)}
                  readOnly={!podeEditar}
                  className={`${entrada} mt-4 min-h-[360px] font-mono text-[13px] leading-6`}
                />
                <p className="mt-2 text-xs text-slate-500">
                  não inclua taxas, preços ou links fixos aqui: esses dados devem vir do catálogo e das ferramentas.
                </p>
              </>
            )}
          </section>
        </div>
      ) : aba === 'condicoes' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">condições por fluxo</h2>
              <p className="text-sm text-slate-500">versões imutáveis e publicadas explicitamente. valores simulados não podem ser publicados.</p>
            </div>
            {podeEditar && <Botao onClick={() => setCondicaoEditando({
              codigo: 'ton_convencional', produtoId: produtos.find((p) => p.codigo === 't3_smart')?.id ?? null,
              valorTabela: null, descontoPercentual: 0, parcelasMax: 12, jurosPercentual: 0,
              freteGratis: false, prazoMinDias: null, prazoMaxDias: null, linkContratacao: null,
              linkCartao: null, pixChaveMascarada: null, pixBeneficiario: null, territorio: ['crato', 'barbalha', 'jardim', 'porteiras', 'missao velha'],
              aplicativos: {}, canais: {}, simulacao: true, vigenciaInicio: new Date().toISOString().slice(0, 10),
              vigenciaFim: null, publicada: false,
            })}>nova versão</Botao>}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {condicoes.map((item) => (
              <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">{item.codigo === 'ton_pronta_entrega' ? <Truck size={16} className="text-brand-600" /> : <ShieldCheck size={16} className="text-brand-600" />}<h3 className="text-sm font-semibold">{item.codigo}</h3></div>
                  <div className="flex gap-1"><BadgeEstado estado={`v${item.versao}`} /><BadgeEstado estado={item.publicada ? 'publicado' : 'rascunho'} /></div>
                </div>
                <p className="mt-2 text-sm text-slate-700">{item.produto_nome ?? 'sem produto'} · r$ {Number(item.valor_tabela ?? 0).toFixed(2)} · {Number(item.desconto_percentual)}% · até {item.parcelas_max}x</p>
                <p className="mt-1 text-xs text-slate-500">{item.simulacao ? 'simulação' : 'condição real'} · frete {item.frete_gratis ? 'grátis' : 'não incluído'} · vigência {item.vigencia_inicio}{item.vigencia_fim ? ` a ${item.vigencia_fim}` : ''}</p>
                {item.link_contratacao && <p className="mt-1 truncate text-xs text-brand-700">{item.link_contratacao}</p>}
              </article>
            ))}
            {condicoes.length === 0 && <Vazio titulo="nenhuma condição" descricao="cadastre uma versão simulada para homologar os fluxos." />}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold">estoque local</h3>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              {estoque.map((item) => (
                <div key={item.produtoId} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm">
                  <span>{item.nome} <span className="text-xs text-slate-500">({item.disponivel} disponíveis, {item.reservado} reservados)</span></span>
                  {podeEditar && <input type="number" min={0} defaultValue={item.quantidade} className="w-24 rounded-lg border border-slate-300 px-2 py-1" onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n !== item.quantidade) void salvarEstoque(item, n); }} />}
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : aba === 'pedidos' ? (
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">pedidos e reservas</h2>
            <p className="text-sm text-slate-500">a IA nunca confirma pagamento. comprovantes ficam pendentes até validação humana nesta tela.</p>
          </div>
          {pedidos.length === 0 ? <Vazio titulo="nenhum pedido" descricao="pedidos de pronta entrega aparecerão aqui após a confirmação dos dados." /> : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="p-3">cliente</th><th className="p-3">status</th><th className="p-3">valor</th><th className="p-3">pagamento</th><th className="p-3">reserva</th><th className="p-3">ações</th></tr>
                </thead>
                <tbody>
                  {pedidos.map((pedido) => (
                    <tr key={pedido.id} className="border-t border-slate-100">
                      <td className="p-3"><p className="font-medium text-slate-800">{pedido.nomeCompleto}</p><p className="text-xs text-slate-500">{pedido.cpfMascarado} · {pedido.parcelas}x {pedido.meioPagamento}</p></td>
                      <td className="p-3"><BadgeEstado estado={pedido.status} />{pedido.simulado && <p className="mt-1 text-xs text-amber-700">simulado</p>}</td>
                      <td className="p-3">r$ {pedido.total.toFixed(2)}<p className="text-xs text-slate-500">frete r$ {pedido.frete.toFixed(2)}</p></td>
                      <td className="p-3 text-xs text-slate-600">{pedido.pagamentoConfirmadoEm ? new Date(pedido.pagamentoConfirmadoEm).toLocaleString('pt-BR') : 'não confirmado'}</td>
                      <td className="p-3 text-xs text-slate-600">{pedido.reservaExpiraEm ? new Date(pedido.reservaExpiraEm).toLocaleString('pt-BR') : 'sem reserva'}</td>
                      <td className="p-3"><div className="flex flex-wrap gap-2">
                        {podeEditar && pedido.status !== 'cancelado' && !pedido.pagamentoConfirmadoEm && <Botao variante="secundario" onClick={() => void confirmarPagamentoPedido(pedido)}>confirmar pagamento</Botao>}
                        {podeEditar && pedido.status !== 'cancelado' && <Botao variante="secundario" onClick={() => void cancelarPedido(pedido)}>cancelar</Botao>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : aba === 'objecoes' ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">objeções e orientações</h2>
              <p className="text-sm text-slate-500">gatilhos e respostas sugeridas; nenhuma delas autoriza desconto ou taxa inventada.</p>
            </div>
            {podeEditar && <Botao onClick={() => setObjecaoEditando({ id: '', categoria: '', gatilhos: [], orientacao: '', exemplo: '', ativo: true })}>nova objeção</Botao>}
          </div>
          {objecoes.length === 0 ? <Vazio titulo="biblioteca vazia" descricao="cadastre as objeções mais comuns da operação." /> : (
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
      ) : aba === 'conhecimento' ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">base de conhecimento</h2>
              <p className="text-sm text-slate-500">conteúdo aprovado que a IA pode consultar. não substitui ofertas, taxas ou canais oficiais.</p>
            </div>
            {podeEditar && <Botao onClick={() => setConhecimentoEditando({ id: '', titulo: '', conteudo: '', marca: null, tags: [], ativo: true })}>novo conteúdo</Botao>}
          </div>
          {conhecimentos.length === 0 ? <Vazio titulo="base vazia" descricao="cadastre orientações comerciais aprovadas." /> : (
            <div className="space-y-3">
              {conhecimentos.map((item) => (
                <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2"><BookOpen size={16} className="text-brand-600" /><h3 className="text-sm font-semibold text-slate-800">{item.titulo}</h3></div>
                    <div className="flex items-center gap-2"><BadgeEstado estado={item.ativo ? 'ativo' : 'inativo'} />{item.marca && <BadgeEstado estado={item.marca} />}</div>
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
              <p className="text-sm text-slate-500">contratação, atendimento, suporte e encaminhamento fora do território. a IA só usa canais ativos e com data de validação.</p>
            </div>
            {podeEditar && <Botao onClick={() => setCanalEditando({ marca: 'stone', tipo: 'encaminhamento', rotulo: '', ativo: false, contextos: [], prioridade: 100 })}>novo canal</Botao>}
          </div>
          <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">o 0800 326 0506 permanece inativo até confirmação administrativa; não é usado pela IA enquanto não for validado.</div>
          {canais.length === 0 ? <Vazio titulo="nenhum canal" descricao="cadastre os canais oficiais aprovados pela operação." /> : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">canal</th><th className="px-4 py-3">tipo / finalidade</th><th className="px-4 py-3">contato</th><th className="px-4 py-3">contextos</th><th className="px-4 py-3">status</th><th className="px-4 py-3" /></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {canais.map((canal) => (
                    <tr key={canal.id}>
                      <td className="px-4 py-3"><p className="font-medium text-slate-800">{canal.rotulo}</p><p className="text-xs text-slate-500">{canal.marca} · prioridade {canal.prioridade}</p></td>
                      <td className="px-4 py-3 text-slate-700">{canal.tipo}<p className="text-xs text-slate-500">{canal.finalidade ?? 'sem finalidade'}</p></td>
                      <td className="px-4 py-3 text-slate-700">{canal.telefone ?? '—'}{canal.url && <p className="max-w-56 truncate text-xs text-brand-700">{canal.url}</p>}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{canal.contextos.join(', ') || 'geral'}</td>
                      <td className="px-4 py-3"><BadgeEstado estado={canal.ativo ? 'ativo' : 'inativo'} /><p className="mt-1 text-[11px] text-slate-500">{canal.validado_em ? `validado em ${canal.validado_em}` : 'sem validação'}</p></td>
                      <td className="px-4 py-3 text-right">{podeEditar && <div className="flex justify-end gap-1"><Botao variante="texto" onClick={() => setCanalEditando(canal)}>editar</Botao><Botao variante="texto" onClick={() => void excluirCanal(canal)}>excluir</Botao></div>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-800">histórico de alterações</h3>
            {historicoCanais.length === 0 ? <p className="text-sm text-slate-500">nenhuma alteração registrada.</p> : (
              <div className="space-y-2">{historicoCanais.slice(0, 20).map((item) => <div key={item.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"><span className="font-medium text-slate-800">{item.acao}</span> · {new Date(item.criado_em).toLocaleString('pt-BR')} · canal {item.canal_id?.slice(0, 8) ?? 'removido'}</div>)}</div>
            )}
          </div>
        </section>
      )}

      <Modal aberto={modalVersoes} titulo={`versões de ${promptAtual?.nome ?? ''}`} descricao="ativação e restauração preservam o histórico" onFechar={() => setModalVersoes(false)} largura="max-w-4xl">
        <div className="mb-3 flex justify-end"><Botao variante="secundario" onClick={() => setComparar((valor) => !valor)}><GitCompareArrows size={15} /> {comparar ? 'ocultar comparação' : 'comparar com a ativa'}</Botao></div>
        <div className="space-y-3">
          {versoes.map((versao) => (
            <article key={versao.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><span className="text-sm font-semibold">v{versao.versao}</span> <span className="text-xs text-slate-500">{versao.ativo ? 'ativa' : 'rascunho/histórica'} · {new Date(versao.criado_em).toLocaleString('pt-BR')}</span></div>
                <div className="flex gap-2">
                  {!versao.ativo && <Botao variante="secundario" onClick={() => void ativarVersao(versao)}>ativar</Botao>}
                  {!versao.ativo && <Botao variante="secundario" onClick={() => void restaurarVersao(versao)}><RotateCcw size={14} /> restaurar</Botao>}
                </div>
              </div>
              {comparar && (
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  <pre className="max-h-40 overflow-auto rounded-lg bg-slate-50 p-2 text-[11px] whitespace-pre-wrap">{versao.conteudo}</pre>
                  <pre className="max-h-40 overflow-auto rounded-lg bg-brand-50 p-2 text-[11px] whitespace-pre-wrap">{promptAtual?.conteudo}</pre>
                </div>
              )}
            </article>
          ))}
        </div>
      </Modal>

      <Modal aberto={Boolean(condicaoEditando)} titulo="nova versão de condição" descricao="não altera versões anteriores nem vendas registradas" onFechar={() => setCondicaoEditando(null)} largura="max-w-3xl">
        {condicaoEditando && (
          <div className="grid gap-3 md:grid-cols-2">
            <Campo rotulo="fluxo"><select className={entrada} value={String(condicaoEditando.codigo)} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, codigo: e.target.value })}><option value="ton_convencional">Ton convencional</option><option value="ton_pronta_entrega">Ton pronta entrega</option></select></Campo>
            <Campo rotulo="produto"><select className={entrada} value={String(condicaoEditando.produtoId ?? '')} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, produtoId: e.target.value || null })}>{produtos.map((produto) => <option key={produto.id} value={produto.id}>{produto.nome}</option>)}</select></Campo>
            <Campo rotulo="valor de tabela"><input type="number" step="0.01" className={entrada} value={String(condicaoEditando.valorTabela ?? '')} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, valorTabela: e.target.value ? Number(e.target.value) : null })} /></Campo>
            <Campo rotulo="desconto (%)"><input type="number" step="0.01" className={entrada} value={Number(condicaoEditando.descontoPercentual ?? 0)} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, descontoPercentual: Number(e.target.value) })} /></Campo>
            <Campo rotulo="parcelas máximas"><input type="number" className={entrada} value={Number(condicaoEditando.parcelasMax ?? 12)} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, parcelasMax: Number(e.target.value) })} /></Campo>
            <Campo rotulo="vigência inicial"><input type="date" className={entrada} value={String(condicaoEditando.vigenciaInicio)} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, vigenciaInicio: e.target.value })} /></Campo>
            <Campo rotulo="link de contratação"><input className={entrada} value={String(condicaoEditando.linkContratacao ?? '')} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, linkContratacao: e.target.value || null })} /></Campo>
            <Campo rotulo="link de cartão"><input className={entrada} value={String(condicaoEditando.linkCartao ?? '')} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, linkCartao: e.target.value || null })} /></Campo>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(condicaoEditando.simulacao)} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, simulacao: e.target.checked })} /> simulação</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(condicaoEditando.publicada)} onChange={(e) => setCondicaoEditando({ ...condicaoEditando, publicada: e.target.checked })} /> publicar</label>
            <div className="flex justify-end gap-2 md:col-span-2"><Botao variante="secundario" onClick={() => setCondicaoEditando(null)}>cancelar</Botao><Botao onClick={() => void salvarCondicao()}>salvar versão</Botao></div>
          </div>
        )}
      </Modal>

      <Modal aberto={Boolean(objecaoEditando)} titulo="objeção" onFechar={() => setObjecaoEditando(null)}>
        {objecaoEditando && (
          <div className="space-y-4">
            <Campo rotulo="categoria"><input className={entrada} value={objecaoEditando.categoria} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, categoria: e.target.value })} /></Campo>
            <Campo rotulo="gatilhos" dica="separe por vírgula"><input className={entrada} value={objecaoEditando.gatilhos.join(', ')} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, gatilhos: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) })} /></Campo>
            <Campo rotulo="orientação"><textarea className={`${entrada} min-h-32`} value={objecaoEditando.orientacao} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, orientacao: e.target.value })} /></Campo>
            <Campo rotulo="exemplo"><textarea className={`${entrada} min-h-24`} value={objecaoEditando.exemplo ?? ''} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, exemplo: e.target.value })} /></Campo>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={objecaoEditando.ativo} onChange={(e) => setObjecaoEditando({ ...objecaoEditando, ativo: e.target.checked })} /> ativa</label>
            <div className="flex justify-end gap-2"><Botao variante="secundario" onClick={() => setObjecaoEditando(null)}>cancelar</Botao><Botao onClick={() => void salvarObjecao()}>salvar</Botao></div>
          </div>
        )}
      </Modal>

      <Modal aberto={Boolean(conhecimentoEditando)} titulo="conteúdo da base" onFechar={() => setConhecimentoEditando(null)}>
        {conhecimentoEditando && (
          <div className="space-y-4">
            <Campo rotulo="título"><input className={entrada} value={conhecimentoEditando.titulo} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, titulo: e.target.value })} /></Campo>
            <Campo rotulo="conteúdo"><textarea className={`${entrada} min-h-44`} value={conhecimentoEditando.conteudo} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, conteudo: e.target.value })} /></Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="marca"><select className={entrada} value={conhecimentoEditando.marca ?? ''} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, marca: (e.target.value || null) as 'ton' | 'stone' | null })}><option value="">geral</option><option value="ton">ton</option><option value="stone">stone</option></select></Campo>
              <Campo rotulo="tags" dica="separe por vírgula"><input className={entrada} value={conhecimentoEditando.tags.join(', ')} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, tags: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) })} /></Campo>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={conhecimentoEditando.ativo} onChange={(e) => setConhecimentoEditando({ ...conhecimentoEditando, ativo: e.target.checked })} /> ativo</label>
            <div className="flex justify-end gap-2"><Botao variante="secundario" onClick={() => setConhecimentoEditando(null)}>cancelar</Botao><Botao onClick={() => void salvarConhecimento()}>salvar</Botao></div>
          </div>
        )}
      </Modal>

      <Modal aberto={Boolean(canalEditando)} titulo="canal oficial" descricao="ativar exige contato e data de validação. toda alteração fica auditada." onFechar={() => setCanalEditando(null)}>
        {canalEditando && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="marca"><select className={entrada} value={canalEditando.marca ?? 'stone'} onChange={(e) => setCanalEditando({ ...canalEditando, marca: e.target.value as 'ton' | 'stone' })}><option value="ton">ton</option><option value="stone">stone</option></select></Campo>
            <Campo rotulo="tipo"><select className={entrada} value={canalEditando.tipo ?? 'encaminhamento'} onChange={(e) => setCanalEditando({ ...canalEditando, tipo: e.target.value })}>{['contratacao', 'atendimento', 'suporte', 'cancelamento', 'relacionamento', 'recrutamento', 'backoffice', 'encaminhamento'].map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}</select></Campo>
            <Campo rotulo="nome do canal"><input className={entrada} value={canalEditando.rotulo ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, rotulo: e.target.value })} /></Campo>
            <Campo rotulo="finalidade"><input className={entrada} value={canalEditando.finalidade ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, finalidade: e.target.value })} placeholder="ex.: encaminhamento fora do território" /></Campo>
            <Campo rotulo="telefone / WhatsApp"><input className={entrada} value={canalEditando.telefone ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, telefone: e.target.value })} /></Campo>
            <Campo rotulo="URL"><input className={entrada} value={canalEditando.url ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, url: e.target.value })} /></Campo>
            <Campo rotulo="validado em"><input type="date" className={entrada} value={canalEditando.validado_em ?? ''} onChange={(e) => setCanalEditando({ ...canalEditando, validado_em: e.target.value || null })} /></Campo>
            <Campo rotulo="prioridade"><input type="number" className={entrada} value={canalEditando.prioridade ?? 100} onChange={(e) => setCanalEditando({ ...canalEditando, prioridade: Number(e.target.value) })} /></Campo>
            <Campo rotulo="contextos" dica="separe por vírgula: contratacao, atendimento, suporte, fora_territorio"><input className={entrada} value={(canalEditando.contextos ?? []).join(', ')} onChange={(e) => setCanalEditando({ ...canalEditando, contextos: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) })} /></Campo>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={Boolean(canalEditando.ativo)} onChange={(e) => setCanalEditando({ ...canalEditando, ativo: e.target.checked })} /> ativo e utilizável pela IA</label>
            <div className="flex justify-end gap-2 sm:col-span-2"><Botao variante="secundario" onClick={() => setCanalEditando(null)}>cancelar</Botao><Botao onClick={() => void salvarCanal()}>salvar canal</Botao></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
