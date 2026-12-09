export const ESTAGIOS_TON = [
  'novo', 'em_qualificacao', 'qualificado', 'em_atendimento', 'oferta_apresentada',
  'em_negociacao', 'aguardando_pagamento', 'vendido', 'perdido', 'encerrado',
] as const;

export const ESTAGIOS_STONE = [
  'novo', 'em_qualificacao', 'qualificado', 'aguardando_comercial', 'em_atendimento',
  'visita_agendada', 'em_negociacao', 'credenciado', 'novo_ativo', 'perdido',
  'fora_do_territorio',
] as const;

export type EstagioTon = typeof ESTAGIOS_TON[number];
export type EstagioStone = typeof ESTAGIOS_STONE[number];
export type EstagioFunil = EstagioTon | EstagioStone;
export type Funil = 'ton' | 'stone';

const TRANSICOES_TON: Record<EstagioTon, readonly EstagioTon[]> = {
  novo: ['em_qualificacao', 'perdido', 'encerrado'],
  em_qualificacao: ['qualificado', 'perdido', 'encerrado'],
  qualificado: ['em_atendimento', 'perdido', 'encerrado'],
  em_atendimento: ['oferta_apresentada', 'perdido', 'encerrado'],
  oferta_apresentada: ['em_negociacao', 'perdido', 'encerrado'],
  em_negociacao: ['aguardando_pagamento', 'perdido', 'encerrado'],
  aguardando_pagamento: ['vendido', 'perdido', 'encerrado'],
  vendido: ['encerrado'],
  perdido: [],
  encerrado: [],
};

const TRANSICOES_STONE: Record<EstagioStone, readonly EstagioStone[]> = {
  novo: ['em_qualificacao', 'fora_do_territorio', 'perdido'],
  em_qualificacao: ['qualificado', 'fora_do_territorio', 'perdido'],
  qualificado: ['aguardando_comercial', 'em_atendimento', 'perdido'],
  aguardando_comercial: ['em_atendimento', 'perdido'],
  em_atendimento: ['visita_agendada', 'em_negociacao', 'perdido'],
  visita_agendada: ['em_negociacao', 'perdido'],
  em_negociacao: ['credenciado', 'perdido'],
  credenciado: ['novo_ativo', 'perdido'],
  novo_ativo: [],
  perdido: [],
  fora_do_territorio: [],
};

export interface TransicaoFunil {
  permitida: boolean;
  funil: Funil;
  de: EstagioFunil;
  para: EstagioFunil;
  motivo: string;
  exigeMotivo: boolean;
  cancelaAcoesPendentes: boolean;
  criaOportunidadeStone: boolean;
}

export function estagiosDoFunil(funil: Funil): readonly EstagioFunil[] {
  return funil === 'ton' ? ESTAGIOS_TON : ESTAGIOS_STONE;
}

export function estagioInicial(funil: Funil): EstagioFunil {
  return 'novo';
}

export function validarTransicao(
  funil: Funil,
  de: EstagioFunil,
  para: EstagioFunil,
  opcoes: { motivo?: string | null; territorioDentro?: boolean; oportunidadeJaExiste?: boolean } = {},
): TransicaoFunil {
  const estagios = estagiosDoFunil(funil);
  const existeOrigem = estagios.includes(de);
  const existeDestino = estagios.includes(para);
  const permitida = Boolean(existeOrigem && existeDestino && (
    funil === 'ton'
      ? TRANSICOES_TON[de as EstagioTon].includes(para as EstagioTon)
      : TRANSICOES_STONE[de as EstagioStone].includes(para as EstagioStone)
  ));

  const exigeMotivo = para === 'perdido' || para === 'encerrado';
  const motivo = !existeOrigem || !existeDestino
    ? 'estagio_inexistente_no_funil'
    : permitida ? 'transicao_permitida' : 'transicao_proibida';

  const cancelaAcoesPendentes = permitida && (
    para === 'perdido' || para === 'encerrado' || para === 'vendido' || para === 'fora_do_territorio'
    || para === 'aguardando_comercial'
  );

  const criaOportunidadeStone = permitida
    && funil === 'stone'
    && para === 'aguardando_comercial'
    && opcoes.territorioDentro !== false
    && !opcoes.oportunidadeJaExiste;

  return {
    permitida,
    funil,
    de,
    para,
    motivo,
    exigeMotivo,
    cancelaAcoesPendentes,
    criaOportunidadeStone,
  };
}

export function proximaAcaoPermitida(funil: Funil, estagio: EstagioFunil): string {
  if (funil === 'ton') {
    const acoes: Record<EstagioTon, string> = {
      novo: 'abrir_conversa',
      em_qualificacao: 'coletar_faturamento',
      qualificado: 'confirmar_interesse',
      em_atendimento: 'apresentar_oferta_ton',
      oferta_apresentada: 'tratar_objecao',
      em_negociacao: 'enviar_link_com_confirmacao',
      aguardando_pagamento: 'confirmar_pagamento',
      vendido: 'encerrar_venda',
      perdido: 'registrar_motivo',
      encerrado: 'nenhuma_acao_comercial',
    };
    return acoes[estagio as EstagioTon] ?? 'revisar_estagio';
  }

  const acoes: Record<EstagioStone, string> = {
    novo: 'abrir_conversa',
    em_qualificacao: 'validar_territorio_e_faturamento',
    qualificado: 'coletar_estabelecimento',
    aguardando_comercial: 'acompanhar_atendimento_humano',
    em_atendimento: 'registrar_preferencia',
    visita_agendada: 'confirmar_visita_com_humano',
    em_negociacao: 'acompanhar_credenciamento',
    credenciado: 'confirmar_ativacao',
    novo_ativo: 'encerrar_atendimento',
    perdido: 'registrar_motivo',
    fora_do_territorio: 'encaminhar_canal_ou_humano',
  };
  return acoes[estagio as EstagioStone] ?? 'revisar_estagio';
}

export function funilDoPerfil(perfil: 'ton' | 'stone' | 'indefinido'): Funil | null {
  return perfil === 'indefinido' ? null : perfil;
}
