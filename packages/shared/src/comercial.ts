import { z } from 'zod';

export const MARCAS = ['ton', 'stone'] as const;
export const ESTADOS_PUBLICACAO = ['rascunho', 'publicado', 'inativo'] as const;
export const BANDEIRAS = ['visa_mastercard', 'elo_amex'] as const;
export const PRAZOS = ['na_hora', 'um_dia_util'] as const;
export const MODALIDADES = ['debito', 'credito_a_vista', 'credito_parcelado', 'pix'] as const;
export const PERIODOS = ['promocional', 'pos_promocional'] as const;
export const TIPOS_DESCONTO = ['percentual', 'valor_fixo'] as const;
export const MODALIDADES_CATALOGO = ['ton_convencional', 'ton_pronta_entrega', 'stone_pre_venda', 'outra'] as const;
export const TIPOS_DESCONTO_CATALOGO = ['percentual', 'nominal'] as const;
export const STATUS_TREINAMENTO = ['rascunho', 'aprovado', 'inativo'] as const;
export const ORIGENS_TREINAMENTO = ['laboratorio', 'homologacao', 'manual'] as const;

export type EstadoPublicacao = (typeof ESTADOS_PUBLICACAO)[number];
export type ModalidadeCatalogo = (typeof MODALIDADES_CATALOGO)[number];
export type TipoDescontoCatalogo = (typeof TIPOS_DESCONTO_CATALOGO)[number];

const textoCurto = z.string().trim().min(1).max(200);
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use uma data no formato AAAA-MM-DD');

