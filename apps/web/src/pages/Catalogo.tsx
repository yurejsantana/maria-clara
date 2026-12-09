import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  Clock3,
  History,
  ImageOff,
  Pencil,
  Plus,
  Star,
  Ticket,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';
import { Alerta, BadgeEstado, Botao, Campo, entrada, Modal, Vazio } from '../components/ui';

interface Oferta {
  id: string;
  produtoId: string;
  produtoNome: string;
  valorTabela: string;
  descontoPercentual: string;
  valorFinal: string;
  parcelasMax: number;
  linkContratacao: string | null;
  cupom: string | null;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  estado: string;
}

interface Produto {
  id: string;
  codigo: string;
  marca: string;
  nome: string;
  descricao: string | null;
  caracteristicas: string[];
  beneficios: string[];
  prioridade: number;
  ativo: boolean;
  ofertas: Oferta[];
  midias: Midia[];
}

interface Midia {
  id: string;
  url: string | null;
  textoAlt: string | null;
}

interface Cupom {
  id: string;
  ofertaId: string;
  codigo: string;
  tipo: string;
  valor: string;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  limiteUsos: number | null;
  usos: number;
  estado: string;
  descricao: string | null;
}

interface RegistroHistorico {
  id: string;
  acao: string;
  entidade: string;
  entidadeId: string | null;
  autor: string | null;
  criadoEm: string;
}

type Aba = 'produtos' | 'ofertas' | 'cupons' | 'historico';

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dataCurta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
const dataHora = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function valor(valorNumerico: string | number | null | undefined): string {
  return valorNumerico === null || valorNumerico === undefined ? '—' : moeda.format(Number(valorNumerico));
}

function textoLinhas(lista: string[]): string {
  return lista.join('\n');
}

function linhasTexto(texto: string): string[] {
  return texto.split('\n').map((linha) => linha.trim()).filter(Boolean);
}

const produtoInicial = {
  codigo: '',
  marca: 'ton',
  nome: '',
  descricao: '',
  caracteristicas: '',
  beneficios: '',
  prioridade: 100,
  ativo: true,
};

const ofertaInicial = {
  produtoId: '',
  valorTabela: 0,
  descontoPercentual: 0,
  parcelasMax: 12,
  linkContratacao: '',
  vigenciaInicio: '',
  vigenciaFim: '',
};

const cupomInicial = {
  ofertaId: '',
  codigo: '',
  tipo: 'percentual',
  valor: 0,
  vigenciaInicio: '',
  vigenciaFim: '',
  limiteUsos: '',
  descricao: '',
};

