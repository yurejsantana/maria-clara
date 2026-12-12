import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  Clock3,
  History,
  ImageOff,
  Link2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Ticket,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';
import { formatarDataCurta } from '../lib/datas';
import { Alerta, BadgeEstado, Botao, Campo, entrada, Modal, Vazio } from '../components/ui';

interface GarantiaProduto {
  autorizada: boolean;
  prazo: string | null;
  descricao: string | null;
  condicoes: string | null;
}

interface Midia {
  id: string;
  url: string | null;
  textoAlt: string | null;
  tipo?: string;
}

interface CondicaoCatalogo {
  id: string;
  produtoId: string;
  modalidade: 'ton_convencional' | 'ton_pronta_entrega' | 'stone_pre_venda' | 'outra';
  rotuloModalidade: string | null;
  referenciaCondicaoId: string | null;
  compartilharLink: boolean;
  valorTabela: number | null;
  tipoDesconto: 'percentual' | 'nominal';
  descontoPercentual: number;
  descontoValor: number;
  valorFinal: number | null;
  parcelasMax: number;
  condicoesParcelamento: string | null;
  valorParcela: number | null;
  jurosPercentual: number;
  freteGratis: boolean;
  freteValor: number;
  condicoesEntrega: string | null;
  prazoMinDias: number | null;
  prazoMaxDias: number | null;
  linkContratacao: string | null;
  linkContratacaoEfetivo: string | null;
  linkCartao: string | null;
  linkCartaoEfetivo: string | null;
  cupom: string | null;
  pixChaveMascarada: string | null;
  pixBeneficiario: string | null;
  territorio: string[];
  simulacao: boolean;
  estado: 'rascunho' | 'publicado' | 'inativo';
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  versaoAtual: number;
  origemMigracao: string | null;
}

interface VersaoCondicao {
  id: string;
  condicaoId: string;
  modalidade: string;
  versao: number;
  estado: string;
  valorFinal: number | null;
  motivo: string | null;
  autor: string | null;
  criadaEm: string;
}

interface Cupom {
  id: string;
  ofertaId: string | null;
  produtoId: string | null;
  condicaoId: string | null;
  codigo: string;
  tipo: 'percentual' | 'valor_fixo';
  valor: string;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  limiteUsos: number | null;
  usos: number;
  estado: string;
  descricao: string | null;
}

interface CampoDivergente {
  campo: string;
  valorOferta?: unknown;
  valorV3?: unknown;
  oferta?: unknown;
  v3?: unknown;
}

interface ConflitoCatalogo {
  id: string;
  produtoId: string;
  produtoNome: string | null;
  produtoCodigo: string | null;
  modalidade: string;
  camposDivergentes: CampoDivergente[];
  snapshotOferta: Record<string, unknown>;
  snapshotV3: Record<string, unknown>;
  status: 'pendente' | 'resolvido';
  origemEscolhida: string | null;
  resolvidoEm: string | null;
  criadoEm: string;
}

interface Estoque {
  quantidade: number;
  reservado: number;
  disponivel: number;
}

interface ProdutoUnificado {
  id: string;
  codigo: string;
  marca: 'ton' | 'stone';
  nome: string;
  descricao: string | null;
  caracteristicas: string[];
  beneficios: string[];
  diferenciais: string[];
  garantia: GarantiaProduto;
  disponivelProntaEntrega: boolean;
  prioridade: number;
  ativo: boolean;
  midias: Midia[];
  condicoes: CondicaoCatalogo[];
  cupons: Cupom[];
  estoque: Estoque;
  conflitosPendentes: ConflitoCatalogo[];
  resumoProntidao: {
    temDescricao: boolean;
    temConteudo: boolean;
    temMidia: boolean;
    temCondicaoVigente: boolean;
    temLinkPublicado: boolean;
    temConflitoPendente: boolean;
  };
}

interface Pedido {
  id: string;
  leadId: string;
  produtoId: string;
  status: string;
  nomeCompleto: string;
  cpfMascarado: string;
  valorTabela: number;
  descontoPercentual: number;
  parcelas: number;
  total: number;
  frete: number;
  meioPagamento: 'pix' | 'cartao';
  reservaExpiraEm: string | null;
  pagamentoConfirmadoEm: string | null;
  simulado: boolean;
  criadoEm: string;
}

interface RegistroHistorico {
  id: string;
  acao: string;
  entidade: string;
  entidadeId: string | null;
  autor: string | null;
  criadoEm: string;
}

type AbaPrincipal = 'produtos' | 'conflitos' | 'pedidos' | 'historico';
type AbaProduto = 'conteudo' | 'condicoes' | 'estoque' | 'versoes';

const MODALIDADE_ROTULO: Record<string, string> = {
  ton_convencional: 'Venda convencional (link Ton)',
  ton_pronta_entrega: 'Pronta entrega local',
  stone_pre_venda: 'Pré-venda Stone',
  outra: 'Outra modalidade',
};

const CAMPO_DIVERGENTE_ROTULO: Record<string, string> = {
  valor_tabela: 'Preço de tabela',
  valor_final: 'Preço final',
  desconto_percentual: 'Desconto (%)',
  desconto_valor: 'Desconto (R$)',
  parcelas_max: 'Parcelas máximas',
  link_contratacao: 'Link de contratação',
  link_cartao: 'Link de pagamento (cartão)',
  cupom: 'Cupom',
  estado: 'Estado',
  frete_gratis: 'Frete grátis',
  vigencia_inicio: 'Início da vigência',
  vigencia_fim: 'Fim da vigência',
};

const ORIGEM_CONFLITO_ROTULO: Record<string, string> = {
  oferta_legada: 'Oferta legada',
  condicao_v3: 'Condição V3',
  personalizado: 'Condição personalizada',
};

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numeroBr = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const dataHora = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function fmtMoeda(v: string | number | null | undefined): string {
  return v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : moeda.format(Number(v));
}

function fmtPercentual(v: string | number | null | undefined): string {
  return v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : `${numeroBr.format(Number(v))}%`;
}

function fmtValorDivergente(campo: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (campo === 'valor_tabela' || campo === 'valor_final' || campo === 'desconto_valor') {
    return fmtMoeda(valor as string | number);
  }
  if (campo === 'desconto_percentual') {
    return fmtPercentual(valor as string | number);
  }
  if (campo === 'parcelas_max') {
    return `${Number(valor)}x`;
  }
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  return String(valor);
}

function textoLinhas(lista: string[]): string {
  return (lista ?? []).join('\n');
}

function linhasTexto(texto: string): string[] {
  return texto.split('\n').map((linha) => linha.trim()).filter(Boolean);
}

function calcularValorFinalPreview(
  valorTabela: number | null,
  tipoDesconto: 'percentual' | 'nominal',
  descontoPercentual: number,
  descontoValor: number,
): number | null {
  if (valorTabela === null || !Number.isFinite(valorTabela)) return null;
  const resultado = tipoDesconto === 'nominal'
    ? Math.max(0, valorTabela - descontoValor)
    : Math.max(0, valorTabela * (1 - descontoPercentual / 100));
  return Math.round(resultado * 100) / 100;
}

const formProdutoInicial = {
  codigo: '',
  marca: 'ton' as 'ton' | 'stone',
  nome: '',
  descricao: '',
  caracteristicas: '',
  beneficios: '',
  diferenciais: '',
  garantiaAutorizada: false,
  garantiaPrazo: '',
  garantiaDescricao: '',
  garantiaCondicoes: '',
  disponivelProntaEntrega: false,
  prioridade: 100,
  ativo: true,
};

function formCondicaoPadrao(modalidade: CondicaoCatalogo['modalidade']) {
  return {
    modalidade,
    rotuloModalidade: '',
    referenciaCondicaoId: '',
    compartilharLink: false,
    valorTabela: '',
    tipoDesconto: 'percentual' as 'percentual' | 'nominal',
    descontoPercentual: 0,
    descontoValor: 0,
    parcelasMax: 12,
    condicoesParcelamento: '',
    jurosPercentual: 0,
    linkContratacao: '',
    linkCartao: '',
    cupom: '',
    freteGratis: false,
    freteValor: 0,
    condicoesEntrega: '',
    prazoMinDias: '',
    prazoMaxDias: '',
    pixChaveMascarada: '',
    pixBeneficiario: '',
    territorio: '',
    simulacao: false,
    estado: 'rascunho' as 'rascunho' | 'publicado' | 'inativo',
    vigenciaInicio: new Date().toISOString().slice(0, 10),
    vigenciaFim: '',
    motivo: '',
  };
}

