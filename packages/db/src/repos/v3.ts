import { query } from '../client';
import { salvarCondicao } from './catalogo';

export type CodigoFluxo = 'ton_convencional' | 'ton_pronta_entrega';

export interface CondicaoFluxoRow {
  id: string;
  codigo: CodigoFluxo;
  versao: number;
  produto_id: string | null;
  produto_codigo?: string | null;
  produto_nome?: string | null;
  valor_tabela: string | null;
  desconto_percentual: string;
  parcelas_max: number;
  juros_percentual: string;
  frete_gratis: boolean;
  prazo_min_dias: number | null;
  prazo_max_dias: number | null;
  link_contratacao: string | null;
  link_cartao: string | null;
  pix_chave_mascarada: string | null;
  pix_beneficiario: string | null;
  estoque: number;
  territorio: string[];
  aplicativos: Record<string, string>;
  canais: Record<string, string>;
  simulacao: boolean;
  publicada: boolean;
  vigencia_inicio: string;
  vigencia_fim: string | null;
  criado_por: string | null;
  criado_em: Date;
  publicado_em: Date | null;
}

const COLUNAS = `c.id, c.codigo, c.versao, c.produto_id, p.codigo as produto_codigo,
  p.nome as produto_nome, c.valor_tabela, c.desconto_percentual, c.parcelas_max,
  c.juros_percentual, c.frete_gratis, c.prazo_min_dias, c.prazo_max_dias,
  c.link_contratacao, c.link_cartao, c.pix_chave_mascarada, c.pix_beneficiario,
  c.estoque, c.territorio, c.aplicativos, c.canais, c.simulacao, c.publicada,
  c.vigencia_inicio, c.vigencia_fim, c.criado_por, c.criado_em, c.publicado_em`;

export async function listarCondicoesFluxo(): Promise<CondicaoFluxoRow[]> {
  const { rows } = await query<CondicaoFluxoRow>(
    `select ${COLUNAS} from condicoes_fluxo c
     left join produtos p on p.id = c.produto_id
     order by c.codigo, c.versao desc`,
  );
  return rows;
}

/** Retorna somente a versão publicada e vigente mais recente do fluxo. */
export async function buscarCondicaoFluxo(
  codigo: CodigoFluxo,
  hoje: string,
  produtoId?: string | null,
): Promise<CondicaoFluxoRow | null> {
  const { rows } = await query<CondicaoFluxoRow>(
    `select ${COLUNAS} from condicoes_fluxo c
     left join produtos p on p.id = c.produto_id
     where c.codigo = $1 and c.publicada
       and c.vigencia_inicio <= $2::date and (c.vigencia_fim is null or c.vigencia_fim >= $2::date)
       and ($3::uuid is null or c.produto_id = $3::uuid)
     order by c.versao desc limit 1`,
    [codigo, hoje, produtoId ?? null],
  );
  return rows[0] ?? null;
}

/**
 * Última versão publicada e vigente por fluxo e produto. É a fonte única dos
 * preços, descontos, parcelas e links do conjunto V3; versões antigas ficam no
 * histórico e não participam da decisão.
 */
export async function listarCondicoesVigentes(hoje: string): Promise<CondicaoFluxoRow[]> {
  const { rows } = await query<CondicaoFluxoRow>(
    `select distinct on (c.codigo, c.produto_id) ${COLUNAS}
       from condicoes_fluxo c
       left join produtos p on p.id = c.produto_id
      where c.publicada
        and c.vigencia_inicio <= $1::date
        and (c.vigencia_fim is null or c.vigencia_fim >= $1::date)
      order by c.codigo, c.produto_id, c.versao desc`,
    [hoje],
  );
  return rows;
}

