import { query } from '../client';

export interface TaxaRow {
  id: string;
  plano: string;
  bandeira: string;
  prazo: string;
  modalidade: string;
  parcelas: number;
  faixa_id: string | null;
  periodo: string;
  percentual: string;
  vigencia_inicio: string;
  vigencia_fim: string | null;
  promocao_inicio: string | null;
  promocao_fim: string | null;
  fonte: string;
  regulamento_id: string | null;
  estado: string;
  ativo: boolean;
  criado_em: Date;
}

export interface FiltrosTaxa {
  plano?: string;
  bandeira?: string;
  modalidade?: string;
  periodo?: string;
  estado?: string;
}

const COLUNAS = `id, plano, bandeira, prazo, modalidade, parcelas, faixa_id, periodo,
  percentual,
  to_char(vigencia_inicio, 'YYYY-MM-DD') as vigencia_inicio,
  to_char(vigencia_fim, 'YYYY-MM-DD') as vigencia_fim,
  to_char(promocao_inicio, 'YYYY-MM-DD') as promocao_inicio,
  to_char(promocao_fim, 'YYYY-MM-DD') as promocao_fim,
  fonte, regulamento_id, estado, ativo, criado_em`;

export class TaxaSobrepostaError extends Error {
  constructor() {
    super('Já existe uma taxa com a mesma combinação comercial e vigência sobreposta');
    this.name = 'TaxaSobrepostaError';
  }
}

function traduzirErro(erro: unknown): never {
  if (typeof erro === 'object' && erro && (erro as { code?: string }).code === '23P01') {
    throw new TaxaSobrepostaError();
  }
  throw erro;
}

export async function listar(filtros: FiltrosTaxa = {}): Promise<TaxaRow[]> {
  const condicoes: string[] = [];
  const valores: unknown[] = [];

  for (const [campo, valor] of Object.entries(filtros)) {
    if (valor) {
      valores.push(valor);
      condicoes.push(`${campo} = $${valores.length}`);
    }
  }

  const resultado = await query<TaxaRow>(
    `select ${COLUNAS} from taxas
     ${condicoes.length ? `where ${condicoes.join(' and ')}` : ''}
     order by plano, bandeira, modalidade, parcelas, vigencia_inicio desc`,
    valores,
  );
  return resultado.rows;
}

export async function buscar(id: string): Promise<TaxaRow | null> {
  const resultado = await query<TaxaRow>(`select ${COLUNAS} from taxas where id = $1`, [id]);
  return resultado.rows[0] ?? null;
}

export interface DadosTaxa {
  plano: string;
  bandeira: string;
  prazo: string;
  modalidade: string;
  parcelas: number;
  faixaId?: string | null;
  periodo: string;
  percentual: number;
  vigenciaInicio: string;
  vigenciaFim?: string | null;
  promocaoInicio?: string | null;
  promocaoFim?: string | null;
  fonte: string;
  regulamentoId?: string | null;
  estado?: string;
}

export async function criar(dados: DadosTaxa, perfilId: string | null): Promise<TaxaRow> {
  try {
    const resultado = await query<TaxaRow>(
      `insert into taxas (plano, bandeira, prazo, modalidade, parcelas, faixa_id, periodo,
         percentual, vigencia_inicio, vigencia_fim, promocao_inicio, promocao_fim,
         fonte, regulamento_id, estado, criado_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       returning ${COLUNAS}`,
      [
        dados.plano, dados.bandeira, dados.prazo, dados.modalidade, dados.parcelas,
        dados.faixaId ?? null, dados.periodo, dados.percentual, dados.vigenciaInicio,
        dados.vigenciaFim ?? null, dados.promocaoInicio ?? null, dados.promocaoFim ?? null,
        dados.fonte, dados.regulamentoId ?? null, dados.estado ?? 'rascunho', perfilId,
      ],
    );
    return resultado.rows[0]!;
  } catch (erro) {
    return traduzirErro(erro);
  }
}

export async function atualizar(
  id: string,
  dados: Partial<DadosTaxa>,
): Promise<TaxaRow | null> {
  try {
    const resultado = await query<TaxaRow>(
      `update taxas set
         plano = coalesce($2, plano),
         bandeira = coalesce($3::bandeira, bandeira),
         prazo = coalesce($4::prazo_recebimento, prazo),
         modalidade = coalesce($5::modalidade_pagamento, modalidade),
         parcelas = coalesce($6, parcelas),
         faixa_id = case when $7::boolean then $8::uuid else faixa_id end,
         periodo = coalesce($9::periodo_taxa, periodo),
         percentual = coalesce($10, percentual),
         vigencia_inicio = coalesce($11::date, vigencia_inicio),
         vigencia_fim = case when $12::boolean then $13::date else vigencia_fim end,
         promocao_inicio = case when $14::boolean then $15::date else promocao_inicio end,
         promocao_fim = case when $16::boolean then $17::date else promocao_fim end,
         fonte = coalesce($18, fonte),
         regulamento_id = case when $19::boolean then $20::uuid else regulamento_id end,
         estado = coalesce($21::estado_publicacao, estado)
       where id = $1
       returning ${COLUNAS}`,
      [
        id, dados.plano ?? null, dados.bandeira ?? null, dados.prazo ?? null,
        dados.modalidade ?? null, dados.parcelas ?? null,
        dados.faixaId !== undefined, dados.faixaId ?? null,
        dados.periodo ?? null, dados.percentual ?? null, dados.vigenciaInicio ?? null,
        dados.vigenciaFim !== undefined, dados.vigenciaFim ?? null,
        dados.promocaoInicio !== undefined, dados.promocaoInicio ?? null,
        dados.promocaoFim !== undefined, dados.promocaoFim ?? null,
        dados.fonte ?? null,
        dados.regulamentoId !== undefined, dados.regulamentoId ?? null,
        dados.estado ?? null,
      ],
    );
    return resultado.rows[0] ?? null;
  } catch (erro) {
    return traduzirErro(erro);
  }
}

export async function definirEstado(
  id: string,
  estado: 'rascunho' | 'publicado' | 'inativo',
): Promise<TaxaRow | null> {
  const resultado = await query<TaxaRow>(
    `update taxas set estado = $2 where id = $1 returning ${COLUNAS}`,
    [id, estado],
  );
  return resultado.rows[0] ?? null;
}

/** Taxas vigentes em uma data e publicadas, base para simulações e atendimento. */
export async function vigentesNaData(data: string): Promise<TaxaRow[]> {
  const resultado = await query<TaxaRow>(
    `select ${COLUNAS} from taxas
     where estado = 'publicado'
       and ativo = true
       and vigencia_inicio <= $1::date
       and (vigencia_fim is null or vigencia_fim > $1::date)
       and (promocao_inicio is null or promocao_inicio <= $1::date)
       and (promocao_fim is null or promocao_fim >= $1::date)
     order by plano, bandeira, modalidade, parcelas`,
    [data],
  );
  return resultado.rows;
}
