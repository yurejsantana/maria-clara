export { gerarHashSenha, verificarSenha } from './senha';
export { normalizarTexto, normalizarCidade, normalizarTelefone, minusculasPreservandoTokens } from './texto';
export { calcularTaxa, calcularOferta, aplicarCupom, calcularParcelamento } from './dinheiro';
export type { ResultadoTaxa, ResultadoOferta, ResultadoCupom, ResultadoParcelamento } from './dinheiro';
export { problemasDeCredenciais, exigirCredenciaisSeguras } from './credenciais';
export type { AmbienteCredenciais } from './credenciais';

export * from './comercial/classificacao';
export * from './comercial/territorio';
export * from './comercial/intencao';
export * from './comercial/funil';
export * from './comercial/ia';
export * from './comercial/v3';
export * from './ia/tipos';
export * from './ia/prompt';
export * from './ia/prompts-v3';
export * from './ia/validacao';
export * from './ia/memoria';
export * from './ia/custo';
export * from './ia/ferramentas';
export * from './comercial/pedidos';
export * from './comercial/followup';
export * from './homologacao';

export * from './datas-comerciais';
