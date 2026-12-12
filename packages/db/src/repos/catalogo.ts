import type { PoolClient } from 'pg';
import { query, withTransaction } from '../client';

export type ModalidadeCatalogo = 'ton_convencional' | 'ton_pronta_entrega' | 'stone_pre_venda' | 'outra';
export type TipoDescontoCatalogo = 'percentual' | 'nominal';
export type EstadoPublicacao = 'rascunho' | 'publicado' | 'inativo';

export interface CatalogoCondicaoRow {
  id: string;
  produto_id: string;
  produto_codigo?: string;
  produto_nome?: string;
  produto_marca?: string;
  modalidade: ModalidadeCatalogo;
  rotulo_modalidade: string | null;
  referencia_condicao_id: string | null;
  compartilhar_link: boolean;
  valor_tabela: string | null;
  tipo_desconto: TipoDescontoCatalogo;
  desconto_percentual: string;
  desconto_valor: string;
  valor_final: string | null;
  parcelas_max: number;
  condicoes_parcelamento: string | null;
  juros_percentual: string;
  link_contratacao: string | null;
  link_contratacao_efetivo?: string | null;
  link_cartao: string | null;
  link_cartao_efetivo?: string | null;
  cupom: string | null;
  frete_gratis: boolean;
  frete_valor: string;
  condicoes_entrega: string | null;
  prazo_min_dias: number | null;
  prazo_max_dias: number | null;
  pix_chave_mascarada: string | null;
  pix_beneficiario: string | null;
  territorio: string[];
  aplicativos: Record<string, string>;
  canais: Record<string, string>;
  simulacao: boolean;
  estado: EstadoPublicacao;
  vigencia_inicio: string | null;
  vigencia_fim: string | null;
  versao_atual: number;
  origem_migracao: string | null;
  oferta_legada_id: string | null;
  condicao_v3_id: string | null;
  criado_por: string | null;
  atualizado_por: string | null;
  criado_em: Date;
  atualizado_em: Date;
  publicado_em: Date | null;
}

export interface CatalogoCondicaoVersaoRow {
  id: string;
  condicao_id: string;
  produto_id: string;
  modalidade: string;
  versao: number;
  estado: EstadoPublicacao;
  valor_final: string | null;
  dados: Record<string, unknown>;
  motivo: string | null;
  criada_por: string | null;
  autor?: string | null;
  criada_em: Date;
}

export interface CampoDivergente {
  campo: string;
  valorOferta: unknown;
  valorV3: unknown;
}

export interface CatalogoConflitoRow {
  id: string;
  produto_id: string;
  produto_codigo?: string;
  produto_nome?: string;
  modalidade: string;
  status: 'pendente' | 'resolvido';
  campos_divergentes: CampoDivergente[];
  oferta_legada_id: string | null;
  condicao_v3_id: string | null;
  snapshot_oferta: Record<string, unknown>;
  snapshot_v3: Record<string, unknown>;
  origem_escolhida: 'oferta_legada' | 'condicao_v3' | 'personalizado' | null;
  resolucao: Record<string, unknown> | null;
  resolvido_por: string | null;
  resolvido_em: Date | null;
  criado_em: Date;
  atualizado_em: Date;
}

const COLUNAS = `
  c.id, c.produto_id, p.codigo as produto_codigo, p.nome as produto_nome, p.marca as produto_marca,
  c.modalidade, c.rotulo_modalidade, c.referencia_condicao_id, c.compartilhar_link,
  c.valor_tabela, c.tipo_desconto, c.desconto_percentual, c.desconto_valor, c.valor_final,
  c.parcelas_max, c.condicoes_parcelamento, c.juros_percentual,
  c.link_contratacao,
  coalesce(nullif(btrim(c.link_contratacao), ''), case when c.compartilhar_link then ref.link_contratacao else null end) as link_contratacao_efetivo,
  c.link_cartao,
  coalesce(nullif(btrim(c.link_cartao), ''), case when c.compartilhar_link then ref.link_cartao else null end) as link_cartao_efetivo,
  c.cupom, c.frete_gratis, c.frete_valor, c.condicoes_entrega,
  c.prazo_min_dias, c.prazo_max_dias, c.pix_chave_mascarada, c.pix_beneficiario,
  c.territorio, c.aplicativos, c.canais, c.simulacao, c.estado,
  c.vigencia_inicio::text as vigencia_inicio, c.vigencia_fim::text as vigencia_fim,
  c.versao_atual, c.origem_migracao, c.oferta_legada_id, c.condicao_v3_id,
  c.criado_por, c.atualizado_por, c.criado_em, c.atualizado_em, c.publicado_em
`;

export function linkEfetivo(c: Pick<CatalogoCondicaoRow, 'link_contratacao' | 'link_contratacao_efetivo'>): string | null {
  return c.link_contratacao_efetivo ?? c.link_contratacao ?? null;
}

export function linkCartaoEfetivo(c: Pick<CatalogoCondicaoRow, 'link_cartao' | 'link_cartao_efetivo'>): string | null {
  return c.link_cartao_efetivo ?? c.link_cartao ?? null;
}

function dataParaSql(valor: unknown): string | null {
  if (!valor) return null;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    return valor.toISOString().slice(0, 10);
  }
  const texto = String(valor).trim();
  if (!texto) return null;
  const iso = texto.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1]!;
  const parsed = new Date(texto);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return null;
}