export async function salvarCondicaoFluxo(dados: {
  id?: string | null;
  codigo: CodigoFluxo;
  produtoId: string | null;
  valorTabela: number | null;
  descontoPercentual: number;
  parcelasMax: number;
  jurosPercentual: number;
  freteGratis: boolean;
  prazoMinDias: number | null;
  prazoMaxDias: number | null;
  linkContratacao: string | null;
  linkCartao: string | null;
  pixChaveMascarada: string | null;
  pixBeneficiario: string | null;
  territorio: string[];
  aplicativos: Record<string, string>;
  canais: Record<string, string>;
  simulacao: boolean;
  vigenciaInicio: string;
  vigenciaFim: string | null;
  publicada: boolean;
  criadoPor: string | null;
}): Promise<CondicaoFluxoRow> {
  const { rows } = await query<CondicaoFluxoRow>(
    `insert into condicoes_fluxo (
       codigo, versao, produto_id, valor_tabela, desconto_percentual, parcelas_max,
       juros_percentual, frete_gratis, prazo_min_dias, prazo_max_dias, link_contratacao,
       link_cartao, pix_chave_mascarada, pix_beneficiario, territorio, aplicativos, canais,
       simulacao, publicada, vigencia_inicio, vigencia_fim, criado_por, publicado_em
     ) values (
       $1, (select coalesce(max(versao), 0) + 1 from condicoes_fluxo where codigo = $1),
       $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb,
       $16::jsonb, $17, $18, $19, $20, $21, case when $18 then now() else null end
     ) returning id, codigo, versao, produto_id, valor_tabela, desconto_percentual,
       parcelas_max, juros_percentual, frete_gratis, prazo_min_dias, prazo_max_dias,
       link_contratacao, link_cartao, pix_chave_mascarada, pix_beneficiario, estoque,
       territorio, aplicativos, canais, simulacao, publicada, vigencia_inicio, vigencia_fim,
       criado_por, criado_em, publicado_em`,
    [
      dados.codigo, dados.produtoId, dados.valorTabela, dados.descontoPercentual,
      dados.parcelasMax, dados.jurosPercentual, dados.freteGratis, dados.prazoMinDias,
      dados.prazoMaxDias, dados.linkContratacao, dados.linkCartao, dados.pixChaveMascarada,
      dados.pixBeneficiario, JSON.stringify(dados.territorio), JSON.stringify(dados.aplicativos),
      JSON.stringify(dados.canais), dados.simulacao, dados.publicada, dados.vigenciaInicio,
      dados.vigenciaFim, dados.criadoPor,
    ],
  );
  const inserida = rows[0]!;
  // Espelha na fonte canônica do catálogo para que todas as ferramentas consultem o mesmo valor vigente.
  if (dados.produtoId) {
    await salvarCondicao({
      produtoId: dados.produtoId,
      modalidade: dados.codigo,
      valorTabela: dados.valorTabela,
      tipoDesconto: 'percentual',
      descontoPercentual: dados.descontoPercentual,
      parcelasMax: dados.parcelasMax,
      jurosPercentual: dados.jurosPercentual,
      freteGratis: dados.freteGratis,
      prazoMinDias: dados.prazoMinDias,
      prazoMaxDias: dados.prazoMaxDias,
      linkContratacao: dados.linkContratacao,
      linkCartao: dados.linkCartao,
      pixChaveMascarada: dados.pixChaveMascarada,
      pixBeneficiario: dados.pixBeneficiario,
      territorio: dados.territorio,
      aplicativos: dados.aplicativos,
      canais: dados.canais,
      simulacao: dados.simulacao,
      estado: dados.publicada ? 'publicado' : 'rascunho',
      vigenciaInicio: dados.vigenciaInicio,
      vigenciaFim: dados.vigenciaFim,
      origemMigracao: 'manual',
      condicaoV3Id: inserida.id,
      atorId: dados.criadoPor,
      motivo: 'atualização de condição comercial via repositório V3 (espelhada no catálogo canônico)',
    });
  }
  return inserida;
}

export async function obterEstoque(produtoId: string): Promise<{ quantidade: number; reservado: number; disponivel: number }> {
  const { rows } = await query<{ quantidade: number; reservado: number }>(
    'select quantidade, reservado from estoque_produtos where produto_id = $1', [produtoId],
  );
  const row = rows[0];
  const quantidade = Number(row?.quantidade ?? 0);
  const reservado = Number(row?.reservado ?? 0);
  return { quantidade, reservado, disponivel: Math.max(0, quantidade - reservado) };
}

export async function definirEstoque(produtoId: string, quantidade: number): Promise<void> {
  await query(
    `insert into estoque_produtos (produto_id, quantidade, reservado) values ($1, $2, 0)
     on conflict (produto_id) do update set quantidade = excluded.quantidade, atualizado_em = now()
     where estoque_produtos.reservado <= excluded.quantidade`,
    [produtoId, Math.max(0, Math.trunc(quantidade))],
  );
}

export async function registrarEventoComercial(dados: {
  leadId: string | null;
  sessaoId: string | null;
  pedidoId?: string | null;
  tipo: string;
  dados?: Record<string, unknown>;
  executor?: { query: typeof query };
}): Promise<void> {
  const executor = dados.executor ?? { query };
  await executor.query(
    `insert into eventos_comerciais (lead_id, sessao_teste_id, pedido_id, tipo, dados)
     values ($1, $2, $3, $4, $5::jsonb)`,
    [dados.leadId, dados.sessaoId, dados.pedidoId ?? null, dados.tipo, JSON.stringify(dados.dados ?? {})],
  );
}