export function Catalogo() {
  const { perfil, token } = useAuth();
  const podeEditar = perfil?.papel === 'admin';

  const [aba, setAba] = useState<Aba>('produtos');
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [cupons, setCupons] = useState<Cupom[]>([]);
  const [historico, setHistorico] = useState<RegistroHistorico[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [produtoEditando, setProdutoEditando] = useState<Produto | null>(null);
  const [modalProduto, setModalProduto] = useState(false);
  const [formProduto, setFormProduto] = useState(produtoInicial);
  const [midias, setMidias] = useState<Midia[]>([]);
  const [salvando, setSalvando] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);

  const [ofertaEditando, setOfertaEditando] = useState<Oferta | null>(null);
  const [modalOferta, setModalOferta] = useState(false);
  const [formOferta, setFormOferta] = useState(ofertaInicial);
  const [versoes, setVersoes] = useState<{ id: string; versao: number; valorFinal: string; criadaEm: string }[]>([]);
  const [mostrarVersoes, setMostrarVersoes] = useState(false);

  const [cupomEditando, setCupomEditando] = useState<Cupom | null>(null);
  const [modalCupom, setModalCupom] = useState(false);
  const [formCupom, setFormCupom] = useState(cupomInicial);

  const ofertas = useMemo(() => produtos.flatMap((produto) => produto.ofertas), [produtos]);

  async function carregar() {
    try {
      const [respostaProdutos, respostaCupons] = await Promise.all([
        api<{ produtos: Produto[] }>('/api/v1/produtos', { token }),
        api<{ cupons: Cupom[] }>('/api/v1/cupons', { token }),
      ]);
      setProdutos(respostaProdutos.produtos);
      setCupons(respostaCupons.cupons);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar o catálogo');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, [token]);

  useEffect(() => {
    if (aba !== 'historico') return;
    api<{ registros: RegistroHistorico[] }>('/api/v1/historico-comercial?limite=80', { token })
      .then((resposta) => setHistorico(resposta.registros))
      .catch((falha) => setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar o histórico'));
  }, [aba, token]);

  function notificar(mensagem: string) {
    setAviso(mensagem);
    setErro(null);
    window.setTimeout(() => setAviso(null), 3500);
  }

  async function abrirProduto(produto?: Produto) {
    setProdutoEditando(produto ?? null);
    setModalProduto(true);
    setFormProduto(
      produto
        ? {
            codigo: produto.codigo,
            marca: produto.marca,
            nome: produto.nome,
            descricao: produto.descricao ?? '',
            caracteristicas: textoLinhas(produto.caracteristicas),
            beneficios: textoLinhas(produto.beneficios),
            prioridade: produto.prioridade,
            ativo: produto.ativo,
          }
        : produtoInicial,
    );
    setMidias([]);
    if (produto) {
      const resposta = await api<{ midias: Midia[] }>(`/api/v1/produtos/${produto.id}`, { token });
      setMidias(resposta.midias);
    }
  }

  async function salvarProduto(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setErro(null);
    const corpo = {
      codigo: formProduto.codigo,
      marca: formProduto.marca,
      nome: formProduto.nome,
      descricao: formProduto.descricao || null,
      caracteristicas: linhasTexto(formProduto.caracteristicas),
      beneficios: linhasTexto(formProduto.beneficios),
      prioridade: Number(formProduto.prioridade),
      ativo: formProduto.ativo,
    };

    try {
      if (produtoEditando) {
        await api(`/api/v1/produtos/${produtoEditando.id}`, { metodo: 'PUT', corpo, token });
      } else {
        await api('/api/v1/produtos', { metodo: 'POST', corpo, token });
      }
      setModalProduto(false);
      notificar('produto salvo');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar produto');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarProduto(produto: Produto) {
    try {
      await api(`/api/v1/produtos/${produto.id}/ativo`, {
        metodo: 'PATCH',
        corpo: { ativo: !produto.ativo },
        token,
      });
      notificar(produto.ativo ? 'produto desativado' : 'produto ativado');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao atualizar produto');
    }
  }

  async function enviarFoto(evento: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    if (!arquivo || !produtoEditando) return;
    const formulario = new FormData();
    formulario.append('file', arquivo);

    try {
      const resposta = await api<{ midia: Midia }>(`/api/v1/produtos/${produtoEditando.id}/midias`, {
        metodo: 'POST',
        formulario,
        token,
      });
      setMidias((atual) => [...atual, resposta.midia]);
      notificar('foto adicionada');
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao enviar foto');
    } finally {
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  }

  async function removerFoto(midia: Midia) {
    if (!produtoEditando) return;
    try {
      await api(`/api/v1/produtos/${produtoEditando.id}/midias/${midia.id}`, { metodo: 'DELETE', token });
      setMidias((atual) => atual.filter((item) => item.id !== midia.id));
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao remover foto');
    }
  }

  function abrirOferta(produtoId: string, oferta?: Oferta) {
    setOfertaEditando(oferta ?? null);
    setModalOferta(true);
    setFormOferta(
      oferta
        ? {
            produtoId: oferta.produtoId,
            valorTabela: Number(oferta.valorTabela),
            descontoPercentual: Number(oferta.descontoPercentual),
            parcelasMax: oferta.parcelasMax,
            linkContratacao: oferta.linkContratacao ?? '',
            vigenciaInicio: oferta.vigenciaInicio ?? '',
            vigenciaFim: oferta.vigenciaFim ?? '',
          }
        : { ...ofertaInicial, produtoId },
    );
  }

  async function salvarOferta(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setErro(null);
    const corpo = {
      produtoId: formOferta.produtoId,
      valorTabela: Number(formOferta.valorTabela),
      descontoPercentual: Number(formOferta.descontoPercentual),
      parcelasMax: Number(formOferta.parcelasMax),
      linkContratacao: formOferta.linkContratacao || null,
      vigenciaInicio: formOferta.vigenciaInicio || null,
      vigenciaFim: formOferta.vigenciaFim || null,
    };

    try {
      if (ofertaEditando) {
        await api(`/api/v1/ofertas/${ofertaEditando.id}`, { metodo: 'PUT', corpo, token });
      } else {
        await api('/api/v1/ofertas', { metodo: 'POST', corpo, token });
      }
      setModalOferta(false);
      notificar('oferta salva');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar oferta');
    } finally {
      setSalvando(false);
    }
  }

  async function mudarEstadoOferta(oferta: Oferta, estado: string) {
    try {
      await api(`/api/v1/ofertas/${oferta.id}/estado`, { metodo: 'PATCH', corpo: { estado }, token });
      notificar(`oferta ${estado}`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao alterar estado');
    }
  }

  async function verVersoes(oferta: Oferta) {
    try {
      const resposta = await api<{ versoes: { id: string; versao: number; valorFinal: string; criadaEm: string }[] }>(
        `/api/v1/ofertas/${oferta.id}/versoes`,
        { token },
      );
      setVersoes(resposta.versoes);
      setOfertaEditando(oferta);
      setMostrarVersoes(true);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar versões');
    }
  }

  function abrirCupom(cupom?: Cupom) {
    setCupomEditando(cupom ?? null);
    setModalCupom(true);
    setFormCupom(
      cupom
        ? {
            ofertaId: cupom.ofertaId,
            codigo: cupom.codigo,
            tipo: cupom.tipo,
            valor: Number(cupom.valor),
            vigenciaInicio: cupom.vigenciaInicio ?? '',
            vigenciaFim: cupom.vigenciaFim ?? '',
            limiteUsos: cupom.limiteUsos ? String(cupom.limiteUsos) : '',
            descricao: cupom.descricao ?? '',
          }
        : { ...cupomInicial, ofertaId: ofertas[0]?.id ?? '' },
    );
  }

  async function salvarCupom(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setErro(null);
    const corpo = {
      ofertaId: formCupom.ofertaId,
      codigo: formCupom.codigo,
      tipo: formCupom.tipo,
      valor: Number(formCupom.valor),
      vigenciaInicio: formCupom.vigenciaInicio || null,
      vigenciaFim: formCupom.vigenciaFim || null,
      limiteUsos: formCupom.limiteUsos ? Number(formCupom.limiteUsos) : null,
      descricao: formCupom.descricao || null,
    };

    try {
      if (cupomEditando) {
        await api(`/api/v1/cupons/${cupomEditando.id}`, { metodo: 'PUT', corpo, token });
      } else {
        await api('/api/v1/cupons', { metodo: 'POST', corpo, token });
      }
      setModalCupom(false);
      notificar('cupom salvo');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar cupom');
    } finally {
      setSalvando(false);
    }
  }

  async function mudarEstadoCupom(cupom: Cupom, estado: string) {
    try {
      await api(`/api/v1/cupons/${cupom.id}/estado`, { metodo: 'PATCH', corpo: { estado }, token });
      notificar(`cupom ${estado}`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao alterar cupom');
    }
  }

  if (carregando) {
    return <p className="text-sm text-slate-500">carregando catálogo...</p>;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">catálogo comercial</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              produtos, fotos, preços, cupons e links de contratação. ofertas e taxas só entram no
              atendimento depois de publicadas; rascunhos servem para simulação.
            </p>
          </div>
          {podeEditar && (
            <div className="flex flex-wrap gap-2">
              {aba === 'produtos' && (
                <Botao onClick={() => void abrirProduto()}><Plus size={15} /> novo produto</Botao>
              )}
              {aba === 'ofertas' && (
                <Botao onClick={() => abrirOferta(produtos[0]?.id ?? '')}><Plus size={15} /> nova oferta</Botao>
              )}
              {aba === 'cupons' && (
                <Botao onClick={() => abrirCupom()} disabled={ofertas.length === 0}>
                  <Plus size={15} /> novo cupom
                </Botao>
              )}
            </div>
          )}
        </div>

        <nav className="mt-4 flex flex-wrap gap-1 border-t border-slate-100 pt-3">
          {([
            ['produtos', 'produtos', BookOpen],
            ['ofertas', 'ofertas', Ticket],
            ['cupons', 'cupons', Star],
            ['historico', 'histórico', History],
          ] as [Aba, string, typeof BookOpen][]).map(([chave, rotulo, Icone]) => (
            <button
              key={chave}
              type="button"
              onClick={() => { setAba(chave); setErro(null); }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition ${
                aba === chave ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              <Icone size={15} /> {rotulo}
            </button>
          ))}
        </nav>

        {erro && <div className="mt-4"><Alerta>{erro}</Alerta></div>}
        {aviso && <div className="mt-4"><Alerta tipo="sucesso"><Check size={14} className="mr-1 inline" />{aviso}</Alerta></div>}
      </section>

      {aba === 'produtos' && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {produtos.map((produto) => {
            const principal = [...produto.ofertas].sort((a, b) => Number(a.valorFinal) - Number(b.valorFinal))[0];
            return (
              <article key={produto.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex h-36 items-center justify-center bg-slate-50">
                  {produto.midias?.[0]?.url ? (
                    <img src={produto.midias[0].url} alt={produto.nome} className="h-full w-full object-contain" />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-300">
                      <ImageOff size={28} />
                      <span className="text-xs">sem foto</span>
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-slate-400">{produto.marca}</p>
                      <h3 className="text-sm font-semibold text-slate-900">{produto.nome}</h3>
                    </div>
                    <BadgeEstado estado={produto.ativo ? 'ativo' : 'inativo'} />
                  </div>
                  {produto.descricao && <p className="line-clamp-2 text-xs text-slate-500">{produto.descricao}</p>}
                  <div className="mt-auto flex items-center justify-between pt-2">
                    <div>
                      <p className="text-xs text-slate-400">prioridade {produto.prioridade}</p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {principal ? valor(principal.valorFinal) : 'sem oferta'}
                        </p>
                        {principal && <BadgeEstado estado={principal.estado} />}
                      </div>
                    </div>
                    {produto.prioridade === 1 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">
                        <Star size={12} /> principal
                      </span>
                    )}
                  </div>
                  {podeEditar && (
                    <div className="mt-2 flex gap-2 border-t border-slate-100 pt-3">
                      <Botao variante="secundario" onClick={() => void abrirProduto(produto)}>
                        <Pencil size={14} /> editar
                      </Botao>
                      <Botao variante={produto.ativo ? 'perigo' : 'secundario'} onClick={() => void alternarProduto(produto)}>
                        {produto.ativo ? 'desativar' : 'ativar'}
                      </Botao>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          {produtos.length === 0 && (
            <div className="sm:col-span-2 xl:col-span-3">
              <Vazio titulo="nenhum produto cadastrado" descricao="cadastre o primeiro produto para montar ofertas." />
            </div>
          )}
        </div>
      )}

      {aba === 'ofertas' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">produto</th>
                  <th className="px-4 py-2.5 font-medium">tabela</th>
                  <th className="px-4 py-2.5 font-medium">desconto</th>
                  <th className="px-4 py-2.5 font-medium">final</th>
                  <th className="px-4 py-2.5 font-medium">vigência</th>
                  <th className="px-4 py-2.5 font-medium">estado</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ofertas.map((oferta) => (
                  <tr key={oferta.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{oferta.produtoNome}</p>
                      <p className="text-xs text-slate-400">{oferta.parcelasMax}x · {oferta.linkContratacao ? 'link ok' : 'sem link'}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{valor(oferta.valorTabela)}</td>
                    <td className="px-4 py-3 text-slate-600">{Number(oferta.descontoPercentual).toFixed(2)}%</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{valor(oferta.valorFinal)}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {oferta.vigenciaInicio ? dataCurta.format(new Date(`${oferta.vigenciaInicio}T12:00:00`)) : '—'}
                      {oferta.vigenciaFim ? ` até ${dataCurta.format(new Date(`${oferta.vigenciaFim}T12:00:00`))}` : ''}
                    </td>
                    <td className="px-4 py-3"><BadgeEstado estado={oferta.estado} /></td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Botao variante="texto" onClick={() => void verVersoes(oferta)}>
                          <Clock3 size={14} /> versões
                        </Botao>
                        {podeEditar && (
                          <>
                            <Botao variante="texto" onClick={() => abrirOferta(oferta.produtoId, oferta)}>
                              <Pencil size={14} /> editar
                            </Botao>
                            {oferta.estado !== 'publicado' && (
                              <Botao variante="texto" onClick={() => void mudarEstadoOferta(oferta, 'publicado')}>
                                publicar
                              </Botao>
                            )}
                            {oferta.estado === 'publicado' && (
                              <Botao variante="texto" onClick={() => void mudarEstadoOferta(oferta, 'inativo')}>
                                inativar
                              </Botao>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ofertas.length === 0 && (
            <div className="p-5">
              <Vazio titulo="nenhuma oferta" descricao="crie uma oferta a partir de um produto do catálogo." />
            </div>
          )}
        </section>
      )}

      {aba === 'cupons' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">código</th>
                  <th className="px-4 py-2.5 font-medium">oferta</th>
                  <th className="px-4 py-2.5 font-medium">desconto</th>
                  <th className="px-4 py-2.5 font-medium">usos</th>
                  <th className="px-4 py-2.5 font-medium">estado</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cupons.map((cupom) => {
                  const oferta = ofertas.find((item) => item.id === cupom.ofertaId);
                  return (
                    <tr key={cupom.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-800">{cupom.codigo}</td>
                      <td className="px-4 py-3 text-slate-600">{oferta?.produtoNome ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {cupom.tipo === 'percentual' ? `${Number(cupom.valor).toFixed(2)}%` : valor(cupom.valor)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{cupom.usos}{cupom.limiteUsos ? ` / ${cupom.limiteUsos}` : ''}</td>
                      <td className="px-4 py-3"><BadgeEstado estado={cupom.estado} /></td>
                      <td className="px-4 py-3 text-right">
                        {podeEditar && (
                          <div className="flex justify-end gap-1.5">
                            <Botao variante="texto" onClick={() => abrirCupom(cupom)}><Pencil size={14} /> editar</Botao>
                            <Botao
                              variante="texto"
                              onClick={() => void mudarEstadoCupom(cupom, cupom.estado === 'publicado' ? 'inativo' : 'publicado')}
                            >
                              {cupom.estado === 'publicado' ? 'inativar' : 'publicar'}
                            </Botao>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {cupons.length === 0 && (
            <div className="p-5">
              <Vazio titulo="nenhum cupom" descricao="cupons ficam vinculados a uma oferta e podem ter vigência e limite de usos." />
            </div>
          )}
        </section>
      )}

      {aba === 'historico' && (
        <section className="rounded-2xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100">
            {historico.map((registro) => (
              <li key={registro.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-800">{registro.acao.replaceAll('.', ' · ')}</p>
                  <p className="text-xs text-slate-500">{registro.entidade} · {registro.autor ?? 'sistema'}</p>
                </div>
                <span className="text-xs text-slate-400">{dataHora.format(new Date(registro.criadoEm))}</span>
              </li>
            ))}
          </ul>
          {historico.length === 0 && (
            <div className="p-5"><Vazio titulo="sem alterações registradas" descricao="cada mudança comercial aparece aqui com autor e data." /></div>
          )}
        </section>
      )}

      <Modal
        aberto={modalProduto}
        titulo={produtoEditando ? 'editar produto' : 'novo produto'}
        descricao="fotos, características e prioridade comercial"
        onFechar={() => setModalProduto(false)}
      >
        <form onSubmit={salvarProduto} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="nome">
              <input className={entrada} value={formProduto.nome} onChange={(e) => setFormProduto({ ...formProduto, nome: e.target.value })} required />
            </Campo>
            <Campo rotulo="código" dica="letras minúsculas, números e _">
              <input className={entrada} value={formProduto.codigo} onChange={(e) => setFormProduto({ ...formProduto, codigo: e.target.value })} required />
            </Campo>
            <Campo rotulo="marca">
              <select className={entrada} value={formProduto.marca} onChange={(e) => setFormProduto({ ...formProduto, marca: e.target.value })}>
                <option value="ton">Ton</option>
                <option value="stone">Stone</option>
              </select>
            </Campo>
            <Campo rotulo="prioridade" dica="menor número aparece primeiro; 1 é o principal">
              <input type="number" min={1} max={999} className={entrada} value={formProduto.prioridade} onChange={(e) => setFormProduto({ ...formProduto, prioridade: Number(e.target.value) })} />
            </Campo>
          </div>
          <Campo rotulo="descrição">
            <textarea className={entrada} rows={3} value={formProduto.descricao} onChange={(e) => setFormProduto({ ...formProduto, descricao: e.target.value })} />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="características" dica="uma por linha">
              <textarea className={entrada} rows={4} value={formProduto.caracteristicas} onChange={(e) => setFormProduto({ ...formProduto, caracteristicas: e.target.value })} />
            </Campo>
            <Campo rotulo="benefícios" dica="uma por linha">
              <textarea className={entrada} rows={4} value={formProduto.beneficios} onChange={(e) => setFormProduto({ ...formProduto, beneficios: e.target.value })} />
            </Campo>
          </div>

          {produtoEditando && (
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-700">fotos do produto</p>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  <Camera size={15} /> enviar foto
                  <input ref={arquivoRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => void enviarFoto(e)} />
                </label>
              </div>
              <div className="mt-3 flex flex-wrap gap-3">
                {midias.map((midia) => (
                  <div key={midia.id} className="group relative h-24 w-24 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    {midia.url && <img src={midia.url} alt={midia.textoAlt ?? ''} className="h-full w-full object-cover" />}
                    <button
                      type="button"
                      onClick={() => void removerFoto(midia)}
                      className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-red-600 opacity-0 transition group-hover:opacity-100"
                      aria-label="Remover foto"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                {midias.length === 0 && <p className="text-xs text-slate-400">nenhuma foto enviada. o armazenamento é local e pode migrar para o Supabase Storage.</p>}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={formProduto.ativo} onChange={(e) => setFormProduto({ ...formProduto, ativo: e.target.checked })} />
            produto ativo no catálogo
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Botao variante="secundario" onClick={() => setModalProduto(false)}>cancelar</Botao>
            <Botao tipo="submit" disabled={salvando}>{salvando ? 'salvando...' : 'salvar produto'}</Botao>
          </div>
        </form>
      </Modal>

      <Modal
        aberto={modalOferta}
        titulo={ofertaEditando ? 'editar oferta' : 'nova oferta'}
        descricao="preço, desconto, parcelamento e link de contratação"
        onFechar={() => setModalOferta(false)}
      >
        <form onSubmit={salvarOferta} className="space-y-4">
          <Campo rotulo="produto">
            <select className={entrada} value={formOferta.produtoId} onChange={(e) => setFormOferta({ ...formOferta, produtoId: e.target.value })} required>
              <option value="">selecione</option>
              {produtos.map((produto) => <option key={produto.id} value={produto.id}>{produto.nome}</option>)}
            </select>
          </Campo>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo rotulo="valor de tabela">
              <input type="number" step="0.01" min={0} className={entrada} value={formOferta.valorTabela} onChange={(e) => setFormOferta({ ...formOferta, valorTabela: Number(e.target.value) })} required />
            </Campo>
            <Campo rotulo="desconto %">
              <input type="number" step="0.01" min={0} max={100} className={entrada} value={formOferta.descontoPercentual} onChange={(e) => setFormOferta({ ...formOferta, descontoPercentual: Number(e.target.value) })} />
            </Campo>
            <Campo rotulo="parcelas máximas">
              <input type="number" min={1} max={24} className={entrada} value={formOferta.parcelasMax} onChange={(e) => setFormOferta({ ...formOferta, parcelasMax: Number(e.target.value) })} />
            </Campo>
          </div>
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
            valor final calculado: <strong className="text-slate-900">{valor(formOferta.valorTabela * (1 - formOferta.descontoPercentual / 100))}</strong>
          </p>
          <Campo rotulo="link de contratação" dica="obrigatório para publicar">
            <input type="url" className={entrada} placeholder="https://" value={formOferta.linkContratacao} onChange={(e) => setFormOferta({ ...formOferta, linkContratacao: e.target.value })} />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="vigência inicial">
              <input type="date" className={entrada} value={formOferta.vigenciaInicio} onChange={(e) => setFormOferta({ ...formOferta, vigenciaInicio: e.target.value })} />
            </Campo>
            <Campo rotulo="vigência final">
              <input type="date" className={entrada} value={formOferta.vigenciaFim} onChange={(e) => setFormOferta({ ...formOferta, vigenciaFim: e.target.value })} />
            </Campo>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Botao variante="secundario" onClick={() => setModalOferta(false)}>cancelar</Botao>
            <Botao tipo="submit" disabled={salvando}>{salvando ? 'salvando...' : 'salvar oferta'}</Botao>
          </div>
        </form>
      </Modal>

      <Modal
        aberto={mostrarVersoes}
        titulo="versões congeladas"
        descricao="cada publicação gera um retrato imutável das condições apresentadas"
        onFechar={() => setMostrarVersoes(false)}
        largura="max-w-lg"
      >
        <ul className="divide-y divide-slate-100">
          {versoes.map((versao) => (
            <li key={versao.id} className="flex items-center justify-between py-3 text-sm">
              <div>
                <p className="font-medium text-slate-800">versão {versao.versao}</p>
                <p className="text-xs text-slate-500">{dataHora.format(new Date(versao.criadaEm))}</p>
              </div>
              <span className="font-semibold text-slate-900">{valor(versao.valorFinal)}</span>
            </li>
          ))}
        </ul>
        {versoes.length === 0 && <p className="text-sm text-slate-500">nenhuma versão publicada ainda.</p>}
      </Modal>

      <Modal
        aberto={modalCupom}
        titulo={cupomEditando ? 'editar cupom' : 'novo cupom'}
        descricao="desconto percentual ou valor fixo, com vigência e limite de usos"
        onFechar={() => setModalCupom(false)}
        largura="max-w-lg"
      >
        <form onSubmit={salvarCupom} className="space-y-4">
          <Campo rotulo="oferta">
            <select className={entrada} value={formCupom.ofertaId} onChange={(e) => setFormCupom({ ...formCupom, ofertaId: e.target.value })} required>
              <option value="">selecione</option>
              {ofertas.map((oferta) => <option key={oferta.id} value={oferta.id}>{oferta.produtoNome} · {valor(oferta.valorFinal)}</option>)}
            </select>
          </Campo>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo rotulo="código">
              <input className={`${entrada} font-mono`} value={formCupom.codigo} onChange={(e) => setFormCupom({ ...formCupom, codigo: e.target.value.toUpperCase() })} required />
            </Campo>
            <Campo rotulo="tipo">
              <select className={entrada} value={formCupom.tipo} onChange={(e) => setFormCupom({ ...formCupom, tipo: e.target.value })}>
                <option value="percentual">percentual</option>
                <option value="valor_fixo">valor fixo</option>
              </select>
            </Campo>
            <Campo rotulo="valor">
              <input type="number" step="0.01" min={0} className={entrada} value={formCupom.valor} onChange={(e) => setFormCupom({ ...formCupom, valor: Number(e.target.value) })} required />
            </Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo rotulo="início">
              <input type="date" className={entrada} value={formCupom.vigenciaInicio} onChange={(e) => setFormCupom({ ...formCupom, vigenciaInicio: e.target.value })} />
            </Campo>
            <Campo rotulo="fim">
              <input type="date" className={entrada} value={formCupom.vigenciaFim} onChange={(e) => setFormCupom({ ...formCupom, vigenciaFim: e.target.value })} />
            </Campo>
            <Campo rotulo="limite de usos">
              <input type="number" min={1} className={entrada} value={formCupom.limiteUsos} onChange={(e) => setFormCupom({ ...formCupom, limiteUsos: e.target.value })} />
            </Campo>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Botao variante="secundario" onClick={() => setModalCupom(false)}>cancelar</Botao>
            <Botao tipo="submit" disabled={salvando}>{salvando ? 'salvando...' : 'salvar cupom'}</Botao>
          </div>
        </form>
      </Modal>
    </div>
  );
}