export async function listarCondicoes(produtoId?: string): Promise<CatalogoCondicaoRow[]> {
  const { rows } = await query<CatalogoCondicaoRow>(
    `select ${COLUNAS}
     from catalogo_condicoes c
     join produtos p on p.id = c.produto_id
     left join catalogo_condicoes ref on ref.id = c.referencia_condicao_id
     ${produtoId ? 'where c.produto_id = $1' : ''}
     order by p.prioridade, p.nome, c.modalidade`,
    produtoId ? [produtoId] : [],
  );
  return rows;
}

export async function buscarCondicao(id: string): Promise<CatalogoCondicaoRow | null> {
  const { rows } = await query<CatalogoCondicaoRow>(
    `select ${COLUNAS}
     from catalogo_condicoes c
     join produtos p on p.id = c.produto_id
     left join catalogo_condicoes ref on ref.id = c.referencia_condicao_id
     where c.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function buscarCondicaoPorProdutoModalidade(
  produtoId: string,
  modalidade: ModalidadeCatalogo,
): Promise<CatalogoCondicaoRow | null> {
  const { rows } = await query<CatalogoCondicaoRow>(
    `select ${COLUNAS}
     from catalogo_condicoes c
     join produtos p on p.id = c.produto_id
     left join catalogo_condicoes ref on ref.id = c.referencia_condicao_id
     where c.produto_id = $1 and c.modalidade = $2`,
    [produtoId, modalidade],
  );
  return rows[0] ?? null;
}

export async function temConflitoPendente(produtoId: string, modalidade: ModalidadeCatalogo): Promise<boolean> {
  const { rows } = await query<{ existe: boolean }>(
    `select exists(
       select 1 from catalogo_conflitos
       where produto_id = $1 and modalidade = $2 and status = 'pendente'
     ) as existe`,
    [produtoId, modalidade],
  );
  return Boolean(rows[0]?.existe);
}

/**
 * Fonte comercial canônica única: retorna a condição publicada e vigente para
 * (produtoId, modalidade), bloqueando silenciosamente qualquer item que ainda
 * possua conflito pendente entre fontes legadas.
 */
export async function buscarCondicaoVigente(
  produtoId: string,
  modalidade: ModalidadeCatalogo,
  hoje: string,
): Promise<{ condicao: CatalogoCondicaoRow | null; conflitoPendente: boolean }> {
  const conflito = await temConflitoPendente(produtoId, modalidade);
  if (conflito) {
    return { condicao: null, conflitoPendente: true };
  }
  const { rows } = await query<CatalogoCondicaoRow>(
    `select ${COLUNAS}
     from catalogo_condicoes c
     join produtos p on p.id = c.produto_id
     left join catalogo_condicoes ref on ref.id = c.referencia_condicao_id
     where c.produto_id = $1
       and c.modalidade = $2
       and c.estado = 'publicado'
       and p.ativo = true
       and (c.vigencia_inicio is null or c.vigencia_inicio <= $3::date)
       and (c.vigencia_fim is null or c.vigencia_fim >= $3::date)
     limit 1`,
    [produtoId, modalidade, hoje],
  );
  return { condicao: rows[0] ?? null, conflitoPendente: false };
}

/**
 * Lista todas as condições canônicas publicadas, vigentes e livres de conflito.
 * Usada por Maria Clara, Laboratório, Homologação, Validador, Motor de permissões e CRM.
 */
export async function listarCondicoesVigentes(
  hoje: string,
  modalidade?: ModalidadeCatalogo,
): Promise<CatalogoCondicaoRow[]> {
  const params: unknown[] = [hoje];
  let filtroModalidade = '';
  if (modalidade) {
    params.push(modalidade);
    filtroModalidade = `and c.modalidade = $${params.length}`;
  }
  const { rows } = await query<CatalogoCondicaoRow>(
    `select ${COLUNAS}
     from catalogo_condicoes c
     join produtos p on p.id = c.produto_id
     left join catalogo_condicoes ref on ref.id = c.referencia_condicao_id
     where c.estado = 'publicado'
       and p.ativo = true
       and (c.vigencia_inicio is null or c.vigencia_inicio <= $1::date)
       and (c.vigencia_fim is null or c.vigencia_fim >= $1::date)
       and not exists (
         select 1 from catalogo_conflitos cf
         where cf.produto_id = c.produto_id and cf.modalidade = c.modalidade and cf.status = 'pendente'
       )
       ${filtroModalidade}
     order by p.prioridade, p.nome, c.modalidade`,
    params,
  );
  return rows;
}

async function congelarVersao(
  client: PoolClient,
  condicaoId: string,
  atorId: string | null,
  motivo: string | null,
): Promise<CatalogoCondicaoVersaoRow> {
  const { rows } = await client.query<CatalogoCondicaoRow>(
    `select ${COLUNAS}
     from catalogo_condicoes c
     join produtos p on p.id = c.produto_id
     left join catalogo_condicoes ref on ref.id = c.referencia_condicao_id
     where c.id = $1`,
    [condicaoId],
  );
  const condicao = rows[0];
  if (!condicao) throw new Error('Condição comercial não encontrada');

  const cupons = await client.query(
    `select id, codigo, tipo, valor, vigencia_inicio, vigencia_fim, estado
     from cupons where (condicao_id = $1 or produto_id = $2) and estado = 'publicado'`,
    [condicaoId, condicao.produto_id],
  );

  const proxima = await client.query<{ versao: number }>(
    'select coalesce(max(versao), 0) + 1 as versao from catalogo_condicoes_versoes where condicao_id = $1',
    [condicaoId],
  );
  const versao = proxima.rows[0]!.versao;

  await client.query('update catalogo_condicoes set versao_atual = $2 where id = $1', [condicaoId, versao]);

  const dados = {
    produto: {
      id: condicao.produto_id,
      codigo: condicao.produto_codigo,
      nome: condicao.produto_nome,
      marca: condicao.produto_marca,
    },
    condicao: {
      id: condicao.id,
      modalidade: condicao.modalidade,
      rotuloModalidade: condicao.rotulo_modalidade,
      referenciaCondicaoId: condicao.referencia_condicao_id,
      compartilharLink: condicao.compartilhar_link,
      valorTabela: condicao.valor_tabela,
      tipoDesconto: condicao.tipo_desconto,
      descontoPercentual: condicao.desconto_percentual,
      descontoValor: condicao.desconto_valor,
      valorFinal: condicao.valor_final,
      parcelasMax: condicao.parcelas_max,
      condicoesParcelamento: condicao.condicoes_parcelamento,
      jurosPercentual: condicao.juros_percentual,
      linkContratacao: condicao.link_contratacao,
      linkContratacaoEfetivo: condicao.link_contratacao_efetivo,
      linkCartao: condicao.link_cartao,
      linkCartaoEfetivo: condicao.link_cartao_efetivo,
      cupom: condicao.cupom,
      freteGratis: condicao.frete_gratis,
      freteValor: condicao.frete_valor,
      condicoesEntrega: condicao.condicoes_entrega,
      prazoMinDias: condicao.prazo_min_dias,
      prazoMaxDias: condicao.prazo_max_dias,
      vigenciaInicio: condicao.vigencia_inicio,
      vigenciaFim: condicao.vigencia_fim,
      estado: condicao.estado,
      simulacao: condicao.simulacao,
    },
    cupons: cupons.rows,
    congeladaEm: new Date().toISOString(),
  };

  const inserida = await client.query<CatalogoCondicaoVersaoRow>(
    `insert into catalogo_condicoes_versoes
       (condicao_id, produto_id, modalidade, versao, estado, valor_final, dados, motivo, criada_por)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
     returning *`,
    [
      condicaoId, condicao.produto_id, condicao.modalidade, versao,
      condicao.estado, condicao.valor_final, JSON.stringify(dados), motivo, atorId,
    ],
  );
  return inserida.rows[0]!;
}

export interface SalvarCondicaoInput {
  produtoId: string;
  modalidade: ModalidadeCatalogo;
  rotuloModalidade?: string | null;
  referenciaCondicaoId?: string | null;
  compartilharLink?: boolean;
  valorTabela?: number | null;
  tipoDesconto?: TipoDescontoCatalogo;
  descontoPercentual?: number;
  descontoValor?: number;
  parcelasMax?: number;
  condicoesParcelamento?: string | null;
  jurosPercentual?: number;
  linkContratacao?: string | null;
  linkCartao?: string | null;
  cupom?: string | null;
  freteGratis?: boolean;
  freteValor?: number;
  condicoesEntrega?: string | null;
  prazoMinDias?: number | null;
  prazoMaxDias?: number | null;
  pixChaveMascarada?: string | null;
  pixBeneficiario?: string | null;
  territorio?: string[];
  aplicativos?: Record<string, string>;
  canais?: Record<string, string>;
  simulacao?: boolean;
  estado?: EstadoPublicacao;
  vigenciaInicio?: string | null;
  vigenciaFim?: string | null;
  origemMigracao?: string | null;
  ofertaLegadaId?: string | null;
  condicaoV3Id?: string | null;
  atorId: string | null;
  motivo?: string | null;
}

export async function salvarCondicao(dados: SalvarCondicaoInput): Promise<{
  condicao: CatalogoCondicaoRow;
  versao: CatalogoCondicaoVersaoRow;
}> {
  return withTransaction(async (client) => {
    const tipoDesconto: TipoDescontoCatalogo = dados.tipoDesconto ?? 'percentual';
    const estado: EstadoPublicacao = dados.estado ?? 'rascunho';

    const existente = await client.query<{ id: string }>(
      'select id from catalogo_condicoes where produto_id = $1 and modalidade = $2 for update',
      [dados.produtoId, dados.modalidade],
    );

    let condicaoId: string;
    if (existente.rows[0]) {
      condicaoId = existente.rows[0].id;
      await client.query(
        `update catalogo_condicoes set
           rotulo_modalidade = $2,
           referencia_condicao_id = $3,
           compartilhar_link = $4,
           valor_tabela = $5,
           tipo_desconto = $6,
           desconto_percentual = $7,
           desconto_valor = $8,
           parcelas_max = $9,
           condicoes_parcelamento = $10,
           juros_percentual = $11,
           link_contratacao = $12,
           link_cartao = $13,
           cupom = $14,
           frete_gratis = $15,
           frete_valor = $16,
           condicoes_entrega = $17,
           prazo_min_dias = $18,
           prazo_max_dias = $19,
           pix_chave_mascarada = $20,
           pix_beneficiario = $21,
           territorio = $22::jsonb,
           aplicativos = $23::jsonb,
           canais = $24::jsonb,
           simulacao = $25,
           estado = $26::estado_publicacao,
           vigencia_inicio = $27::date,
           vigencia_fim = $28::date,
           origem_migracao = coalesce($29, origem_migracao),
           atualizado_por = $30,
           publicado_em = case when $26 = 'publicado' then coalesce(publicado_em, now()) else publicado_em end
         where id = $1`,
        [
          condicaoId,
          dados.rotuloModalidade ?? null,
          dados.referenciaCondicaoId ?? null,
          dados.compartilharLink ?? false,
          dados.valorTabela ?? null,
          tipoDesconto,
          dados.descontoPercentual ?? 0,
          dados.descontoValor ?? 0,
          dados.parcelasMax ?? 12,
          dados.condicoesParcelamento ?? null,
          dados.jurosPercentual ?? 0,
          dados.linkContratacao ?? null,
          dados.linkCartao ?? null,
          dados.cupom ?? null,
          dados.freteGratis ?? false,
          dados.freteValor ?? 0,
          dados.condicoesEntrega ?? null,
          dados.prazoMinDias ?? null,
          dados.prazoMaxDias ?? null,
          dados.pixChaveMascarada ?? null,
          dados.pixBeneficiario ?? null,
          JSON.stringify(dados.territorio ?? []),
          JSON.stringify(dados.aplicativos ?? {}),
          JSON.stringify(dados.canais ?? {}),
          dados.simulacao ?? false,
          estado,
          dataParaSql(dados.vigenciaInicio),
          dataParaSql(dados.vigenciaFim),
          dados.origemMigracao ?? 'manual',
          dados.atorId,
        ],
      );
    } else {
      const inserida = await client.query<{ id: string }>(
        `insert into catalogo_condicoes (
           produto_id, modalidade, rotulo_modalidade, referencia_condicao_id, compartilhar_link,
           valor_tabela, tipo_desconto, desconto_percentual, desconto_valor, parcelas_max,
           condicoes_parcelamento, juros_percentual, link_contratacao, link_cartao, cupom,
           frete_gratis, frete_valor, condicoes_entrega, prazo_min_dias, prazo_max_dias,
           pix_chave_mascarada, pix_beneficiario, territorio, aplicativos, canais, simulacao,
           estado, vigencia_inicio, vigencia_fim, origem_migracao, oferta_legada_id,
           condicao_v3_id, criado_por, atualizado_por, publicado_em
         ) values (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15,
           $16, $17, $18, $19, $20,
           $21, $22, $23::jsonb, $24::jsonb, $25::jsonb, $26,
           $27::estado_publicacao, $28::date, $29::date, $30, $31,
           $32, $33, $33, case when $27 = 'publicado' then now() else null end
         ) returning id`,
        [
          dados.produtoId,
          dados.modalidade,
          dados.rotuloModalidade ?? null,
          dados.referenciaCondicaoId ?? null,
          dados.compartilharLink ?? false,
          dados.valorTabela ?? null,
          tipoDesconto,
          dados.descontoPercentual ?? 0,
          dados.descontoValor ?? 0,
          dados.parcelasMax ?? 12,
          dados.condicoesParcelamento ?? null,
          dados.jurosPercentual ?? 0,
          dados.linkContratacao ?? null,
          dados.linkCartao ?? null,
          dados.cupom ?? null,
          dados.freteGratis ?? false,
          dados.freteValor ?? 0,
          dados.condicoesEntrega ?? null,
          dados.prazoMinDias ?? null,
          dados.prazoMaxDias ?? null,
          dados.pixChaveMascarada ?? null,
          dados.pixBeneficiario ?? null,
          JSON.stringify(dados.territorio ?? []),
          JSON.stringify(dados.aplicativos ?? {}),
          JSON.stringify(dados.canais ?? {}),
          dados.simulacao ?? false,
          estado,
          dataParaSql(dados.vigenciaInicio),
          dataParaSql(dados.vigenciaFim),
          dados.origemMigracao ?? 'manual',
          dados.ofertaLegadaId ?? null,
          dados.condicaoV3Id ?? null,
          dados.atorId,
        ],
      );
      condicaoId = inserida.rows[0]!.id;
    }

    // Se o administrador salvou explicitamente uma condição pelo catálogo unificado,
    // um eventual conflito pendente da mesma modalidade fica resolvido como escolha manual.
    if (dados.origemMigracao !== 'oferta_legada' && dados.origemMigracao !== 'condicao_v3') {
      await client.query(
        `update catalogo_conflitos
         set status = 'resolvido',
             origem_escolhida = coalesce(origem_escolhida, 'personalizado'),
             resolucao = coalesce(resolucao, jsonb_build_object('condicaoId', $3::text, 'motivo', 'atualização explícita no catálogo unificado')),
             resolvido_por = coalesce(resolvido_por, $4),
             resolvido_em = coalesce(resolvido_em, now())
         where produto_id = $1 and modalidade = $2 and status = 'pendente'`,
        [dados.produtoId, dados.modalidade, condicaoId, dados.atorId],
      );
    }

    const versao = await congelarVersao(
      client,
      condicaoId,
      dados.atorId,
      dados.motivo ?? (estado === 'publicado' ? 'publicação de condição comercial' : 'atualização de condição comercial'),
    );

    const { rows } = await client.query<CatalogoCondicaoRow>(
      `select ${COLUNAS}
       from catalogo_condicoes c
       join produtos p on p.id = c.produto_id
       left join catalogo_condicoes ref on ref.id = c.referencia_condicao_id
       where c.id = $1`,
      [condicaoId],
    );

    return { condicao: rows[0]!, versao };
  });
}

export async function definirEstadoCondicao(
  id: string,
  estado: EstadoPublicacao,
  atorId: string | null,
  motivo?: string | null,
): Promise<{ condicao: CatalogoCondicaoRow; versao: CatalogoCondicaoVersaoRow } | null> {
  return withTransaction(async (client) => {
    const atual = await client.query<{ id: string }>(
      'select id from catalogo_condicoes where id = $1 for update',
      [id],
    );
    if (!atual.rows[0]) return null;

    await client.query(
      `update catalogo_condicoes
       set estado = $2::estado_publicacao,
           atualizado_por = $3,
           publicado_em = case when $2 = 'publicado' then now() else publicado_em end
       where id = $1`,
      [id, estado, atorId],
    );

    const versao = await congelarVersao(
      client,
      id,
      atorId,
      motivo ?? `alteração de estado para ${estado}`,
    );

    const { rows } = await client.query<CatalogoCondicaoRow>(
      `select ${COLUNAS}
       from catalogo_condicoes c
       join produtos p on p.id = c.produto_id
       left join catalogo_condicoes ref on ref.id = c.referencia_condicao_id
       where c.id = $1`,
      [id],
    );
    return { condicao: rows[0]!, versao };
  });
}

export async function listarVersoesCondicao(
  produtoId: string,
  modalidade?: ModalidadeCatalogo,
): Promise<CatalogoCondicaoVersaoRow[]> {
  const params: unknown[] = [produtoId];
  let filtro = '';
  if (modalidade) {
    params.push(modalidade);
    filtro = `and v.modalidade = $${params.length}`;
  }
  const { rows } = await query<CatalogoCondicaoVersaoRow>(
    `select v.*, pf.nome as autor
     from catalogo_condicoes_versoes v
     left join perfis pf on pf.id = v.criada_por
     where v.produto_id = $1 ${filtro}
     order by v.criada_em desc, v.versao desc
     limit 100`,
    params,
  );
  return rows;
}

export async function buscarUltimaVersao(condicaoId: string): Promise<CatalogoCondicaoVersaoRow | null> {
  const { rows } = await query<CatalogoCondicaoVersaoRow>(
    `select * from catalogo_condicoes_versoes where condicao_id = $1 order by versao desc limit 1`,
    [condicaoId],
  );
  return rows[0] ?? null;
}

export async function listarConflitos(status?: 'pendente' | 'resolvido'): Promise<CatalogoConflitoRow[]> {
  const { rows } = await query<CatalogoConflitoRow>(
    `select cf.*, p.codigo as produto_codigo, p.nome as produto_nome
     from catalogo_conflitos cf
     join produtos p on p.id = cf.produto_id
     ${status ? 'where cf.status = $1' : ''}
     order by case cf.status when 'pendente' then 0 else 1 end, p.prioridade, cf.criado_em desc`,
    status ? [status] : [],
  );
  return rows;
}

export async function buscarConflito(id: string): Promise<CatalogoConflitoRow | null> {
  const { rows } = await query<CatalogoConflitoRow>(
    `select cf.*, p.codigo as produto_codigo, p.nome as produto_nome
     from catalogo_conflitos cf
     join produtos p on p.id = cf.produto_id
     where cf.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function resolverConflito(dados: {
  conflitoId: string;
  origemEscolhida: 'oferta_legada' | 'condicao_v3' | 'personalizado';
  publicar: boolean;
  motivo?: string | null;
  personalizado?: Partial<SalvarCondicaoInput>;
  atorId: string | null;
}): Promise<{ conflito: CatalogoConflitoRow; condicao: CatalogoCondicaoRow; versao: CatalogoCondicaoVersaoRow }> {
  const conflito = await buscarConflito(dados.conflitoId);
  if (!conflito) throw new Error('CONFLITO_NAO_ENCONTRADO');

  const snapOf = conflito.snapshot_oferta ?? {};
  const snapV3 = conflito.snapshot_v3 ?? {};
  const estadoAlvo: EstadoPublicacao = dados.publicar ? 'publicado' : 'rascunho';

  let payload: SalvarCondicaoInput;
  if (dados.origemEscolhida === 'oferta_legada') {
    payload = {
      produtoId: conflito.produto_id,
      modalidade: conflito.modalidade as ModalidadeCatalogo,
      valorTabela: snapOf.valorTabela != null ? Number(snapOf.valorTabela) : null,
      tipoDesconto: 'percentual',
      descontoPercentual: Number(snapOf.descontoPercentual ?? 0),
      parcelasMax: Number(snapOf.parcelasMax ?? 12),
      linkContratacao: (snapOf.linkContratacao as string | null) ?? null,
      cupom: (snapOf.cupom as string | null) ?? null,
      vigenciaInicio: (snapOf.vigenciaInicio as string | null) ?? null,
      vigenciaFim: (snapOf.vigenciaFim as string | null) ?? null,
      estado: estadoAlvo,
      origemMigracao: 'resolucao_conflito',
      ofertaLegadaId: conflito.oferta_legada_id,
      condicaoV3Id: conflito.condicao_v3_id,
      atorId: dados.atorId,
      motivo: dados.motivo ?? 'resolução de conflito: prevaleceu oferta do Catálogo',
    };
  } else if (dados.origemEscolhida === 'condicao_v3') {
    payload = {
      produtoId: conflito.produto_id,
      modalidade: conflito.modalidade as ModalidadeCatalogo,
      valorTabela: snapV3.valorTabela != null ? Number(snapV3.valorTabela) : null,
      tipoDesconto: 'percentual',
      descontoPercentual: Number(snapV3.descontoPercentual ?? 0),
      parcelasMax: Number(snapV3.parcelasMax ?? 12),
      jurosPercentual: Number(snapV3.jurosPercentual ?? 0),
      linkContratacao: (snapV3.linkContratacao as string | null) ?? null,
      linkCartao: (snapV3.linkCartao as string | null) ?? null,
      freteGratis: Boolean(snapV3.freteGratis ?? false),
      prazoMinDias: snapV3.prazoMinDias != null ? Number(snapV3.prazoMinDias) : null,
      prazoMaxDias: snapV3.prazoMaxDias != null ? Number(snapV3.prazoMaxDias) : null,
      simulacao: Boolean(snapV3.simulacao ?? false),
      vigenciaInicio: (snapV3.vigenciaInicio as string | null) ?? null,
      vigenciaFim: (snapV3.vigenciaFim as string | null) ?? null,
      estado: estadoAlvo,
      origemMigracao: 'resolucao_conflito',
      ofertaLegadaId: conflito.oferta_legada_id,
      condicaoV3Id: conflito.condicao_v3_id,
      atorId: dados.atorId,
      motivo: dados.motivo ?? 'resolução de conflito: prevaleceu condição V3',
    };
  } else {
    const p = dados.personalizado ?? {};
    payload = {
      produtoId: conflito.produto_id,
      modalidade: conflito.modalidade as ModalidadeCatalogo,
      valorTabela: p.valorTabela ?? (snapV3.valorTabela != null ? Number(snapV3.valorTabela) : snapOf.valorTabela != null ? Number(snapOf.valorTabela) : null),
      tipoDesconto: p.tipoDesconto ?? 'percentual',
      descontoPercentual: p.descontoPercentual ?? 0,
      descontoValor: p.descontoValor ?? 0,
      parcelasMax: p.parcelasMax ?? 12,
      condicoesParcelamento: p.condicoesParcelamento ?? null,
      jurosPercentual: p.jurosPercentual ?? 0,
      linkContratacao: p.linkContratacao ?? null,
      linkCartao: p.linkCartao ?? null,
      cupom: p.cupom ?? null,
      freteGratis: p.freteGratis ?? false,
      freteValor: p.freteValor ?? 0,
      condicoesEntrega: p.condicoesEntrega ?? null,
      prazoMinDias: p.prazoMinDias ?? null,
      prazoMaxDias: p.prazoMaxDias ?? null,
      vigenciaInicio: p.vigenciaInicio ?? null,
      vigenciaFim: p.vigenciaFim ?? null,
      estado: estadoAlvo,
      origemMigracao: 'resolucao_conflito',
      ofertaLegadaId: conflito.oferta_legada_id,
      condicaoV3Id: conflito.condicao_v3_id,
      atorId: dados.atorId,
      motivo: dados.motivo ?? 'resolução de conflito: condição personalizada pelo administrador',
    };
  }

  const { condicao, versao } = await salvarCondicao(payload);

  await query(
    `update catalogo_conflitos
     set status = 'resolvido',
         origem_escolhida = $2,
         resolucao = $3::jsonb,
         resolvido_por = $4,
         resolvido_em = now()
     where id = $1`,
    [
      conflito.id,
      dados.origemEscolhida,
      JSON.stringify({
        condicaoId: condicao.id,
        versaoId: versao.id,
        versao: versao.versao,
        estado: condicao.estado,
        valorFinal: condicao.valor_final,
        motivo: dados.motivo ?? null,
      }),
      dados.atorId,
    ],
  );

  const atualizado = (await buscarConflito(conflito.id))!;
  return { conflito: atualizado, condicao, versao };
}

/**
 * Rotina idempotente de sincronização preservadora entre estruturas legadas
 * (ofertas e condicoes_fluxo) e o catálogo canônico.
 * Nunca sobrescreve condições canônicas já cadastradas nem conflitos resolvidos.
 */
export async function sincronizarCatalogoLegado(): Promise<{ migradas: number; conflitosDetectados: number }> {
  const { rows: produtos } = await query<{ id: string; codigo: string }>('select id, codigo from produtos');
  let migradas = 0;
  let conflitosDetectados = 0;

  for (const prod of produtos) {
    // 1) ton_pronta_entrega (exclusivo de condicoes_fluxo)
    const peExistente = await query<{ id: string }>(
      `select id from catalogo_condicoes where produto_id = $1 and modalidade = 'ton_pronta_entrega'`,
      [prod.id],
    );
    if (!peExistente.rows[0]) {
      const { rows: peRows } = await query<Record<string, unknown>>(
        `select * from condicoes_fluxo where codigo = 'ton_pronta_entrega' and produto_id = $1
         order by publicada desc, versao desc limit 1`,
        [prod.id],
      );
      const pe = peRows[0];
      if (pe) {
        const estado: EstadoPublicacao = pe.publicada ? 'publicado' : 'rascunho';
        await salvarCondicao({
          produtoId: prod.id,
          modalidade: 'ton_pronta_entrega',
          valorTabela: pe.valor_tabela != null ? Number(pe.valor_tabela) : null,
          tipoDesconto: 'percentual',
          descontoPercentual: Number(pe.desconto_percentual ?? 0),
          parcelasMax: Number(pe.parcelas_max ?? 12),
          jurosPercentual: Number(pe.juros_percentual ?? 0),
          linkContratacao: (pe.link_contratacao as string | null) ?? null,
          linkCartao: (pe.link_cartao as string | null) ?? null,
          freteGratis: Boolean(pe.frete_gratis),
          prazoMinDias: pe.prazo_min_dias != null ? Number(pe.prazo_min_dias) : null,
          prazoMaxDias: pe.prazo_max_dias != null ? Number(pe.prazo_max_dias) : null,
          pixChaveMascarada: (pe.pix_chave_mascarada as string | null) ?? null,
          pixBeneficiario: (pe.pix_beneficiario as string | null) ?? null,
          territorio: Array.isArray(pe.territorio) ? (pe.territorio as string[]) : [],
          aplicativos: (pe.aplicativos as Record<string, string>) ?? {},
          canais: (pe.canais as Record<string, string>) ?? {},
          simulacao: Boolean(pe.simulacao),
          estado,
          vigenciaInicio: dataParaSql(pe.vigencia_inicio),
          vigenciaFim: dataParaSql(pe.vigencia_fim),
          origemMigracao: 'condicao_v3',
          condicaoV3Id: String(pe.id),
          atorId: (pe.criado_por as string | null) ?? null,
          motivo: 'sincronização preservadora (condicao_v3)',
        });
        migradas += 1;
      }
    }

    // 2) ton_convencional (pode existir em ofertas e/ou condicoes_fluxo)
    const convExistente = await query<{ id: string }>(
      `select id from catalogo_condicoes where produto_id = $1 and modalidade = 'ton_convencional'`,
      [prod.id],
    );
    const conflitoExistente = await query<{ id: string }>(
      `select id from catalogo_conflitos where produto_id = $1 and modalidade = 'ton_convencional'`,
      [prod.id],
    );
    if (convExistente.rows[0] || conflitoExistente.rows[0]) continue;

    const { rows: ofRows } = await query<Record<string, unknown>>(
      `select * from ofertas where produto_id = $1
       order by case estado when 'publicado' then 1 when 'rascunho' then 2 else 3 end, atualizado_em desc
       limit 1`,
      [prod.id],
    );
    const { rows: v3Rows } = await query<Record<string, unknown>>(
      `select * from condicoes_fluxo where codigo = 'ton_convencional' and produto_id = $1
       order by publicada desc, versao desc limit 1`,
      [prod.id],
    );
    const of = ofRows[0];
    const v3 = v3Rows[0];

    if (of && !v3) {
      await salvarCondicao({
        produtoId: prod.id,
        modalidade: 'ton_convencional',
        valorTabela: Number(of.valor_tabela),
        tipoDesconto: 'percentual',
        descontoPercentual: Number(of.desconto_percentual ?? 0),
        parcelasMax: Number(of.parcelas_max ?? 12),
        linkContratacao: (of.link_contratacao as string | null) ?? null,
        cupom: (of.cupom as string | null) ?? null,
        estado: of.estado as EstadoPublicacao,
        vigenciaInicio: dataParaSql(of.vigencia_inicio),
        vigenciaFim: dataParaSql(of.vigencia_fim),
        origemMigracao: 'oferta_legada',
        ofertaLegadaId: String(of.id),
        atorId: null,
        motivo: 'sincronização preservadora (oferta_legada)',
      });
      migradas += 1;
    } else if (!of && v3) {
      await salvarCondicao({
        produtoId: prod.id,
        modalidade: 'ton_convencional',
        valorTabela: v3.valor_tabela != null ? Number(v3.valor_tabela) : null,
        tipoDesconto: 'percentual',
        descontoPercentual: Number(v3.desconto_percentual ?? 0),
        parcelasMax: Number(v3.parcelas_max ?? 12),
        jurosPercentual: Number(v3.juros_percentual ?? 0),
        linkContratacao: (v3.link_contratacao as string | null) ?? null,
        linkCartao: (v3.link_cartao as string | null) ?? null,
        freteGratis: Boolean(v3.frete_gratis),
        prazoMinDias: v3.prazo_min_dias != null ? Number(v3.prazo_min_dias) : null,
        prazoMaxDias: v3.prazo_max_dias != null ? Number(v3.prazo_max_dias) : null,
        simulacao: Boolean(v3.simulacao),
        estado: v3.publicada ? 'publicado' : 'rascunho',
        vigenciaInicio: dataParaSql(v3.vigencia_inicio),
        vigenciaFim: dataParaSql(v3.vigencia_fim),
        origemMigracao: 'condicao_v3',
        condicaoV3Id: String(v3.id),
        atorId: (v3.criado_por as string | null) ?? null,
        motivo: 'sincronização preservadora (condicao_v3)',
      });
      migradas += 1;
    } else if (of && v3) {
      const divergencias: CampoDivergente[] = [];
      const valOf = Number(of.valor_tabela);
      const valV3 = v3.valor_tabela != null ? Number(v3.valor_tabela) : null;
      const descOf = Number(of.desconto_percentual ?? 0);
      const descV3 = Number(v3.desconto_percentual ?? 0);
      const parcOf = Number(of.parcelas_max ?? 12);
      const parcV3 = Number(v3.parcelas_max ?? 12);
      const linkOf = String(of.link_contratacao ?? '').trim() || null;
      const linkV3 = String(v3.link_contratacao ?? '').trim() || null;

      if (valOf !== valV3) divergencias.push({ campo: 'valor_tabela', valorOferta: valOf, valorV3: valV3 });
      if (descOf !== descV3) divergencias.push({ campo: 'desconto_percentual', valorOferta: descOf, valorV3: descV3 });
      if (parcOf !== parcV3) divergencias.push({ campo: 'parcelas_max', valorOferta: parcOf, valorV3: parcV3 });
      if (linkOf !== linkV3) divergencias.push({ campo: 'link_contratacao', valorOferta: linkOf, valorV3: linkV3 });

      if (divergencias.length === 0) {
        const estado: EstadoPublicacao = of.estado === 'publicado' || v3.publicada ? 'publicado' : (of.estado as EstadoPublicacao);
        await salvarCondicao({
          produtoId: prod.id,
          modalidade: 'ton_convencional',
          valorTabela: valV3 ?? valOf,
          tipoDesconto: 'percentual',
          descontoPercentual: descV3,
          parcelasMax: parcV3,
          jurosPercentual: Number(v3.juros_percentual ?? 0),
          linkContratacao: linkV3 ?? linkOf,
          linkCartao: (v3.link_cartao as string | null) ?? null,
          cupom: (of.cupom as string | null) ?? null,
          freteGratis: Boolean(v3.frete_gratis),
          prazoMinDias: v3.prazo_min_dias != null ? Number(v3.prazo_min_dias) : null,
          prazoMaxDias: v3.prazo_max_dias != null ? Number(v3.prazo_max_dias) : null,
          simulacao: Boolean(v3.simulacao),
          estado,
          vigenciaInicio: dataParaSql(v3.vigencia_inicio) ?? dataParaSql(of.vigencia_inicio),
          vigenciaFim: dataParaSql(v3.vigencia_fim) ?? dataParaSql(of.vigencia_fim),
          origemMigracao: 'consolidado_sem_conflito',
          ofertaLegadaId: String(of.id),
          condicaoV3Id: String(v3.id),
          atorId: (v3.criado_por as string | null) ?? null,
          motivo: 'sincronização preservadora (fontes concordantes)',
        });
        migradas += 1;
      } else {
        await query(
          `insert into catalogo_conflitos (
             produto_id, modalidade, status, campos_divergentes,
             oferta_legada_id, condicao_v3_id, snapshot_oferta, snapshot_v3
           ) values ($1, 'ton_convencional', 'pendente', $2::jsonb, $3, $4, $5::jsonb, $6::jsonb)
           on conflict (produto_id, modalidade) do nothing`,
          [
            prod.id,
            JSON.stringify(divergencias),
            of.id,
            v3.id,
            JSON.stringify({
              id: of.id,
              valorTabela: valOf,
              descontoPercentual: descOf,
              valorFinal: Number(of.valor_final),
              parcelasMax: parcOf,
              linkContratacao: linkOf,
              cupom: of.cupom ?? null,
              estado: of.estado,
              vigenciaInicio: of.vigencia_inicio ?? null,
              vigenciaFim: of.vigencia_fim ?? null,
              atualizadoEm: of.atualizado_em,
            }),
            JSON.stringify({
              id: v3.id,
              versao: v3.versao,
              valorTabela: valV3,
              descontoPercentual: descV3,
              valorFinal: valV3 != null ? Number((valV3 * (1 - descV3 / 100)).toFixed(2)) : null,
              parcelasMax: parcV3,
              jurosPercentual: Number(v3.juros_percentual ?? 0),
              linkContratacao: linkV3,
              linkCartao: v3.link_cartao ?? null,
              freteGratis: Boolean(v3.frete_gratis),
              prazoMinDias: v3.prazo_min_dias ?? null,
              prazoMaxDias: v3.prazo_max_dias ?? null,
              estado: v3.publicada ? 'publicado' : 'rascunho',
              simulacao: Boolean(v3.simulacao),
              vigenciaInicio: v3.vigencia_inicio ?? null,
              vigenciaFim: v3.vigencia_fim ?? null,
              atualizadoEm: v3.publicado_em ?? v3.criado_em,
            }),
          ],
        );
        conflitosDetectados += 1;
      }
    }
  }

  return { migradas, conflitosDetectados };
}

export interface ResumoVersaoCatalogo {
  totalCondicoes: number;
  condicoesPublicadas: number;
  totalVersoes: number;
  conflitosPendentes: number;
  ultimaAtualizacao: string | null;
  assinatura: string;
}

export async function resumoVersaoCatalogo(): Promise<ResumoVersaoCatalogo> {
  const [{ rows: condRows }, { rows: verRows }, { rows: confRows }] = await Promise.all([
    query<{ total: string; publicadas: string; ultima: Date | null }>(
      `select count(*)::text as total,
              count(*) filter (where estado = 'publicado')::text as publicadas,
              max(atualizado_em) as ultima
       from catalogo_condicoes`,
    ),
    query<{ total: string; max_id: string | null }>(
      `select count(*)::text as total, max(versao)::text as max_id from catalogo_condicoes_versoes`,
    ),
    query<{ pendentes: string }>(
      `select count(*) filter (where status = 'pendente')::text as pendentes from catalogo_conflitos`,
    ),
  ]);
  const totalCondicoes = Number(condRows[0]?.total ?? 0);
  const condicoesPublicadas = Number(condRows[0]?.publicadas ?? 0);
  const totalVersoes = Number(verRows[0]?.total ?? 0);
  const conflitosPendentes = Number(confRows[0]?.pendentes ?? 0);
  const ultimaAtualizacao = condRows[0]?.ultima ? new Date(condRows[0].ultima).toISOString() : null;
  const assinatura = `cat-v${totalVersoes}-p${condicoesPublicadas}-c${conflitosPendentes}`;
  return {
    totalCondicoes,
    condicoesPublicadas,
    totalVersoes,
    conflitosPendentes,
    ultimaAtualizacao,
    assinatura,
  };
}