const urlComercial = z
  .string()
  .trim()
  .url('Informe um link válido')
  .max(10_000, 'O link deve ter até 10000 caracteres')
  .refine((v) => /^https?:\/\//i.test(v), 'Informe um link http:// ou https:// válido');

const urlComercialOpcional = z
  .union([urlComercial, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' ? null : v));

export const garantiaProdutoSchema = z.object({
  autorizada: z.boolean().default(false),
  prazo: z.string().trim().max(120).nullable().optional(),
  descricao: z.string().trim().max(500).nullable().optional(),
  condicoes: z.string().trim().max(1000).nullable().optional(),
});

export type GarantiaProduto = z.infer<typeof garantiaProdutoSchema>;

export const produtoSchema = z.object({
  codigo: z.string().trim().min(2).max(40).regex(/^[a-z0-9_]+$/, 'Use letras minúsculas, números e _'),
  marca: z.enum(MARCAS),
  nome: textoCurto,
  descricao: z.string().trim().max(2000).nullable().optional(),
  caracteristicas: z.array(textoCurto).max(30).default([]),
  beneficios: z.array(textoCurto).max(30).default([]),
  diferenciais: z.array(textoCurto).max(30).default([]),
  garantia: garantiaProdutoSchema.optional(),
  disponivelProntaEntrega: z.boolean().optional(),
  prioridade: z.number().int().min(1).max(999).default(100),
  ativo: z.boolean().default(true),
});

export const atualizarProdutoSchema = produtoSchema.partial();

export const midiaSchema = z.object({
  url: z.string().trim().min(1).max(2000),
  caminho: z.string().trim().max(500).optional(),
  textoAlt: z.string().trim().max(200).optional(),
  ordem: z.number().int().min(1).max(99).default(1),
  tipo: z.enum(['foto', 'video', 'documento']).default('foto'),
  oficial: z.boolean().optional(),
});

export const ofertaSchema = z.object({
  produtoId: z.string().uuid(),
  valorTabela: z.coerce.number().positive().max(1_000_000),
  descontoPercentual: z.coerce.number().min(0).max(100).default(0),
  parcelasMax: z.coerce.number().int().min(1).max(24).default(12),
  linkContratacao: urlComercialOpcional,
  cupom: z.string().trim().max(40).nullable().optional(),
  vigenciaInicio: dataIso.nullable().optional(),
  vigenciaFim: dataIso.nullable().optional(),
  estado: z.enum(ESTADOS_PUBLICACAO).default('rascunho'),
});

export const atualizarOfertaSchema = ofertaSchema.partial();

export const catalogoCondicaoSchema = z.object({
  modalidade: z.enum(MODALIDADES_CATALOGO),
  rotuloModalidade: z.string().trim().max(120).nullable().optional(),
  referenciaCondicaoId: z.string().uuid().nullable().optional(),
  compartilharLink: z.boolean().default(false),
  valorTabela: z.coerce.number().min(0).max(1_000_000).nullable().optional(),
  tipoDesconto: z.enum(TIPOS_DESCONTO_CATALOGO).default('percentual'),
  descontoPercentual: z.coerce.number().min(0).max(100).default(0),
  descontoValor: z.coerce.number().min(0).max(1_000_000).default(0),
  parcelasMax: z.coerce.number().int().min(1).max(24).default(12),
  condicoesParcelamento: z.string().trim().max(400).nullable().optional(),
  jurosPercentual: z.coerce.number().min(0).max(100).default(0),
  linkContratacao: urlComercialOpcional,
  linkCartao: urlComercialOpcional,
  cupom: z.string().trim().max(60).nullable().optional(),
  freteGratis: z.boolean().default(false),
  freteValor: z.coerce.number().min(0).max(100_000).default(0),
  condicoesEntrega: z.string().trim().max(400).nullable().optional(),
  prazoMinDias: z.coerce.number().int().min(0).max(180).nullable().optional(),
  prazoMaxDias: z.coerce.number().int().min(0).max(180).nullable().optional(),
  pixChaveMascarada: z.string().trim().max(120).nullable().optional(),
  pixBeneficiario: z.string().trim().max(160).nullable().optional(),
  territorio: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  aplicativos: z.record(z.string().trim().max(200)).default({}),
  canais: z.record(z.string().trim().max(200)).default({}),
  simulacao: z.boolean().default(false),
  estado: z.enum(ESTADOS_PUBLICACAO).default('rascunho'),
  vigenciaInicio: dataIso.nullable().optional(),
  vigenciaFim: dataIso.nullable().optional(),
  motivo: z.string().trim().max(300).nullable().optional(),
}).superRefine((dados, ctx) => {
  if (dados.vigenciaInicio && dados.vigenciaFim && dados.vigenciaFim < dados.vigenciaInicio) {
    ctx.addIssue({ code: 'custom', path: ['vigenciaFim'], message: 'A vigência final deve ser igual ou posterior ao início' });
  }
  if (dados.prazoMinDias != null && dados.prazoMaxDias != null && dados.prazoMaxDias < dados.prazoMinDias) {
    ctx.addIssue({ code: 'custom', path: ['prazoMaxDias'], message: 'O prazo máximo deve ser maior ou igual ao prazo mínimo' });
  }
  if (dados.tipoDesconto === 'nominal' && dados.valorTabela != null && dados.descontoValor > dados.valorTabela) {
    ctx.addIssue({ code: 'custom', path: ['descontoValor'], message: 'O desconto nominal não pode superar o valor de tabela' });
  }
});

export const resolverConflitoCatalogoSchema = z.object({
  origemEscolhida: z.enum(['oferta_legada', 'condicao_v3', 'personalizado']),
  publicar: z.boolean().default(true),
  motivo: z.string().trim().max(300).optional(),
  personalizado: catalogoCondicaoSchema.innerType().omit({ modalidade: true }).partial().optional(),
});

export const estadoCatalogoSchema = z.object({
  estado: z.enum(ESTADOS_PUBLICACAO),
  motivo: z.string().trim().max(300).optional(),
});

export const cupomSchema = z.object({
  ofertaId: z.string().uuid().nullable().optional(),
  produtoId: z.string().uuid().nullable().optional(),
  condicaoId: z.string().uuid().nullable().optional(),
  codigo: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/, 'Use letras, números, _ ou -'),
  tipo: z.enum(TIPOS_DESCONTO).default('percentual'),
  valor: z.coerce.number().positive().max(1_000_000),
  vigenciaInicio: dataIso.nullable().optional(),
  vigenciaFim: dataIso.nullable().optional(),
  limiteUsos: z.coerce.number().int().positive().max(1_000_000).nullable().optional(),
  estado: z.enum(ESTADOS_PUBLICACAO).default('rascunho'),
  descricao: z.string().trim().max(300).nullable().optional(),
}).superRefine((dados, ctx) => {
  if (!dados.ofertaId && !dados.produtoId && !dados.condicaoId) {
    ctx.addIssue({ code: 'custom', path: ['produtoId'], message: 'Informe o produto ou a condição vinculada ao cupom' });
  }
  if (dados.tipo === 'percentual' && dados.valor > 100) {
    ctx.addIssue({ code: 'custom', path: ['valor'], message: 'Cupom percentual não pode passar de 100%' });
  }
  if (dados.vigenciaInicio && dados.vigenciaFim && dados.vigenciaFim < dados.vigenciaInicio) {
    ctx.addIssue({ code: 'custom', path: ['vigenciaFim'], message: 'A vigência final deve ser depois do início' });
  }
});

export const taxaSchema = z.object({
  plano: textoCurto,
  bandeira: z.enum(BANDEIRAS),
  prazo: z.enum(PRAZOS),
  modalidade: z.enum(MODALIDADES),
  parcelas: z.coerce.number().int().min(1).max(24).default(1),
  faixaId: z.string().uuid().nullable().optional(),
  periodo: z.enum(PERIODOS),
  percentual: z.coerce.number().min(0).max(99.99),
  vigenciaInicio: dataIso,
  vigenciaFim: dataIso.nullable().optional(),
  promocaoInicio: dataIso.nullable().optional(),
  promocaoFim: dataIso.nullable().optional(),
  fonte: z.string().trim().min(1).max(300),
  regulamentoId: z.string().uuid().nullable().optional(),
  estado: z.enum(ESTADOS_PUBLICACAO).default('rascunho'),
}).superRefine((dados, ctx) => {
  if (dados.modalidade === 'credito_parcelado' && dados.parcelas < 2) {
    ctx.addIssue({ code: 'custom', path: ['parcelas'], message: 'Crédito parcelado exige 2 ou mais parcelas' });
  }
  if (dados.modalidade !== 'credito_parcelado' && dados.parcelas !== 1) {
    ctx.addIssue({ code: 'custom', path: ['parcelas'], message: 'Esta modalidade exige 1 parcela' });
  }
  if (dados.vigenciaFim && dados.vigenciaFim <= dados.vigenciaInicio) {
    ctx.addIssue({ code: 'custom', path: ['vigenciaFim'], message: 'A vigência final deve ser depois do início' });
  }
  if (dados.promocaoInicio && dados.promocaoFim && dados.promocaoFim < dados.promocaoInicio) {
    ctx.addIssue({ code: 'custom', path: ['promocaoFim'], message: 'O fim da promoção deve ser depois do início' });
  }
});

export const atualizarTaxaSchema = taxaSchema.innerType().partial();

export const calculadoraTaxaSchema = z.object({
  valor: z.coerce.number().positive().max(100_000_000),
  percentual: z.coerce.number().min(0).max(99.99),
});

export const calculadoraOfertaSchema = z.object({
  valorTabela: z.coerce.number().positive().max(1_000_000),
  descontoPercentual: z.coerce.number().min(0).max(100),
  cupomTipo: z.enum(TIPOS_DESCONTO).optional(),
  cupomValor: z.coerce.number().positive().optional(),
});

export const exemploTreinamentoSchema = z.object({
  origem: z.enum(ORIGENS_TREINAMENTO).default('manual'),
  sessaoTesteId: z.string().uuid().nullable().optional(),
  homologacaoResultadoId: z.string().uuid().nullable().optional(),
  mensagemCliente: z.string().trim().min(2).max(1500),
  respostaOriginal: z.string().trim().max(2500).nullable().optional(),
  respostaDesejada: z.string().trim().min(2).max(2500),
  explicacao: z.string().trim().max(1500).nullable().optional(),
  marca: z.enum(['ton', 'stone', 'geral']).default('geral'),
  fluxo: z.string().trim().min(1).max(60).default('geral'),
  categoria: z.string().trim().min(1).max(60).default('geral'),
  contexto: z.string().trim().max(800).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  status: z.enum(STATUS_TREINAMENTO).default('rascunho'),
});

export const atualizarExemploTreinamentoSchema = exemploTreinamentoSchema.partial();

export const statusTreinamentoSchema = z.object({
  status: z.enum(STATUS_TREINAMENTO),
  motivo: z.string().trim().max(300).optional(),
});

export type ProdutoEntrada = z.infer<typeof produtoSchema>;
export type OfertaEntrada = z.infer<typeof ofertaSchema>;
export type CatalogoCondicaoEntrada = z.infer<typeof catalogoCondicaoSchema>;
export type ResolverConflitoEntrada = z.infer<typeof resolverConflitoCatalogoSchema>;
export type CupomEntrada = z.infer<typeof cupomSchema>;
export type TaxaEntrada = z.infer<typeof taxaSchema>;
export type ExemploTreinamentoEntrada = z.infer<typeof exemploTreinamentoSchema>;
