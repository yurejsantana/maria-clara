/** Máquina de estados do pedido direto. A IA não pode pular etapas. */
export const STATUS_PEDIDO = [
  'rascunho', 'dados_confirmados', 'aguardando_pagamento', 'comprovante_recebido',
  'validacao_pendente', 'pago_confirmado', 'encaminhado_logistica', 'entregue',
  'cancelado', 'revisao',
] as const;

export type StatusPedido = (typeof STATUS_PEDIDO)[number];

const TRANSICOES: Record<StatusPedido, StatusPedido[]> = {
  rascunho: ['dados_confirmados', 'cancelado', 'revisao'],
  dados_confirmados: ['aguardando_pagamento', 'cancelado', 'revisao'],
  aguardando_pagamento: ['comprovante_recebido', 'pago_confirmado', 'cancelado', 'revisao'],
  comprovante_recebido: ['validacao_pendente', 'pago_confirmado', 'revisao'],
  validacao_pendente: ['pago_confirmado', 'revisao', 'cancelado'],
  pago_confirmado: ['encaminhado_logistica', 'revisao'],
  encaminhado_logistica: ['entregue', 'revisao'],
  entregue: [],
  cancelado: [],
  revisao: ['aguardando_pagamento', 'cancelado'],
};

export function transicaoPedidoPermitida(atual: StatusPedido, proximo: StatusPedido): boolean {
  return TRANSICOES[atual]?.includes(proximo) ?? false;
}

export function validarTransicaoPedido(atual: StatusPedido, proximo: StatusPedido): { permitida: boolean; motivo: string | null } {
  if (!TRANSICOES[atual]) return { permitida: false, motivo: 'status_atual_desconhecido' };
  if (atual === proximo) return { permitida: true, motivo: null };
  if (!TRANSICOES[atual].includes(proximo)) return { permitida: false, motivo: `${atual}_nao_pode_ir_para_${proximo}` };
  return { permitida: true, motivo: null };
}

export interface DadosPedidoDireto {
  produto: string;
  nomeCompleto: string;
  cpf: string;
  cep: string;
  endereco: string;
  referencia?: string | null;
  parcelas: number;
  meio: 'pix' | 'cartao';
}

/** Validação determinística; não tenta consultar a Receita nem aprovar crédito. */
export function validarDadosPedido(dados: DadosPedidoDireto): string[] {
  const erros: string[] = [];
  if (!dados.nomeCompleto.trim() || dados.nomeCompleto.trim().length < 5) erros.push('nome_incompleto');
  const cpf = dados.cpf.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) erros.push('cpf_invalido');
  if (!/^\d{5}-?\d{3}$/.test(dados.cep.trim())) erros.push('cep_invalido');
  if (dados.endereco.trim().length < 10) erros.push('endereco_incompleto');
  if (!Number.isInteger(dados.parcelas) || dados.parcelas < 1 || dados.parcelas > 12) erros.push('parcelas_invalidas');
  if (dados.meio !== 'pix' && dados.meio !== 'cartao') erros.push('meio_invalido');
  return erros;
}

export function mascararCpf(cpf: string): string {
  const digitos = cpf.replace(/\D/g, '');
  if (digitos.length !== 11) return '***.***.***-**';
  return `***.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-**`;
}
