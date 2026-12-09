export { gerarHashSenha, verificarSenha } from './senha';
export { normalizarTexto, normalizarCidade, normalizarTelefone, minusculasPreservandoTokens } from './texto';
export { calcularTaxa, calcularOferta, aplicarCupom } from './dinheiro';
export type { ResultadoTaxa, ResultadoOferta, ResultadoCupom } from './dinheiro';
export { problemasDeCredenciais, exigirCredenciaisSeguras } from './credenciais';
export type { AmbienteCredenciais } from './credenciais';

export * from './comercial/classificacao';
export * from './comercial/territorio';
export * from './comercial/intencao';
export * from './comercial/funil';
export * from './comercial/ia';
export * from './ia/tipos';
export * from './ia/prompt';
export * from './ia/validacao';
export * from './ia/memoria';
export * from './ia/custo';
export * from './ia/ferramentas';
