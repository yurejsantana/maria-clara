import { query } from '../client';

export interface MunicipioRow {
  codigo_ibge: number;
  nome: string;
  nome_normalizado: string;
  uf: string;
}

export interface CanalRow {
  id: string;
  marca: 'ton' | 'stone';
  tipo: string;
  rotulo: string;
  telefone: string | null;
  url: string | null;
  validado_em: string | null;
  ativo: boolean;
}

export interface LeadComercialRow {
  id: string;
  telefone: string;
  nome: string | null;
  estabelecimento: string | null;
  cidade: string | null;
  uf: string | null;
  municipio_id: number | null;
  territorio_ok: boolean | null;
  tipo_cliente: string;
  intencao: string;
  intencao_detalhada: string | null;
  negocio_em_operacao: boolean | null;
  faturamento_informado: string | null;
  faturamento_min: string | null;
  faturamento_max: string | null;
  faturamento_base: string | null;
  faturamento_projetado: string | null;
  faixa_id: string | null;
  perfil: 'indefinido' | 'ton' | 'stone';
  marca_interesse: 'ton' | 'stone' | null;
  estagio_ton: string | null;
  estagio_stone: string | null;
  classificacao_status: 'definido' | 'em_qualificacao';
  territorio_resultado: 'dentro' | 'fora' | 'desconhecido' | null;
  proxima_acao: string | null;
  motivo_perda: string | null;
  criado_em: Date;
  atualizado_em: Date;
}

const COLUNAS_LEAD = `
  id, telefone, nome, estabelecimento, cidade, uf, municipio_id, territorio_ok,
  tipo_cliente, intencao, intencao_detalhada, negocio_em_operacao,
  faturamento_informado, faturamento_min, faturamento_max, faturamento_base,
  faturamento_projetado, faixa_id, perfil, marca_interesse, estagio_ton, estagio_stone,
  classificacao_status, territorio_resultado, proxima_acao, motivo_perda,
  criado_em, atualizado_em
`;

export async function buscarMunicipios(nomeNormalizado: string, uf?: string | null): Promise<MunicipioRow[]> {
  const { rows } = uf
    ? await query<MunicipioRow>(
        'select codigo_ibge, nome, nome_normalizado, uf from municipios_brasil where nome_normalizado = $1 and uf = $2',
        [nomeNormalizado, uf.toUpperCase()],
      )
    : await query<MunicipioRow>(
        'select codigo_ibge, nome, nome_normalizado, uf from municipios_brasil where nome_normalizado = $1',
        [nomeNormalizado],
      );
  return rows;
}

export async function listarMunicipiosDoTerritorio(): Promise<number[]> {
  const { rows } = await query<{ municipio_id: number }>(
    'select municipio_id from cidades_territorio where ativo = true',
  );
  return rows.map((linha) => linha.municipio_id);
}

export async function listarCanaisOficiais(): Promise<CanalRow[]> {
  const { rows } = await query<CanalRow>(
    `select id, marca, tipo, rotulo, telefone, url, validado_em::text, ativo
     from canais_oficiais order by marca, tipo`,
  );
  return rows;
}

export async function buscarLeadPorId(id: string): Promise<LeadComercialRow | null> {
  const { rows } = await query<LeadComercialRow>(`select ${COLUNAS_LEAD} from leads where id = $1`, [id]);
  return rows[0] ?? null;
}

export async function buscarLeadPorTelefone(telefone: string): Promise<LeadComercialRow | null> {
  const { rows } = await query<LeadComercialRow>(`select ${COLUNAS_LEAD} from leads where telefone = $1`, [telefone]);
  return rows[0] ?? null;
}

export interface DadosLead {
  telefone: string;
  nome?: string | null;
  estabelecimento?: string | null;
  cidade?: string | null;
  uf?: string | null;
  municipioId?: number | null;
  territorioOk?: boolean | null;
  tipoCliente?: string;
  intencaoLegada?: string;
  intencaoDetalhada?: string;
  negocioEmOperacao?: boolean | null;
  faturamentoInformado?: number | null;
  faturamentoMin?: number | null;
  faturamentoMax?: number | null;
  faturamentoBase?: number | null;
  faturamentoProjetado?: number | null;
  perfil?: 'indefinido' | 'ton' | 'stone';
  marcaInteresse?: 'ton' | 'stone' | null;
  classificacaoStatus?: 'definido' | 'em_qualificacao';
  territorioResultado?: 'dentro' | 'fora' | 'desconhecido' | null;
  proximaAcao?: string | null;
  iniciarFunil?: boolean;
  estagioInicial?: string;
}

