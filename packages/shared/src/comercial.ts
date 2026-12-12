import { z } from 'zod';

export const MARCAS = ['ton', 'stone'] as const;
export const ESTADOS_PUBLICACAO = ['rascunho', 'publicado', 'inativo'] as const;
export const BANDEIRAS = ['visa_mastercard', 'elo_amex'] as const;
export const PRAZOS = ['na_hora', 'um_dia_util'] as const;
export const MODALIDADES = ['debito', 'credito_a_vista', 'credito_parcelado', 'pix'] as const;
export const PERIODOS = ['promocional', 'pos_promocional'] as const;
export const TIPOS_DESCONTO = ['percentual', 'valor_fixo'] as const;

export type EstadoPublicacao = (typeof ESTADOS_PUBLICACAO)[number];

const textoCurto = z.string().trim().min(1).max(200);
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use uma data no formato AAAA-MM-DD');

export const produtoSchema = z.object({
  codigo: z.string().trim().min(2).max(40).regex(/^[a-z0-9_]+$/, 'Use letras minúsculas, números e _'),
  marca: z.enum(MARCAS),
  nome: textoCurto,
  descricao: z.string().trim().max(2000).nullable().optional(),
  caracteristicas: z.array(textoCurto).max(20).default([]),
  beneficios: z.array(textoCurto).max(20).default([]),
  prioridade: z.number().int().min(1).max(999).default(100),
  ativo: z.boolean().default(true),
});

export const atualizarProdutoSchema = produtoSchema.partial();

export const midiaSchema = z.object({
  url: z.string().trim().min(1).max(1000),
  caminho: z.string().trim().max(500).optional(),
  textoAlt: z.string().trim().max(200).optional(),
  ordem: z.number().int().min(1).max(99).default(1),
  tipo: z.enum(['foto', 'video', 'documento']).default('foto'),
});

export const ofertaSchema = z.object({
  produtoId: z.string().uuid(),
  valorTabela: z.coerce.number().positive().max(1_000_000),
  descontoPercentual: z.coerce.number().min(0).max(100).default(0),
  parcelasMax: z.coerce.number().int().min(1).max(24).default(12),
  linkContratacao: z.string().trim().url('Informe um link válido').max(10000, 'O link deve ter até 10000 caracteres').nullable().optional(),  cupom: z.string().trim().max(40).nullable().optional(),
  vigenciaInicio: dataIso.nullable().optional(),
  vigenciaFim: dataIso.nullable().optional(),
  estado: z.enum(ESTADOS_PUBLICACAO).default('rascunho'),
});

export const atualizarOfertaSchema = ofertaSchema.partial();

export const cupomSchema = z.object({
  ofertaId: z.string().uuid(),
  codigo: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/, 'Use letras, números, _ ou -'),
  tipo: z.enum(TIPOS_DESCONTO).default('percentual'),
  valor: z.coerce.number().positive().max(1_000_000),
  vigenciaInicio: dataIso.nullable().optional(),
  vigenciaFim: dataIso.nullable().optional(),
  limiteUsos: z.coerce.number().int().positive().max(1_000_000).nullable().optional(),
  estado: z.enum(ESTADOS_PUBLICACAO).default('rascunho'),
  descricao: z.string().trim().max(300).nullable().optional(),
}).superRefine((dados, ctx) => {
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

export type ProdutoEntrada = z.infer<typeof produtoSchema>;
export type OfertaEntrada = z.infer<typeof ofertaSchema>;
export type CupomEntrada = z.infer<typeof cupomSchema>;
export type TaxaEntrada = z.infer<typeof taxaSchema>;
