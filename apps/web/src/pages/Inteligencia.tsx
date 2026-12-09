import { useEffect, useMemo, useState } from 'react';
import { BookOpen, GitCompareArrows, RotateCcw, Save, Sparkles } from 'lucide-react';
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
interface Conhecimento {
  id: string; titulo: string; conteudo: string; marca: 'ton' | 'stone' | null; tags: string[]; ativo: boolean;
}

const ABAS = ['prompts', 'objecoes', 'conhecimento'] as const;
type Aba = (typeof ABAS)[number];

export function Inteligencia() {
  const { perfil, token } = useAuth();
  const podeEditar = perfil?.papel === 'admin' || perfil?.papel === 'gestor';
  const [aba, setAba] = useState<Aba>('prompts');
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [objecoes, setObjecoes] = useState<Objecao[]>([]);
  const [conhecimentos, setConhecimentos] = useState<Conhecimento[]>([]);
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

  async function carregar() {
    setCarregando(true);
    try {
      const [p, o, c] = await Promise.all([
        api<{ prompts: Prompt[] }>('/api/v1/ia/prompts', { token }),
        api<{ objecoes: Objecao[] }>('/api/v1/ia/objecoes', { token }),
        api<{ conhecimentos: Conhecimento[] }>('/api/v1/ia/conhecimento', { token }),
      ]);
      setPrompts(p.prompts);
      setObjecoes(o.objecoes);
      setConhecimentos(c.conhecimentos);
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
            {item === 'prompts' ? 'prompts e personalidade' : item === 'objecoes' ? 'objeções' : 'base de conhecimento'}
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
      ) : (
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
    </div>
  );
}