export async function criarOuAtualizarLead(dados: DadosLead): Promise<LeadComercialRow> {
  const perfil = dados.perfil ?? 'indefinido';
  const iniciarFunil = dados.iniciarFunil !== false;
  const estagioInicial = dados.estagioInicial ?? 'novo';
  const estagioTon = iniciarFunil && perfil === 'ton' ? estagioInicial : null;
  const estagioStone = iniciarFunil && perfil === 'stone' ? estagioInicial : null;

  const { rows } = await query<LeadComercialRow>(
    `insert into leads (
       telefone, nome, estabelecimento, cidade, uf, municipio_id, territorio_ok,
       tipo_cliente, intencao, intencao_detalhada, negocio_em_operacao,
       faturamento_informado, faturamento_min, faturamento_max, faturamento_base,
       faturamento_projetado, perfil, marca_interesse, estagio_ton, estagio_stone,
       classificacao_status, territorio_resultado, proxima_acao
     ) values (
       $1, $2, $3, $4, $5, $6, $7, $8::tipo_cliente, $9::intencao_contato, $10,
       $11, $12, $13, $14, $15, $16, $17::perfil_lead, $18::marca, $19::estagio_ton,
       $20::estagio_stone, $21, $22, $23
     )
     on conflict (telefone) do update set
       nome = coalesce(excluded.nome, leads.nome),
       estabelecimento = coalesce(excluded.estabelecimento, leads.estabelecimento),
       cidade = coalesce(excluded.cidade, leads.cidade),
       uf = coalesce(excluded.uf, leads.uf),
       municipio_id = coalesce(excluded.municipio_id, leads.municipio_id),
       territorio_ok = excluded.territorio_ok,
       tipo_cliente = excluded.tipo_cliente,
       intencao = excluded.intencao,
       intencao_detalhada = excluded.intencao_detalhada,
       negocio_em_operacao = coalesce(excluded.negocio_em_operacao, leads.negocio_em_operacao),
       faturamento_informado = coalesce(excluded.faturamento_informado, leads.faturamento_informado),
       faturamento_min = coalesce(excluded.faturamento_min, leads.faturamento_min),
       faturamento_max = coalesce(excluded.faturamento_max, leads.faturamento_max),
       faturamento_base = excluded.faturamento_base,
       faturamento_projetado = coalesce(excluded.faturamento_projetado, leads.faturamento_projetado),
       perfil = excluded.perfil,
       marca_interesse = coalesce(excluded.marca_interesse, leads.marca_interesse),
       estagio_ton = case when leads.perfil is distinct from excluded.perfil
         then excluded.estagio_ton else coalesce(leads.estagio_ton, excluded.estagio_ton) end,
       estagio_stone = case when leads.perfil is distinct from excluded.perfil
         then excluded.estagio_stone else coalesce(leads.estagio_stone, excluded.estagio_stone) end,
       classificacao_status = excluded.classificacao_status,
       territorio_resultado = excluded.territorio_resultado,
       proxima_acao = excluded.proxima_acao
     returning ${COLUNAS_LEAD}`,
    [
      dados.telefone, dados.nome ?? null, dados.estabelecimento ?? null, dados.cidade ?? null,
      dados.uf ?? null, dados.municipioId ?? null, dados.territorioOk ?? null,
      dados.tipoCliente ?? 'indefinido', dados.intencaoLegada ?? 'indefinida',
      dados.intencaoDetalhada ?? 'indefinida', dados.negocioEmOperacao ?? null,
      dados.faturamentoInformado ?? null, dados.faturamentoMin ?? null,
      dados.faturamentoMax ?? null, dados.faturamentoBase ?? null,
      dados.faturamentoProjetado ?? null, perfil, dados.marcaInteresse ?? null,
      estagioTon, estagioStone, dados.classificacaoStatus ?? 'em_qualificacao',
      dados.territorioResultado ?? null, dados.proximaAcao ?? null,
    ],
  );
  return rows[0]!;
}

