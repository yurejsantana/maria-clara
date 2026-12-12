export { getPool, query, withTransaction, fecharPool } from './client';
export { aplicarMigrations, resetarBanco } from './migrate';
export { executarSeed, carregarMunicipios, contarRegistros, garantirPromptsV3 } from './seed';
export { garantirAdmin, garantirAdminDoAmbiente } from './admin';
export * as perfisRepo from './repos/perfis';
export type { PerfilRow } from './repos/perfis';
export * as configuracoesRepo from './repos/configuracoes';
export * as auditoriaRepo from './repos/auditoria';
export * as produtosRepo from './repos/produtos';
export * as ofertasRepo from './repos/ofertas';
export * as catalogoRepo from './repos/catalogo';
export type {
  CatalogoCondicaoRow,
  CatalogoCondicaoVersaoRow,
  CatalogoConflitoRow,
  CampoDivergente,
  ModalidadeCatalogo,
  TipoDescontoCatalogo,
  SalvarCondicaoInput,
} from './repos/catalogo';
export * as treinamentoRepo from './repos/treinamento';
export type { ExemploTreinamentoRow, ExemploTreinamentoVersaoRow } from './repos/treinamento';
export * as taxasRepo from './repos/taxas';
export * as faixasRepo from './repos/faixas';
export * as cuponsRepo from './repos/cupons';
export * as historicoRepo from './repos/historico';
export * as comercialRepo from './repos/comercial';
export type { LeadComercialRow, MunicipioRow, CanalRow } from './repos/comercial';
export * as inteligenciaRepo from './repos/inteligencia';
export type { PromptRow, PromptVersaoRow, SessaoTesteRow, MensagemTesteRow } from './repos/inteligencia';
export * as v3Repo from './repos/v3';
export type { CondicaoFluxoRow, CodigoFluxo } from './repos/v3';
export * as pedidosRepo from './repos/pedidos';
export type { PedidoRow, ReservaRow } from './repos/pedidos';
export * as homologacaoRepo from './repos/homologacao';
export type { ExecucaoHomologacaoRow, ResultadoHomologacaoRow, AuditoriaVersaoRow } from './repos/homologacao';