export function Catalogo() {
  const { perfil, token } = useAuth();
  const podeEditar = perfil?.papel === 'admin' || perfil?.papel === 'gestor';
  const [searchParams, setSearchParams] = useSearchParams();

  const abaInicial = (['produtos', 'conflitos', 'pedidos', 'historico'].includes(searchParams.get('aba') ?? '')
    ? searchParams.get('aba') as AbaPrincipal
    : 'produtos');
  const [aba, setAba] = useState<AbaPrincipal>(abaInicial);
  const [produtos, setProdutos] = useState<ProdutoUnificado[]>([]);
  const [conflitos, setConflitos] = useState<ConflitoCatalogo[]>([]);
  const [versaoCatalogo, setVersaoCatalogo] = useState<{ assinatura: string; condicoesPublicadas: number; conflitosPendentes: number } | null>(null);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [historico, setHistorico] = useState<RegistroHistorico[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Modal unificado do produto
  const [modalProduto, setModalProduto] = useState(false);
  const [abaProduto, setAbaProduto] = useState<AbaProduto>('conteudo');
  const [produtoAtual, setProdutoAtual] = useState<ProdutoUnificado | null>(null);
  const [formProduto, setFormProduto] = useState(formProdutoInicial);
  const [midias, setMidias] = useState<Midia[]>([]);
  const [versoesProduto, setVersoesProduto] = useState<VersaoCondicao[]>([]);
  const [estoqueQuantidade, setEstoqueQuantidade] = useState(0);
  const arquivoRef = useRef<HTMLInputElement>(null);

  // Formulário de condição dentro do produto
  const [editandoCondicao, setEditandoCondicao] = useState<ReturnType<typeof formCondicaoPadrao> | null>(null);

  // Formulário de cupom dentro do produto
  const [editandoCupom, setEditandoCupom] = useState<{
    id?: string;
    condicaoId: string;
    codigo: string;
    tipo: 'percentual' | 'valor_fixo';
    valor: number;
    vigenciaInicio: string;
    vigenciaFim: string;
    limiteUsos: string;
    descricao: string;
  } | null>(null);

  // Resolução explícita de conflito
  const [conflitoEmResolucao, setConflitoEmResolucao] = useState<ConflitoCatalogo | null>(null);
  const [motivoResolucao, setMotivoResolucao] = useState('');
  const [publicarAposResolucao, setPublicarAposResolucao] = useState(true);
  const [customValorTabela, setCustomValorTabela] = useState('');
  const [customDesconto, setCustomDesconto] = useState('0');
  const [customParcelas, setCustomParcelas] = useState('12');
  const [customLink, setCustomLink] = useState('');

  useEffect(() => {
    const paramAba = searchParams.get('aba');
    if (paramAba && ['produtos', 'conflitos', 'pedidos', 'historico'].includes(paramAba)) {
      setAba(paramAba as AbaPrincipal);
    }
  }, [searchParams]);

  function trocarAba(nova: AbaPrincipal) {
    setAba(nova);
    setErro(null);
    if (nova === 'produtos') setSearchParams({});
    else setSearchParams({ aba: nova });
  }

  function notificar(mensagem: string) {
    setAviso(mensagem);
    setErro(null);
    window.setTimeout(() => setAviso(null), 4500);
  }

  async function carregar() {
    try {
      const [cat, listaConflitos, listaPedidos] = await Promise.all([
        api<{
          produtos: ProdutoUnificado[];
          conflitosPendentes: ConflitoCatalogo[];
          versaoCatalogo: { assinatura: string; condicoesPublicadas: number; conflitosPendentes: number };
        }>('/api/v1/catalogo/produtos', { token }),
        api<{ conflitos: ConflitoCatalogo[] }>('/api/v1/catalogo/conflitos', { token }),
        api<{ pedidos: Pedido[] }>('/api/v1/comercial/v3/pedidos', { token }),
      ]);
      setProdutos(cat.produtos);
      setConflitos(listaConflitos.conflitos);
      setVersaoCatalogo(cat.versaoCatalogo);
      setPedidos(listaPedidos.pedidos);
      if (produtoAtual) {
        const atualizado = cat.produtos.find((p) => p.id === produtoAtual.id) ?? null;
        if (atualizado) {
          setProdutoAtual(atualizado);
          setMidias(atualizado.midias);
          setEstoqueQuantidade(atualizado.estoque.quantidade);
        }
      }
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar o catálogo comercial');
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
      .catch((falha) => setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar histórico'));
  }, [aba, token]);

  const conflitosPendentes = useMemo(() => conflitos.filter((c) => c.status === 'pendente'), [conflitos]);

  async function abrirProduto(produto?: ProdutoUnificado, abaInicialModal: AbaProduto = 'conteudo') {
    setProdutoAtual(produto ?? null);
    setAbaProduto(produto ? abaInicialModal : 'conteudo');
    setEditandoCondicao(null);
    setEditandoCupom(null);
    setModalProduto(true);
    setErro(null);
    if (produto) {
      setFormProduto({
        codigo: produto.codigo,
        marca: produto.marca,
        nome: produto.nome,
        descricao: produto.descricao ?? '',
        caracteristicas: textoLinhas(produto.caracteristicas),
        beneficios: textoLinhas(produto.beneficios),
        diferenciais: textoLinhas(produto.diferenciais),
        garantiaAutorizada: Boolean(produto.garantia?.autorizada),
        garantiaPrazo: produto.garantia?.prazo ?? '',
        garantiaDescricao: produto.garantia?.descricao ?? '',
        garantiaCondicoes: produto.garantia?.condicoes ?? '',
        disponivelProntaEntrega: Boolean(produto.disponivelProntaEntrega),
        prioridade: produto.prioridade,
        ativo: produto.ativo,
      });
      setMidias(produto.midias);
      setEstoqueQuantidade(produto.estoque.quantidade);
      try {
        const det = await api<{ versoes: VersaoCondicao[]; midias: Midia[] }>(
          `/api/v1/catalogo/produtos/${produto.id}`,
          { token },
        );
        setVersoesProduto(det.versoes);
        setMidias(det.midias);
      } catch {
        setVersoesProduto([]);
      }
    } else {
      setFormProduto(formProdutoInicial);
      setMidias([]);
      setVersoesProduto([]);
      setEstoqueQuantidade(0);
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
      diferenciais: linhasTexto(formProduto.diferenciais),
      garantia: {
        autorizada: formProduto.garantiaAutorizada,
        prazo: formProduto.garantiaPrazo.trim() || null,
        descricao: formProduto.garantiaDescricao.trim() || null,
        condicoes: formProduto.garantiaCondicoes.trim() || null,
      },
      disponivelProntaEntrega: formProduto.disponivelProntaEntrega,
      prioridade: Number(formProduto.prioridade),
      ativo: formProduto.ativo,
    };

    try {
      if (produtoAtual) {
        await api(`/api/v1/produtos/${produtoAtual.id}`, { metodo: 'PUT', corpo, token });
        notificar('Dados do produto atualizados com preservação das mídias e condições.');
      } else {
        const criado = await api<{ produto: { id: string } }>('/api/v1/produtos', { metodo: 'POST', corpo, token });
        notificar('Produto criado; agora você já pode configurar fotos, condições e estoque.');
        await carregar();
        const novo = (await api<{ produtos: ProdutoUnificado[] }>('/api/v1/catalogo/produtos', { token }))
          .produtos.find((p) => p.id === criado.produto.id);
        if (novo) {
          setProdutoAtual(novo);
          setAbaProduto('condicoes');
        }
        return;
      }
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar produto');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarProduto(produto: ProdutoUnificado) {
    try {
      await api(`/api/v1/produtos/${produto.id}/ativo`, {
        metodo: 'PATCH',
        corpo: { ativo: !produto.ativo },
        token,
      });
      notificar(produto.ativo ? `${produto.nome} desativado` : `${produto.nome} ativado`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao atualizar status do produto');
    }
  }

  async function enviarFoto(evento: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    if (!arquivo || !produtoAtual) return;
    const formulario = new FormData();
    formulario.append('file', arquivo);
    try {
      const resposta = await api<{ midia: Midia }>(`/api/v1/produtos/${produtoAtual.id}/midias`, {
        metodo: 'POST',
        formulario,
        token,
      });
      setMidias((atual) => [...atual, resposta.midia]);
      notificar('Mídia adicionada ao produto.');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao enviar mídia');
    } finally {
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  }

  async function removerFoto(midia: Midia) {
    if (!produtoAtual) return;
    try {
      await api(`/api/v1/produtos/${produtoAtual.id}/midias/${midia.id}`, { metodo: 'DELETE', token });
      setMidias((atual) => atual.filter((item) => item.id !== midia.id));
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao remover mídia');
    }
  }

  function abrirFormCondicao(condicao?: CondicaoCatalogo, modalidadeNova: CondicaoCatalogo['modalidade'] = 'ton_convencional') {
    if (condicao) {
      setEditandoCondicao({
        modalidade: condicao.modalidade,
        rotuloModalidade: condicao.rotuloModalidade ?? '',
        referenciaCondicaoId: condicao.referenciaCondicaoId ?? '',
        compartilharLink: condicao.compartilharLink,
        valorTabela: condicao.valorTabela !== null ? String(condicao.valorTabela) : '',
        tipoDesconto: condicao.tipoDesconto,
        descontoPercentual: condicao.descontoPercentual,
        descontoValor: condicao.descontoValor,
        parcelasMax: condicao.parcelasMax,
        condicoesParcelamento: condicao.condicoesParcelamento ?? '',
        jurosPercentual: condicao.jurosPercentual,
        linkContratacao: condicao.linkContratacao ?? '',
        linkCartao: condicao.linkCartao ?? '',
        cupom: condicao.cupom ?? '',
        freteGratis: condicao.freteGratis,
        freteValor: condicao.freteValor,
        condicoesEntrega: condicao.condicoesEntrega ?? '',
        prazoMinDias: condicao.prazoMinDias !== null ? String(condicao.prazoMinDias) : '',
        prazoMaxDias: condicao.prazoMaxDias !== null ? String(condicao.prazoMaxDias) : '',
        pixChaveMascarada: condicao.pixChaveMascarada ?? '',
        pixBeneficiario: condicao.pixBeneficiario ?? '',
        territorio: condicao.territorio.join(', '),
        simulacao: condicao.simulacao,
        estado: condicao.estado,
        vigenciaInicio: condicao.vigenciaInicio ? String(condicao.vigenciaInicio).slice(0, 10) : '',
        vigenciaFim: condicao.vigenciaFim ? String(condicao.vigenciaFim).slice(0, 10) : '',
        motivo: '',
      });
    } else {
      setEditandoCondicao(formCondicaoPadrao(modalidadeNova));
    }
  }

  async function salvarCondicao(evento: FormEvent) {
    evento.preventDefault();
    if (!produtoAtual || !editandoCondicao) return;
    setSalvando(true);
    setErro(null);
    const corpo = {
      modalidade: editandoCondicao.modalidade,
      rotuloModalidade: editandoCondicao.rotuloModalidade.trim() || null,
      referenciaCondicaoId: editandoCondicao.referenciaCondicaoId || null,
      compartilharLink: Boolean(editandoCondicao.compartilharLink && editandoCondicao.referenciaCondicaoId),
      valorTabela: editandoCondicao.valorTabela !== '' ? Number(editandoCondicao.valorTabela) : null,
      tipoDesconto: editandoCondicao.tipoDesconto,
      descontoPercentual: Number(editandoCondicao.descontoPercentual) || 0,
      descontoValor: Number(editandoCondicao.descontoValor) || 0,
      parcelasMax: Number(editandoCondicao.parcelasMax) || 12,
      condicoesParcelamento: editandoCondicao.condicoesParcelamento.trim() || null,
      jurosPercentual: Number(editandoCondicao.jurosPercentual) || 0,
      linkContratacao: editandoCondicao.linkContratacao.trim() || null,
      linkCartao: editandoCondicao.linkCartao.trim() || null,
      cupom: editandoCondicao.cupom.trim() || null,
      freteGratis: editandoCondicao.freteGratis,
      freteValor: editandoCondicao.freteGratis ? 0 : Number(editandoCondicao.freteValor) || 0,
      condicoesEntrega: editandoCondicao.condicoesEntrega.trim() || null,
      prazoMinDias: editandoCondicao.prazoMinDias !== '' ? Number(editandoCondicao.prazoMinDias) : null,
      prazoMaxDias: editandoCondicao.prazoMaxDias !== '' ? Number(editandoCondicao.prazoMaxDias) : null,
      pixChaveMascarada: editandoCondicao.pixChaveMascarada.trim() || null,
      pixBeneficiario: editandoCondicao.pixBeneficiario.trim() || null,
      territorio: editandoCondicao.territorio.split(',').map((t) => t.trim()).filter(Boolean),
      simulacao: editandoCondicao.simulacao,
      estado: editandoCondicao.estado,
      vigenciaInicio: editandoCondicao.vigenciaInicio || null,
      vigenciaFim: editandoCondicao.vigenciaFim || null,
      motivo: editandoCondicao.motivo.trim() || null,
    };

    try {
      await api(`/api/v1/catalogo/produtos/${produtoAtual.id}/condicoes`, { metodo: 'PUT', corpo, token });
      setEditandoCondicao(null);
      notificar('Condição comercial salva e versionada no Catálogo.');
      await carregar();
      const det = await api<{ versoes: VersaoCondicao[] }>(`/api/v1/catalogo/produtos/${produtoAtual.id}`, { token });
      setVersoesProduto(det.versoes);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar condição comercial');
    } finally {
      setSalvando(false);
    }
  }

  async function alterarEstadoCondicao(condicao: CondicaoCatalogo, estado: 'rascunho' | 'publicado' | 'inativo') {
    setErro(null);
    try {
      await api(`/api/v1/catalogo/condicoes/${condicao.id}/estado`, {
        metodo: 'PATCH',
        corpo: { estado },
        token,
      });
      notificar(`Condição ${MODALIDADE_ROTULO[condicao.modalidade] ?? condicao.modalidade} marcada como ${estado}.`);
      await carregar();
      if (produtoAtual) {
        const det = await api<{ versoes: VersaoCondicao[] }>(`/api/v1/catalogo/produtos/${produtoAtual.id}`, { token });
        setVersoesProduto(det.versoes);
      }
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao alterar estado da condição');
    }
  }

  async function salvarEstoqueProduto() {
    if (!produtoAtual) return;
    setSalvando(true);
    setErro(null);
    try {
      await api(`/api/v1/catalogo/produtos/${produtoAtual.id}/estoque`, {
        metodo: 'PUT',
        corpo: { quantidade: Math.max(0, Math.trunc(Number(estoqueQuantidade) || 0)) },
        token,
      });
      notificar(`Estoque local de ${produtoAtual.nome} atualizado.`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao atualizar estoque');
    } finally {
      setSalvando(false);
    }
  }

  async function salvarCupomProduto(evento: FormEvent) {
    evento.preventDefault();
    if (!produtoAtual || !editandoCupom) return;
    setSalvando(true);
    setErro(null);
    const corpo = {
      produtoId: produtoAtual.id,
      condicaoId: editandoCupom.condicaoId || null,
      codigo: editandoCupom.codigo.trim(),
      tipo: editandoCupom.tipo,
      valor: Number(editandoCupom.valor),
      vigenciaInicio: editandoCupom.vigenciaInicio || null,
      vigenciaFim: editandoCupom.vigenciaFim || null,
      limiteUsos: editandoCupom.limiteUsos ? Number(editandoCupom.limiteUsos) : null,
      descricao: editandoCupom.descricao.trim() || null,
    };
    try {
      if (editandoCupom.id) {
        await api(`/api/v1/cupons/${editandoCupom.id}`, { metodo: 'PUT', corpo, token });
      } else {
        await api('/api/v1/cupons', { metodo: 'POST', corpo, token });
      }
      setEditandoCupom(null);
      notificar('Cupom vinculado ao produto salvo.');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar cupom');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarEstadoCupom(cupom: Cupom) {
    try {
      const novoEstado = cupom.estado === 'publicado' ? 'inativo' : 'publicado';
      await api(`/api/v1/cupons/${cupom.id}/estado`, {
        metodo: 'PATCH',
        corpo: { estado: novoEstado },
        token,
      });
      notificar(`Cupom ${cupom.codigo} ${novoEstado}.`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao atualizar cupom');
    }
  }

  async function resolverConflito(
    conflito: ConflitoCatalogo,
    origemEscolhida: 'oferta_legada' | 'condicao_v3' | 'personalizado',
  ) {
    setSalvando(true);
    setErro(null);
    const corpo: Record<string, unknown> = {
      origemEscolhida,
      publicar: publicarAposResolucao,
      motivo: motivoResolucao.trim() || `Resolução explícita pelo painel (${origemEscolhida})`,
    };
    if (origemEscolhida === 'personalizado') {
      corpo.personalizado = {
        valorTabela: customValorTabela ? Number(customValorTabela) : null,
        tipoDesconto: 'percentual',
        descontoPercentual: Number(customDesconto) || 0,
        parcelasMax: Number(customParcelas) || 12,
        linkContratacao: customLink.trim() || null,
        simulacao: false,
      };
    }
    try {
      await api(`/api/v1/catalogo/conflitos/${conflito.id}/resolver`, {
        metodo: 'POST',
        corpo,
        token,
      });
      setConflitoEmResolucao(null);
      setMotivoResolucao('');
      notificar(`Conflito de ${conflito.produtoNome ?? conflito.produtoId} resolvido e registrado no histórico.`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao resolver conflito cadastral');
    } finally {
      setSalvando(false);
    }
  }

  async function verificarConflitosNovamente() {
    setSalvando(true);
    setErro(null);
    try {
      const ret = await api<{ migradas: number; conflitos: number }>('/api/v1/catalogo/sincronizar', {
        metodo: 'POST',
        token,
      });
      notificar(`Verificação concluída: ${ret.migradas} condição(ões) sincronizada(s), ${ret.conflitos} conflito(s) detectado(s).`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao verificar divergências');
    } finally {
      setSalvando(false);
    }
  }

  async function confirmarPagamentoPedido(pedido: Pedido) {
    try {
      await api(`/api/v1/comercial/v3/pedidos/${pedido.id}/pagamento/confirmar`, { metodo: 'POST', token });
      notificar(`Pagamento de ${pedido.nomeCompleto} confirmado manualmente.`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao confirmar pagamento');
    }
  }

  async function cancelarPedido(pedido: Pedido) {
    try {
      await api(`/api/v1/comercial/v3/pedidos/${pedido.id}/cancelar`, { metodo: 'POST', token });
      notificar(`Pedido de ${pedido.nomeCompleto} cancelado.`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao cancelar pedido');
    }
  }

  if (carregando) {
    return <p className="text-sm text-slate-500">carregando catálogo comercial unificado...</p>;
  }

  const valorFinalPreview = editandoCondicao
    ? calcularValorFinalPreview(
        editandoCondicao.valorTabela !== '' ? Number(editandoCondicao.valorTabela) : null,
        editandoCondicao.tipoDesconto,
        Number(editandoCondicao.descontoPercentual) || 0,
        Number(editandoCondicao.descontoValor) || 0,
      )
    : null;
  const parcelaPreview = editandoCondicao && valorFinalPreview !== null && editandoCondicao.parcelasMax > 0 && Number(editandoCondicao.jurosPercentual) === 0
    ? valorFinalPreview / editandoCondicao.parcelasMax
    : null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">catálogo comercial unificado</h2>
              {versaoCatalogo && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                  {versaoCatalogo.assinatura}
                </span>
              )}
            </div>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">
              fonte única de verdade para cada produto: fotos, características, benefícios, garantia autorizada,
              condições por modalidade (venda convencional e pronta entrega), cupons, estoque local e histórico de
              versões em um só lugar.
            </p>
          </div>
          {podeEditar && (
            <div className="flex flex-wrap gap-2">
              {aba === 'produtos' && (
                <Botao onClick={() => void abrirProduto()}><Plus size={15} /> novo produto</Botao>
              )}
              {aba === 'conflitos' && (
                <Botao variante="secundario" onClick={() => void verificarConflitosNovamente()} disabled={salvando}>
                  <RefreshCw size={14} /> verificar divergências
                </Botao>
              )}
            </div>
          )}
        </div>

        {conflitosPendentes.length > 0 && aba !== 'conflitos' && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0 text-red-600" />
              <span>
                <strong>{conflitosPendentes.length} conflito(s) cadastral(is) pendente(s)</strong> entre ofertas
                antigas e condições V3. A Maria Clara não usa condições conflitantes até sua escolha explícita.
              </span>
            </div>
            <Botao variante="perigo" onClick={() => trocarAba('conflitos')}>resolver conflitos</Botao>
          </div>
        )}

        <nav className="mt-4 flex flex-wrap gap-1 border-t border-slate-100 pt-3">
          {([
            ['produtos', 'Produtos', BookOpen, produtos.length],
            ['conflitos', 'Conflitos cadastrais', AlertTriangle, conflitosPendentes.length],
            ['pedidos', 'Pedidos e reservas', ShoppingBag, pedidos.length],
            ['historico', 'Histórico', History, null],
          ] as [AbaPrincipal, string, typeof BookOpen, number | null][]).map(([chave, rotulo, Icone, contador]) => (
            <button
              key={chave}
              type="button"
              onClick={() => trocarAba(chave)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition ${
                aba === chave ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              <Icone size={15} />
              {rotulo}
              {contador !== null && contador > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    chave === 'conflitos' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {contador}
                </span>
              )}
            </button>
          ))}
        </nav>

        {erro && <div className="mt-4"><Alerta>{erro}</Alerta></div>}
        {aviso && <div className="mt-4"><Alerta tipo="sucesso"><Check size={14} className="mr-1 inline" />{aviso}</Alerta></div>}
      </section>

      {aba === 'produtos' && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {produtos.map((produto) => (
            <article key={produto.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="relative flex h-40 items-center justify-center bg-slate-50">
                {produto.midias?.[0]?.url ? (
                  <img src={produto.midias[0].url} alt={produto.nome} className="h-full w-full object-contain p-2" />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-slate-300">
                    <ImageOff size={28} />
                    <span className="text-xs">sem foto</span>
                  </div>
                )}
                {produto.prioridade === 1 && (
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
                    <Star size={11} /> principal
                  </span>
                )}
                {produto.conflitosPendentes.length > 0 && (
                  <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">
                    <AlertTriangle size={11} /> conflito
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-slate-400">
                      {produto.marca} · código {produto.codigo} · prioridade {produto.prioridade}
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900">{produto.nome}</h3>
                  </div>
                  <BadgeEstado estado={produto.ativo ? 'ativo' : 'inativo'} />
                </div>

                {produto.descricao && (
                  <p className="line-clamp-2 text-xs text-slate-500">{produto.descricao}</p>
                )}

                <div className="space-y-1.5 rounded-xl bg-slate-50 p-2.5 text-xs">
                  {produto.condicoes.length === 0 ? (
                    <p className="text-slate-400">Nenhuma condição comercial cadastrada</p>
                  ) : (
                    produto.condicoes.map((cond) => (
                      <div key={cond.id} className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-medium text-slate-700">
                            {cond.modalidade === 'ton_convencional' ? 'Convencional'
                              : cond.modalidade === 'ton_pronta_entrega' ? 'Pronta entrega'
                                : cond.rotuloModalidade || cond.modalidade}
                          </span>
                          <span className="ml-1.5 text-[11px] text-slate-500">
                            {cond.parcelasMax}x{cond.compartilharLink ? ' · link comp.' : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{fmtMoeda(cond.valorFinal)}</span>
                          <BadgeEstado estado={cond.estado} />
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <span className={`rounded-full px-2 py-0.5 ${produto.midias.length > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                    {produto.midias.length} foto(s)
                  </span>
                  <span className={`rounded-full px-2 py-0.5 ${produto.garantia.autorizada ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {produto.garantia.autorizada ? `garantia: ${produto.garantia.prazo ?? 'autorizada'}` : 'sem garantia cadastrada'}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                    estoque: {produto.estoque.disponivel} disp. ({produto.estoque.reservado} res.)
                  </span>
                </div>

                <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <Botao variante="secundario" onClick={() => void abrirProduto(produto, 'conteudo')}>
                    <Pencil size={14} /> gerenciar produto
                  </Botao>
                  <Botao variante="texto" onClick={() => void abrirProduto(produto, 'condicoes')}>
                    <Ticket size={14} /> condições
                  </Botao>
                  {podeEditar && (
                    <Botao
                      variante={produto.ativo ? 'perigo' : 'secundario'}
                      className="ml-auto"
                      onClick={() => void alternarProduto(produto)}
                    >
                      {produto.ativo ? 'desativar' : 'ativar'}
                    </Botao>
                  )}
                </div>
              </div>
            </article>
          ))}
          {produtos.length === 0 && (
            <div className="sm:col-span-2 xl:col-span-3">
              <Vazio titulo="nenhum produto cadastrado" descricao="cadastre o primeiro produto para gerenciar fotos, preços e condições." />
            </div>
          )}
        </div>
      )}

      {aba === 'conflitos' && (
        <section className="space-y-4">
          {conflitos.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <Vazio
                titulo="nenhum conflito cadastral"
                descricao="todas as condições comerciais estão unificadas no Catálogo canônico."
              />
            </div>
          ) : (
            conflitos.map((conflito) => (
              <article key={conflito.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {conflito.produtoNome ?? conflito.produtoId}
                      </h3>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                        {MODALIDADE_ROTULO[conflito.modalidade] ?? conflito.modalidade}
                      </span>
                      <BadgeEstado estado={conflito.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {conflito.status === 'pendente'
                        ? 'Divergência entre a oferta cadastrada no Catálogo anterior e a Condição V3. Nenhum dado foi descartado silenciosamente.'
                        : `Resolvido escolhendo "${ORIGEM_CONFLITO_ROTULO[conflito.origemEscolhida ?? ''] ?? conflito.origemEscolhida ?? '—'}" em ${conflito.resolvidoEm ? dataHora.format(new Date(conflito.resolvidoEm)) : '—'}.`}
                    </p>
                  </div>
                  {podeEditar && conflito.status === 'pendente' && (
                    <Botao
                      onClick={() => {
                        setConflitoEmResolucao(conflito);
                        setMotivoResolucao('');
                        setPublicarAposResolucao(true);
                        setCustomValorTabela(String(conflito.snapshotOferta.valorTabela ?? conflito.snapshotV3.valorTabela ?? ''));
                        setCustomDesconto(String(conflito.snapshotOferta.descontoPercentual ?? conflito.snapshotV3.descontoPercentual ?? '0'));
                        setCustomParcelas(String(conflito.snapshotOferta.parcelasMax ?? conflito.snapshotV3.parcelasMax ?? '12'));
                        setCustomLink(String(conflito.snapshotOferta.linkContratacao ?? conflito.snapshotV3.linkContratacao ?? ''));
                      }}
                    >
                      Escolher versão oficial
                    </Botao>
                  )}
                </div>

                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Campo divergente</th>
                        <th className="px-3 py-2">Oferta legada (Catálogo anterior)</th>
                        <th className="px-3 py-2">Condição V3 (Inteligência anterior)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {conflito.camposDivergentes.map((item) => {
                        const valorOferta = item.valorOferta !== undefined ? item.valorOferta : item.oferta;
                        const valorV3 = item.valorV3 !== undefined ? item.valorV3 : item.v3;
                        return (
                          <tr key={item.campo}>
                            <td className="px-3 py-2 font-medium text-slate-800">
                              {CAMPO_DIVERGENTE_ROTULO[item.campo] ?? item.campo}
                            </td>
                            <td className="max-w-xs break-all px-3 py-2 text-slate-700">
                              {fmtValorDivergente(item.campo, valorOferta)}
                            </td>
                            <td className="max-w-xs break-all px-3 py-2 text-slate-700">
                              {fmtValorDivergente(item.campo, valorV3)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </article>
            ))
          )}
        </section>
      )}

      {aba === 'pedidos' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">pedidos e reservas de pronta entrega</h3>
            <p className="mt-1 text-xs text-slate-500">
              a Maria Clara nunca confirma pagamento automaticamente. comprovantes e reservas aguardam validação manual nesta tela.
            </p>
            {pedidos.length === 0 ? (
              <div className="mt-4">
                <Vazio titulo="nenhum pedido registrado" descricao="pedidos de pronta entrega aparecerão aqui após confirmação dos dados." />
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[740px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="p-3">cliente</th>
                      <th className="p-3">status</th>
                      <th className="p-3">valor</th>
                      <th className="p-3">pagamento</th>
                      <th className="p-3">reserva</th>
                      <th className="p-3">ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pedidos.map((pedido) => (
                      <tr key={pedido.id}>
                        <td className="p-3">
                          <p className="font-medium text-slate-800">{pedido.nomeCompleto}</p>
                          <p className="text-xs text-slate-500">{pedido.cpfMascarado} · {pedido.parcelas}x {pedido.meioPagamento}</p>
                        </td>
                        <td className="p-3">
                          <BadgeEstado estado={pedido.status} />
                          {pedido.simulado && <p className="mt-1 text-xs text-amber-700">simulado</p>}
                        </td>
                        <td className="p-3">
                          {fmtMoeda(pedido.total)}
                          <p className="text-xs text-slate-500">frete {fmtMoeda(pedido.frete)}</p>
                        </td>
                        <td className="p-3 text-xs text-slate-600">
                          {pedido.pagamentoConfirmadoEm ? dataHora.format(new Date(pedido.pagamentoConfirmadoEm)) : 'não confirmado'}
                        </td>
                        <td className="p-3 text-xs text-slate-600">
                          {pedido.reservaExpiraEm ? dataHora.format(new Date(pedido.reservaExpiraEm)) : 'sem reserva'}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-2">
                            {podeEditar && pedido.status !== 'cancelado' && !pedido.pagamentoConfirmadoEm && (
                              <Botao variante="secundario" onClick={() => void confirmarPagamentoPedido(pedido)}>
                                confirmar pagamento
                              </Botao>
                            )}
                            {podeEditar && pedido.status !== 'cancelado' && (
                              <Botao variante="perigo" onClick={() => void cancelarPedido(pedido)}>
                                cancelar
                              </Botao>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {aba === 'historico' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">histórico de alterações comerciais</h3>
          {historico.length === 0 ? (
            <div className="mt-4"><Vazio titulo="sem registros" descricao="alterações em produtos, condições, conflitos e cupons aparecem aqui." /></div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 text-sm">
              {historico.map((registro) => (
                <li key={registro.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <span className="font-medium text-slate-800">{registro.acao}</span>
                    <span className="ml-2 text-xs text-slate-500">{registro.entidade}</span>
                  </div>
                  <span className="text-xs text-slate-400">
                    {registro.autor ?? 'sistema'} · {dataHora.format(new Date(registro.criadoEm))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* MODAL UNIFICADO DO PRODUTO */}
      <Modal
        aberto={modalProduto}
        titulo={produtoAtual ? `Gerenciar ${produtoAtual.nome}` : 'Novo produto no Catálogo'}
        descricao="Identificação, fotos, garantia, condições por modalidade, cupons, estoque e histórico de versões."
        onFechar={() => setModalProduto(false)}
        largura="max-w-5xl"
      >
        {produtoAtual && (
          <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-100 pb-3">
            {([
              ['conteudo', 'Identificação, fotos e garantia', BookOpen],
              ['condicoes', `Condições e cupons (${produtoAtual.condicoes.length})`, Ticket],
              ['estoque', `Estoque local (${produtoAtual.estoque.disponivel} disp.)`, Package],
              ['versoes', `Histórico de versões (${versoesProduto.length})`, Clock3],
            ] as [AbaProduto, string, typeof BookOpen][]).map(([chave, rotulo, Icone]) => (
              <button
                key={chave}
                type="button"
                onClick={() => setAbaProduto(chave)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  abaProduto === chave ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <Icone size={14} /> {rotulo}
              </button>
            ))}
          </div>
        )}

        {abaProduto === 'conteudo' && (
          <form onSubmit={(e) => void salvarProduto(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <Campo rotulo="Código único" dica="letras minúsculas e _">
                <input
                  required
                  className={entrada}
                  value={formProduto.codigo}
                  onChange={(e) => setFormProduto({ ...formProduto, codigo: e.target.value })}
                  disabled={!podeEditar}
                />
              </Campo>
              <Campo rotulo="Marca">
                <select
                  className={entrada}
                  value={formProduto.marca}
                  onChange={(e) => setFormProduto({ ...formProduto, marca: e.target.value as 'ton' | 'stone' })}
                  disabled={!podeEditar}
                >
                  <option value="ton">Ton</option>
                  <option value="stone">Stone</option>
                </select>
              </Campo>
              <Campo rotulo="Nome de exibição">
                <input
                  required
                  className={entrada}
                  value={formProduto.nome}
                  onChange={(e) => setFormProduto({ ...formProduto, nome: e.target.value })}
                  disabled={!podeEditar}
                />
              </Campo>
              <Campo rotulo="Prioridade" dica="1 = principal">
                <input
                  type="number"
                  min={1}
                  max={999}
                  className={entrada}
                  value={formProduto.prioridade}
                  onChange={(e) => setFormProduto({ ...formProduto, prioridade: Number(e.target.value) })}
                  disabled={!podeEditar}
                />
              </Campo>
            </div>

            <Campo rotulo="Descrição comercial">
              <textarea
                className={`${entrada} min-h-20`}
                value={formProduto.descricao}
                onChange={(e) => setFormProduto({ ...formProduto, descricao: e.target.value })}
                disabled={!podeEditar}
              />
            </Campo>

            <div className="grid gap-3 md:grid-cols-3">
              <Campo rotulo="Características técnicas" dica="uma por linha">
                <textarea
                  className={`${entrada} min-h-28`}
                  value={formProduto.caracteristicas}
                  onChange={(e) => setFormProduto({ ...formProduto, caracteristicas: e.target.value })}
                  disabled={!podeEditar}
                />
              </Campo>
              <Campo rotulo="Benefícios comerciais" dica="um por linha">
                <textarea
                  className={`${entrada} min-h-28`}
                  value={formProduto.beneficios}
                  onChange={(e) => setFormProduto({ ...formProduto, beneficios: e.target.value })}
                  disabled={!podeEditar}
                />
              </Campo>
              <Campo rotulo="Diferenciais" dica="um por linha">
                <textarea
                  className={`${entrada} min-h-28`}
                  value={formProduto.diferenciais}
                  onChange={(e) => setFormProduto({ ...formProduto, diferenciais: e.target.value })}
                  disabled={!podeEditar}
                />
              </Campo>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-brand-600" />
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">Garantia e troca</h4>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={formProduto.garantiaAutorizada}
                    onChange={(e) => setFormProduto({ ...formProduto, garantiaAutorizada: e.target.checked })}
                    disabled={!podeEditar}
                  />
                  Autorizar a Maria Clara a informar esta garantia
                </label>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Se desmarcado, o validador determinístico bloqueia qualquer promessa de garantia vitalícia ou troca gratuita para este produto.
              </p>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <Campo rotulo="Prazo">
                  <input
                    className={entrada}
                    value={formProduto.garantiaPrazo}
                    onChange={(e) => setFormProduto({ ...formProduto, garantiaPrazo: e.target.value })}
                    placeholder="Ex.: conforme regulamento vigente"
                    disabled={!podeEditar}
                  />
                </Campo>
                <Campo rotulo="Descrição da garantia">
                  <input
                    className={entrada}
                    value={formProduto.garantiaDescricao}
                    onChange={(e) => setFormProduto({ ...formProduto, garantiaDescricao: e.target.value })}
                    placeholder="O que está coberto"
                    disabled={!podeEditar}
                  />
                </Campo>
                <Campo rotulo="Condições e restrições">
                  <input
                    className={entrada}
                    value={formProduto.garantiaCondicoes}
                    onChange={(e) => setFormProduto({ ...formProduto, garantiaCondicoes: e.target.value })}
                    placeholder="Ex.: sujeito às regras da operadora"
                    disabled={!podeEditar}
                  />
                </Campo>
              </div>
            </div>

            <div className="flex flex-wrap gap-6 text-sm text-slate-700">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={formProduto.ativo}
                  onChange={(e) => setFormProduto({ ...formProduto, ativo: e.target.checked })}
                  disabled={!podeEditar}
                />
                Produto ativo no atendimento
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={formProduto.disponivelProntaEntrega}
                  onChange={(e) => setFormProduto({ ...formProduto, disponivelProntaEntrega: e.target.checked })}
                  disabled={!podeEditar}
                />
                Elegível para pronta entrega local
              </label>
            </div>

            {produtoAtual && (
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      Fotos e mídias oficiais ({midias.length})
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      As fotos cadastradas são preservadas automaticamente e enviadas pela Maria Clara ao apresentar o modelo.
                    </p>
                  </div>
                  {podeEditar && (
                    <>
                      <input ref={arquivoRef} type="file" accept="image/*" className="hidden" onChange={(e) => void enviarFoto(e)} />
                      <Botao tipo="button" variante="secundario" onClick={() => arquivoRef.current?.click()}>
                        <Camera size={14} /> enviar foto
                      </Botao>
                    </>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {midias.map((midia) => (
                    <div key={midia.id} className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                      {midia.url && (
                        <img src={midia.url} alt={midia.textoAlt ?? produtoAtual.nome} className="h-24 w-full object-contain" />
                      )}
                      {podeEditar && (
                        <button
                          type="button"
                          onClick={() => void removerFoto(midia)}
                          className="absolute right-1.5 top-1.5 rounded-lg bg-white/90 p-1 text-red-600 shadow hover:bg-red-50"
                          title="Remover foto"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                  {midias.length === 0 && (
                    <p className="col-span-full text-xs text-slate-400">Nenhuma foto enviada ainda.</p>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Botao tipo="button" variante="secundario" onClick={() => setModalProduto(false)}>Fechar</Botao>
              {podeEditar && <Botao tipo="submit" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar produto'}</Botao>}
            </div>
          </form>
        )}

        {abaProduto === 'condicoes' && produtoAtual && (
          <div className="space-y-5">
            {produtoAtual.conflitosPendentes.length > 0 && (
              <Alerta>
                Este produto tem {produtoAtual.conflitosPendentes.length} conflito(s) pendente(s). Resolva na aba Conflitos cadastrais antes de publicar a modalidade afetada.
              </Alerta>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">Condições por modalidade de venda</h4>
                <p className="text-xs text-slate-500">
                  Configure venda convencional, pronta entrega ou pré-venda Stone sem duplicar o produto.
                </p>
              </div>
              {podeEditar && !editandoCondicao && (
                <div className="flex flex-wrap gap-2">
                  {(['ton_convencional', 'ton_pronta_entrega', 'stone_pre_venda'] as const).map((mod) => {
                    const jaExiste = produtoAtual.condicoes.some((c) => c.modalidade === mod);
                    if (jaExiste) return null;
                    return (
                      <Botao key={mod} variante="secundario" onClick={() => abrirFormCondicao(undefined, mod)}>
                        <Plus size={14} /> {mod === 'ton_convencional' ? 'Convencional' : mod === 'ton_pronta_entrega' ? 'Pronta entrega' : 'Pré-venda Stone'}
                      </Botao>
                    );
                  })}
                </div>
              )}
            </div>

            {!editandoCondicao ? (
              <div className="space-y-3">
                {produtoAtual.condicoes.map((cond) => (
                  <article key={cond.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h5 className="text-sm font-semibold text-slate-900">
                            {MODALIDADE_ROTULO[cond.modalidade] ?? cond.modalidade}
                          </h5>
                          <BadgeEstado estado={cond.estado} />
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-500 ring-1 ring-slate-200">
                            v{cond.versaoAtual}
                          </span>
                          {cond.simulacao && (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              simulação
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm text-slate-700">
                          Tabela: <strong>{fmtMoeda(cond.valorTabela)}</strong> · Desconto:{' '}
                          <strong>
                            {cond.tipoDesconto === 'nominal'
                              ? fmtMoeda(cond.descontoValor)
                              : fmtPercentual(cond.descontoPercentual)}
                          </strong>{' '}
                          · Final: <strong className="text-brand-700">{fmtMoeda(cond.valorFinal)}</strong> · até{' '}
                          <strong>{cond.parcelasMax}x</strong>
                          {cond.valorParcela ? ` de ${fmtMoeda(cond.valorParcela)}` : ''}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Frete: {cond.freteGratis ? 'grátis' : fmtMoeda(cond.freteValor)} · Vigência:{' '}
                          {formatarDataCurta(cond.vigenciaInicio)}
                          {cond.vigenciaFim ? ` até ${formatarDataCurta(cond.vigenciaFim)}` : ' em diante'}
                          {cond.cupom ? ` · Cupom: ${cond.cupom}` : ''}
                        </p>
                        {(cond.linkContratacaoEfetivo || cond.linkCartaoEfetivo) && (
                          <p className="mt-1 flex items-center gap-1 truncate text-xs text-brand-700">
                            <Link2 size={12} className="shrink-0" />
                            {cond.compartilharLink && <span className="font-medium">(compartilhado)</span>}
                            <span className="truncate">{cond.linkContratacaoEfetivo ?? cond.linkCartaoEfetivo}</span>
                          </p>
                        )}
                      </div>

                      {podeEditar && (
                        <div className="flex flex-wrap gap-1.5">
                          <Botao variante="secundario" onClick={() => abrirFormCondicao(cond)}>
                            <Pencil size={13} /> editar
                          </Botao>
                          {cond.estado !== 'publicado' && (
                            <Botao onClick={() => void alterarEstadoCondicao(cond, 'publicado')}>publicar</Botao>
                          )}
                          {cond.estado === 'publicado' && (
                            <Botao variante="perigo" onClick={() => void alterarEstadoCondicao(cond, 'inativo')}>inativar</Botao>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
                {produtoAtual.condicoes.length === 0 && (
                  <Vazio titulo="nenhuma condição cadastrada" descricao="adicione a condição convencional ou de pronta entrega acima." />
                )}
              </div>
            ) : (
              <form onSubmit={(e) => void salvarCondicao(e)} className="space-y-4 rounded-xl border border-brand-200 bg-brand-50/20 p-4">
                <div className="flex items-center justify-between">
                  <h5 className="text-sm font-semibold text-slate-900">
                    Editando: {MODALIDADE_ROTULO[editandoCondicao.modalidade] ?? editandoCondicao.modalidade}
                  </h5>
                  <Botao tipo="button" variante="texto" onClick={() => setEditandoCondicao(null)}>cancelar</Botao>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <Campo rotulo="Preço de tabela (R$)">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className={entrada}
                      value={editandoCondicao.valorTabela}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, valorTabela: e.target.value })}
                    />
                  </Campo>
                  <Campo rotulo="Tipo de desconto">
                    <select
                      className={entrada}
                      value={editandoCondicao.tipoDesconto}
                      onChange={(e) => setEditandoCondicao({
                        ...editandoCondicao,
                        tipoDesconto: e.target.value as 'percentual' | 'nominal',
                      })}
                    >
                      <option value="percentual">Percentual (%)</option>
                      <option value="nominal">Nominal (R$)</option>
                    </select>
                  </Campo>
                  {editandoCondicao.tipoDesconto === 'percentual' ? (
                    <Campo rotulo="Desconto (%)">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={100}
                        className={entrada}
                        value={editandoCondicao.descontoPercentual}
                        onChange={(e) => setEditandoCondicao({ ...editandoCondicao, descontoPercentual: Number(e.target.value) })}
                      />
                    </Campo>
                  ) : (
                    <Campo rotulo="Desconto em R$">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        className={entrada}
                        value={editandoCondicao.descontoValor}
                        onChange={(e) => setEditandoCondicao({ ...editandoCondicao, descontoValor: Number(e.target.value) })}
                      />
                    </Campo>
                  )}
                  <div className="rounded-xl bg-white p-2.5 ring-1 ring-brand-200">
                    <p className="text-[10px] font-semibold uppercase text-brand-700">Valor final automático</p>
                    <p className="mt-0.5 text-lg font-semibold text-slate-900">{fmtMoeda(valorFinalPreview)}</p>
                    {parcelaPreview !== null && (
                      <p className="text-[11px] text-slate-500">
                        {editandoCondicao.parcelasMax}x de {fmtMoeda(parcelaPreview)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <Campo rotulo="Parcelas máx.">
                    <input
                      type="number"
                      min={1}
                      max={24}
                      className={entrada}
                      value={editandoCondicao.parcelasMax}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, parcelasMax: Number(e.target.value) })}
                    />
                  </Campo>
                  <Campo rotulo="Juros (%)">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      className={entrada}
                      value={editandoCondicao.jurosPercentual}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, jurosPercentual: Number(e.target.value) })}
                    />
                  </Campo>
                  <Campo rotulo="Frete (R$)">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      disabled={editandoCondicao.freteGratis}
                      className={entrada}
                      value={editandoCondicao.freteGratis ? 0 : editandoCondicao.freteValor}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, freteValor: Number(e.target.value) })}
                    />
                  </Campo>
                  <Campo rotulo="Cupom padrão" dica="opcional">
                    <input
                      className={entrada}
                      value={editandoCondicao.cupom}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, cupom: e.target.value })}
                    />
                  </Campo>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <Campo rotulo="Link de contratação completo" dica="suporta URLs longas de até 10.000 caracteres com cupons/parâmetros">
                    <input
                      className={entrada}
                      value={editandoCondicao.linkContratacao}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, linkContratacao: e.target.value })}
                      placeholder="https://..."
                    />
                  </Campo>
                  <Campo rotulo="Link de cartão (pronta entrega)" dica="opcional">
                    <input
                      className={entrada}
                      value={editandoCondicao.linkCartao}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, linkCartao: e.target.value })}
                      placeholder="https://..."
                    />
                  </Campo>
                </div>

                {produtoAtual.condicoes.filter((c) => c.modalidade !== editandoCondicao.modalidade).length > 0 && (
                  <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Campo rotulo="Compartilhar referência com outra condição deste produto" dica="evita duplicar produto ou link">
                        <select
                          className={entrada}
                          value={editandoCondicao.referenciaCondicaoId}
                          onChange={(e) => setEditandoCondicao({ ...editandoCondicao, referenciaCondicaoId: e.target.value })}
                        >
                          <option value="">Não compartilhar (independente)</option>
                          {produtoAtual.condicoes
                            .filter((c) => c.modalidade !== editandoCondicao.modalidade)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {MODALIDADE_ROTULO[c.modalidade] ?? c.modalidade} (v{c.versaoAtual})
                              </option>
                            ))}
                        </select>
                      </Campo>
                      {editandoCondicao.referenciaCondicaoId && (
                        <label className="mt-6 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={editandoCondicao.compartilharLink}
                            onChange={(e) => setEditandoCondicao({ ...editandoCondicao, compartilharLink: e.target.checked })}
                          />
                          Usar automaticamente o link da condição referenciada
                        </label>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-4">
                  <Campo rotulo="Vigência inicial">
                    <input
                      type="date"
                      className={entrada}
                      value={editandoCondicao.vigenciaInicio}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, vigenciaInicio: e.target.value })}
                    />
                  </Campo>
                  <Campo rotulo="Vigência final">
                    <input
                      type="date"
                      className={entrada}
                      value={editandoCondicao.vigenciaFim}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, vigenciaFim: e.target.value })}
                    />
                  </Campo>
                  <Campo rotulo="Prazo mín. (dias)">
                    <input
                      type="number"
                      min={0}
                      className={entrada}
                      value={editandoCondicao.prazoMinDias}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, prazoMinDias: e.target.value })}
                    />
                  </Campo>
                  <Campo rotulo="Prazo máx. (dias)">
                    <input
                      type="number"
                      min={0}
                      className={entrada}
                      value={editandoCondicao.prazoMaxDias}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, prazoMaxDias: e.target.value })}
                    />
                  </Campo>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <Campo rotulo="Condições de parcelamento" dica="opcional">
                    <input
                      className={entrada}
                      value={editandoCondicao.condicoesParcelamento}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, condicoesParcelamento: e.target.value })}
                    />
                  </Campo>
                  <Campo rotulo="Condições de entrega" dica="opcional">
                    <input
                      className={entrada}
                      value={editandoCondicao.condicoesEntrega}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, condicoesEntrega: e.target.value })}
                    />
                  </Campo>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Campo rotulo="Estado">
                    <select
                      className={entrada}
                      value={editandoCondicao.estado}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, estado: e.target.value as 'rascunho' | 'publicado' | 'inativo' })}
                    >
                      <option value="rascunho">Rascunho (só simulação)</option>
                      <option value="publicado">Publicado (vigente)</option>
                      <option value="inativo">Inativo</option>
                    </select>
                  </Campo>
                  <Campo rotulo="Motivo da versão" dica="gravado no histórico">
                    <input
                      className={entrada}
                      value={editandoCondicao.motivo}
                      onChange={(e) => setEditandoCondicao({ ...editandoCondicao, motivo: e.target.value })}
                      placeholder="Ex.: Ajuste de campanha"
                    />
                  </Campo>
                  <div className="flex flex-col justify-end gap-2 pb-1 text-xs text-slate-700">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={editandoCondicao.freteGratis}
                        onChange={(e) => setEditandoCondicao({ ...editandoCondicao, freteGratis: e.target.checked })}
                      />
                      Frete grátis
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={editandoCondicao.simulacao}
                        onChange={(e) => setEditandoCondicao({ ...editandoCondicao, simulacao: e.target.checked })}
                      />
                      Modo simulação (não pode ser publicado)
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Botao tipo="button" variante="secundario" onClick={() => setEditandoCondicao(null)}>Cancelar</Botao>
                  <Botao tipo="submit" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar e versionar condição'}</Botao>
                </div>
              </form>
            )}

            {/* Cupons vinculados ao produto */}
            <div className="border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">Cupons deste produto ({produtoAtual.cupons.length})</h4>
                {podeEditar && !editandoCupom && (
                  <Botao
                    variante="secundario"
                    onClick={() => setEditandoCupom({
                      condicaoId: produtoAtual.condicoes[0]?.id ?? '',
                      codigo: '',
                      tipo: 'percentual',
                      valor: 5,
                      vigenciaInicio: '',
                      vigenciaFim: '',
                      limiteUsos: '',
                      descricao: '',
                    })}
                  >
                    <Plus size={14} /> novo cupom
                  </Botao>
                )}
              </div>

              {editandoCupom && (
                <form onSubmit={(e) => void salvarCupomProduto(e)} className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
                  <Campo rotulo="Código">
                    <input required className={entrada} value={editandoCupom.codigo} onChange={(e) => setEditandoCupom({ ...editandoCupom, codigo: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Tipo">
                    <select className={entrada} value={editandoCupom.tipo} onChange={(e) => setEditandoCupom({ ...editandoCupom, tipo: e.target.value as 'percentual' | 'valor_fixo' })}>
                      <option value="percentual">Percentual (%)</option>
                      <option value="valor_fixo">Valor fixo (R$)</option>
                    </select>
                  </Campo>
                  <Campo rotulo="Valor">
                    <input type="number" step="0.01" required className={entrada} value={editandoCupom.valor} onChange={(e) => setEditandoCupom({ ...editandoCupom, valor: Number(e.target.value) })} />
                  </Campo>
                  <Campo rotulo="Descrição">
                    <input className={entrada} value={editandoCupom.descricao} onChange={(e) => setEditandoCupom({ ...editandoCupom, descricao: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Limite de usos">
                    <input type="number" className={entrada} value={editandoCupom.limiteUsos} onChange={(e) => setEditandoCupom({ ...editandoCupom, limiteUsos: e.target.value })} />
                  </Campo>
                  <div className="flex items-end justify-end gap-2">
                    <Botao tipo="button" variante="secundario" onClick={() => setEditandoCupom(null)}>Cancelar</Botao>
                    <Botao tipo="submit" disabled={salvando}>Salvar cupom</Botao>
                  </div>
                </form>
              )}

              {produtoAtual.cupons.length > 0 && (
                <div className="mt-3 space-y-2">
                  {produtoAtual.cupons.map((cupom) => (
                    <div key={cupom.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs">
                      <div>
                        <span className="font-mono font-semibold text-slate-800">{cupom.codigo}</span>
                        <span className="ml-2 text-slate-600">
                          {cupom.tipo === 'percentual' ? `${Number(cupom.valor).toFixed(2)}%` : fmtMoeda(cupom.valor)}
                        </span>
                        <span className="ml-2 text-slate-400">usos: {cupom.usos}{cupom.limiteUsos ? `/${cupom.limiteUsos}` : ''}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <BadgeEstado estado={cupom.estado} />
                        {podeEditar && (
                          <Botao variante="texto" onClick={() => void alternarEstadoCupom(cupom)}>
                            {cupom.estado === 'publicado' ? 'inativar' : 'publicar'}
                          </Botao>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {abaProduto === 'estoque' && produtoAtual && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-slate-50 p-4 text-center">
                <p className="text-xs text-slate-500">Quantidade total</p>
                <p className="mt-1 text-2xl font-semibold text-slate-900">{produtoAtual.estoque.quantidade}</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-4 text-center">
                <p className="text-xs text-amber-800">Reservado em pedidos</p>
                <p className="mt-1 text-2xl font-semibold text-amber-900">{produtoAtual.estoque.reservado}</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-4 text-center">
                <p className="text-xs text-emerald-800">Disponível pronta entrega</p>
                <p className="mt-1 text-2xl font-semibold text-emerald-900">{produtoAtual.estoque.disponivel}</p>
              </div>
            </div>
            {podeEditar && (
              <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-4">
                <Campo rotulo="Nova quantidade total em estoque">
                  <input
                    type="number"
                    min={0}
                    className={entrada}
                    value={estoqueQuantidade}
                    onChange={(e) => setEstoqueQuantidade(Number(e.target.value))}
                  />
                </Campo>
                <Botao onClick={() => void salvarEstoqueProduto()} disabled={salvando}>
                  {salvando ? 'Atualizando...' : 'Atualizar estoque'}
                </Botao>
              </div>
            )}
          </div>
        )}

        {abaProduto === 'versoes' && produtoAtual && (
          <div className="space-y-2">
            {versoesProduto.length === 0 ? (
              <Vazio titulo="nenhuma versão registrada" descricao="salve ou publique uma condição comercial para gerar versões congeladas." />
            ) : (
              versoesProduto.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-3 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">v{v.versao}</span>
                    <span className="ml-2 text-slate-600">{MODALIDADE_ROTULO[v.modalidade] ?? v.modalidade}</span>
                    <span className="ml-2 font-semibold text-brand-700">{fmtMoeda(v.valorFinal)}</span>
                    {v.motivo && <p className="mt-0.5 text-slate-500">motivo: {v.motivo}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <BadgeEstado estado={v.estado} />
                    <span className="text-slate-400">
                      {v.autor ?? 'sistema'} · {dataHora.format(new Date(v.criadaEm))}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </Modal>

      {/* MODAL RESOLUÇÃO EXPLÍCITA DE CONFLITO */}
      <Modal
        aberto={Boolean(conflitoEmResolucao)}
        titulo={`Resolver conflito — ${conflitoEmResolucao?.produtoNome ?? ''}`}
        descricao="Escolha explicitamente qual condição passa a ser a fonte única oficial. O histórico de ambas as fontes permanece preservado."
        onFechar={() => setConflitoEmResolucao(null)}
        largura="max-w-3xl"
      >
        {conflitoEmResolucao && (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Opção 1 — Oferta legada</p>
                <p className="mt-2 text-sm text-slate-800">
                  Tabela: <strong>{fmtMoeda(conflitoEmResolucao.snapshotOferta.valorTabela as number)}</strong> · Desconto:{' '}
                  <strong>{fmtPercentual(conflitoEmResolucao.snapshotOferta.descontoPercentual as number)}</strong> · Final:{' '}
                  <strong>{fmtMoeda(conflitoEmResolucao.snapshotOferta.valorFinal as number)}</strong>
                </p>
                <p className="mt-1 truncate text-xs text-slate-500">
                  Link: {String(conflitoEmResolucao.snapshotOferta.linkContratacao ?? '—')}
                </p>
                <Botao className="mt-3 w-full" onClick={() => void resolverConflito(conflitoEmResolucao, 'oferta_legada')} disabled={salvando}>
                  Manter Oferta legada
                </Botao>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Opção 2 — Condição V3</p>
                <p className="mt-2 text-sm text-slate-800">
                  Tabela: <strong>{fmtMoeda(conflitoEmResolucao.snapshotV3.valorTabela as number)}</strong> · Desconto:{' '}
                  <strong>{fmtPercentual(conflitoEmResolucao.snapshotV3.descontoPercentual as number)}</strong> · Final:{' '}
                  <strong>{fmtMoeda(conflitoEmResolucao.snapshotV3.valorFinal as number)}</strong>
                </p>
                <p className="mt-1 truncate text-xs text-slate-500">
                  Link: {String(conflitoEmResolucao.snapshotV3.linkContratacao ?? '—')}
                </p>
                <Botao className="mt-3 w-full" onClick={() => void resolverConflito(conflitoEmResolucao, 'condicao_v3')} disabled={salvando}>
                  Manter Condição V3
                </Botao>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Opção 3 — Definir valor personalizado</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Campo rotulo="Preço de tabela (R$)">
                  <input type="number" step="0.01" className={entrada} value={customValorTabela} onChange={(e) => setCustomValorTabela(e.target.value)} />
                </Campo>
                <Campo rotulo="Desconto (%)">
                  <input type="number" step="0.01" className={entrada} value={customDesconto} onChange={(e) => setCustomDesconto(e.target.value)} />
                </Campo>
                <Campo rotulo="Parcelas máx.">
                  <input type="number" className={entrada} value={customParcelas} onChange={(e) => setCustomParcelas(e.target.value)} />
                </Campo>
              </div>
              <Campo rotulo="Link de contratação" dica="opcional">
                <input className={entrada} value={customLink} onChange={(e) => setCustomLink(e.target.value)} />
              </Campo>
              <Botao
                variante="secundario"
                className="mt-3"
                onClick={() => void resolverConflito(conflitoEmResolucao, 'personalizado')}
                disabled={salvando}
              >
                Salvar condição personalizada
              </Botao>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Motivo da decisão" dica="registrado na auditoria">
                <input
                  className={entrada}
                  value={motivoResolucao}
                  onChange={(e) => setMotivoResolucao(e.target.value)}
                  placeholder="Ex.: Preço oficial vigente da campanha atual"
                />
              </Campo>
              <label className="mt-6 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={publicarAposResolucao}
                  onChange={(e) => setPublicarAposResolucao(e.target.checked)}
                />
                Publicar imediatamente a condição escolhida
              </label>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