export async function atualizarComercial(
  leadId: string,
  dados: Partial<DadosLead>,
): Promise<LeadComercialRow | null> {
  const atual = await buscarLeadPorId(leadId);
  if (!atual) return null;
  const { rows } = await query<LeadComercialRow>(
    `update leads set
       nome = coalesce($2, nome), estabelecimento = coalesce($3, estabelecimento),
       cidade = coalesce($4, cidade), uf = coalesce($5, uf),
       municipio_id = coalesce($6, municipio_id), territorio_ok = coalesce($7, territorio_ok),
       tipo_cliente = coalesce($8::tipo_cliente, tipo_cliente),
       intencao = coalesce($9::intencao_contato, intencao),
       intencao_detalhada = coalesce($10, intencao_detalhada),
       negocio_em_operacao = coalesce($11, negocio_em_operacao),
       faturamento_informado = coalesce($12, faturamento_informado),
       faturamento_min = coalesce($13, faturamento_min),
       faturamento_max = coalesce($14, faturamento_max),
       faturamento_base = coalesce($15, faturamento_base),
       faturamento_projetado = coalesce($16, faturamento_projetado),
       perfil = coalesce($17::perfil_lead, perfil),
       marca_interesse = coalesce($18::marca, marca_interesse),
       estagio_ton = case when $17::text = 'ton' then coalesce(estagio_ton, 'novo') else estagio_ton end,
       estagio_stone = case when $17::text = 'stone' then coalesce(estagio_stone, 'novo') else estagio_stone end,
       classificacao_status = coalesce($19, classificacao_status),
       territorio_resultado = coalesce($20, territorio_resultado),
       proxima_acao = coalesce($21, proxima_acao),
       motivo_perda = coalesce($22, motivo_perda)
     where id = $1
     returning ${COLUNAS_LEAD}`,
    [
      leadId, dados.nome ?? null, dados.estabelecimento ?? null, dados.cidade ?? null,
      dados.uf ?? null, dados.municipioId ?? null, dados.territorioOk ?? null,
      dados.tipoCliente ?? null, dados.intencaoLegada ?? null, dados.intencaoDetalhada ?? null,
      dados.negocioEmOperacao ?? null, dados.faturamentoInformado ?? null,
      dados.faturamentoMin ?? null, dados.faturamentoMax ?? null, dados.faturamentoBase ?? null,
      dados.faturamentoProjetado ?? null, dados.perfil ?? null, dados.marcaInteresse ?? null,
      dados.classificacaoStatus ?? null, dados.territorioResultado ?? null,
      dados.proximaAcao ?? null, null,
    ],
  );
  return rows[0] ?? null;
}

export async function registrarClassificacao(dados: {
  leadId: string; perfilAnterior: string; perfilNovo: string; status: string;
  limite: number; faturamentoBase: number | null; fonte: string; motivo: string;
  contraditorio: boolean; justificativa?: string | null; fatos: unknown; atorId?: string | null;
}): Promise<void> {
  await query(
    `insert into classificacoes_comerciais
      (lead_id, perfil_anterior, perfil_novo, status, limite, faturamento_base,
       fonte_faturamento, motivo, contraditorio, justificativa, fatos, ator_id)
     values ($1, $2::perfil_lead, $3::perfil_lead, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)`,
    [dados.leadId, dados.perfilAnterior, dados.perfilNovo, dados.status, dados.limite,
      dados.faturamentoBase, dados.fonte, dados.motivo, dados.contraditorio,
      dados.justificativa ?? null, JSON.stringify(dados.fatos), dados.atorId ?? null],
  );
}

export async function registrarIntencao(dados: {
  leadId: string; tipoCliente: string; intencao: string; marcaInteresse: string | null;
  rota: string; canalId: string | null; motivo: string;
}): Promise<void> {
  await query(
    `insert into intencoes_lead (lead_id, tipo_cliente, intencao, marca_interesse, rota, canal_id, motivo)
     values ($1, $2::tipo_cliente, $3, $4::marca, $5, $6, $7)`,
    [dados.leadId, dados.tipoCliente, dados.intencao, dados.marcaInteresse,
      dados.rota, dados.canalId, dados.motivo],
  );
}

export async function registrarTransicao(dados: {
  leadId: string; funil: string; anterior: string | null; novo: string; motivo: string; atorId?: string | null;
}): Promise<void> {
  await query(
    `insert into transicoes_funil (lead_id, funil, estagio_anterior, estagio_novo, motivo, ator_id)
     values ($1, $2, $3, $4, $5, $6)`,
    [dados.leadId, dados.funil, dados.anterior, dados.novo, dados.motivo, dados.atorId ?? null],
  );
}

export async function criarAcaoPendente(leadId: string, tipo: string, chave: string): Promise<void> {
  await query(
    `insert into acoes_comerciais_pendentes (lead_id, tipo, chave)
     values ($1, $2, $3) on conflict (lead_id, tipo, chave) where status = 'pendente' do nothing`,
    [leadId, tipo, chave],
  );
}

export async function cancelarAcoesPendentes(leadId: string, motivo: string): Promise<number> {
  const { rowCount } = await query(
    `update acoes_comerciais_pendentes
     set status = 'cancelada', motivo_cancelamento = $2, atualizado_em = now()
     where lead_id = $1 and status = 'pendente'`,
    [leadId, motivo],
  );
  return rowCount ?? 0;
}

export async function listarAcoesPendentes(leadId: string): Promise<Array<{ id: string; tipo: string; chave: string }>> {
  const { rows } = await query<{ id: string; tipo: string; chave: string }>(
    `select id, tipo, chave from acoes_comerciais_pendentes
     where lead_id = $1 and status = 'pendente' order by criado_em`,
    [leadId],
  );
  return rows;
}

export async function buscarOportunidadeStone(leadId: string): Promise<{ id: string; status: string } | null> {
  const { rows } = await query<{ id: string; status: string }>(
    'select id, status from oportunidades_stone where lead_id = $1',
    [leadId],
  );
  return rows[0] ?? null;
}

export async function upsertOportunidadeStone(dados: {
  leadId: string; estabelecimento: string | null; cidade: string | null;
  faturamento: number | null; preferencia: string; disponibilidade: string | null; observacoes: string | null;
}): Promise<{ id: string; criada: boolean }> {
  const existente = await buscarOportunidadeStone(dados.leadId);
  if (existente) {
    await query(
      `update oportunidades_stone set estabelecimento = $2, cidade = $3, faturamento = $4,
         preferencia = $5::preferencia_atendimento, disponibilidade = $6, observacoes = $7
       where lead_id = $1`,
      [dados.leadId, dados.estabelecimento, dados.cidade, dados.faturamento,
        dados.preferencia, dados.disponibilidade, dados.observacoes],
    );
    return { id: existente.id, criada: false };
  }
  const { rows } = await query<{ id: string }>(
    `insert into oportunidades_stone
      (lead_id, estabelecimento, cidade, faturamento, preferencia, disponibilidade, observacoes)
     values ($1, $2, $3, $4, $5::preferencia_atendimento, $6, $7)
     on conflict (lead_id) do update set estabelecimento = excluded.estabelecimento
     returning id`,
    [dados.leadId, dados.estabelecimento, dados.cidade, dados.faturamento,
      dados.preferencia, dados.disponibilidade, dados.observacoes],
  );
  return { id: rows[0]!.id, criada: true };
}

export async function salvarSnapshotTaxa(dados: {
  taxaId: string; leadId?: string | null; dados: unknown; hash: string; atorId?: string | null;
}): Promise<{ id: string; criada: boolean }> {
  const { rows } = await query<{ id: string }>(
    `insert into taxas_snapshots (taxa_id, lead_id, dados, hash, criado_por)
     values ($1, $2, $3::jsonb, $4, $5)
     on conflict (taxa_id, hash) do update set dados = taxas_snapshots.dados
     returning id`,
    [dados.taxaId, dados.leadId ?? null, JSON.stringify(dados.dados), dados.hash, dados.atorId ?? null],
  );
  return { id: rows[0]!.id, criada: true };
}

export async function listarHistoricoComercial(leadId: string): Promise<{
  classificacoes: unknown[]; intencoes: unknown[]; transicoes: unknown[];
}> {
  const [classificacoes, intencoes, transicoes] = await Promise.all([
    query('select * from classificacoes_comerciais where lead_id = $1 order by criado_em', [leadId]),
    query('select * from intencoes_lead where lead_id = $1 order by criado_em', [leadId]),
    query('select * from transicoes_funil where lead_id = $1 order by criado_em', [leadId]),
  ]);
  return { classificacoes: classificacoes.rows, intencoes: intencoes.rows, transicoes: transicoes.rows };
}

export async function atualizarEstagio(
  leadId: string,
  funil: 'ton' | 'stone',
  estagio: string,
  proximaAcao: string,
  motivoPerda?: string | null,
): Promise<LeadComercialRow | null> {
  const coluna = funil === 'ton' ? 'estagio_ton' : 'estagio_stone';
  const { rows } = await query<LeadComercialRow>(
    `update leads set ${coluna} = $2::text::${funil === 'ton' ? 'estagio_ton' : 'estagio_stone'},
       proxima_acao = $3, motivo_perda = coalesce($4, motivo_perda)
     where id = $1 returning ${COLUNAS_LEAD}`,
    [leadId, estagio, proximaAcao, motivoPerda ?? null],
  );
  return rows[0] ?? null;
}

export async function cancelarOportunidadeStone(leadId: string): Promise<number> {
  const { rowCount } = await query(
    `update oportunidades_stone set status = 'perdida', observacoes = coalesce(observacoes, 'oportunidade cancelada por reclassificação')
     where lead_id = $1 and status not in ('perdida')`,
    [leadId],
  );
  return rowCount ?? 0;
}
