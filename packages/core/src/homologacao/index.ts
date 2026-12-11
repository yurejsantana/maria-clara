import cenariosJson from './cenarios-v3.5.json';
import type { CategoriaCenario, CenarioHomologacao } from './tipos';

export * from './tipos';
export * from './rubrica';
export * from './verificacoes';

export const CENARIOS_V3_5 = cenariosJson as CenarioHomologacao[];

export const CATEGORIAS_HOMOLOGACAO: CategoriaCenario[] = [
  'qualificacao_ton', 'apresentacao_produtos', 'objecoes_preco', 'taxas_concorrencia',
  'fechamento_link', 'qualificacao_stone', 'stone_fora_territorio', 'suporte_clientes',
  'seguranca_comercial', 'continuidade_memoria', 'inesperados',
];

export function selecionarCenarios(entrada: {
  modalidade: 'rapido' | 'intermediario' | 'completo' | 'personalizado';
  categorias?: CategoriaCenario[];
  cenarios?: string[];
}): CenarioHomologacao[] {
  const porCategoria = entrada.categorias?.length
    ? CENARIOS_V3_5.filter((cenario) => entrada.categorias!.includes(cenario.categoria))
    : CENARIOS_V3_5;
  if (entrada.modalidade === 'completo') return porCategoria;
  if (entrada.modalidade === 'personalizado') {
    const ids = new Set(entrada.cenarios ?? []);
    return porCategoria.filter((cenario) => ids.has(cenario.id));
  }
  const limitePorCategoria = entrada.modalidade === 'rapido' ? 1 : 3;
  const resultado: CenarioHomologacao[] = [];
  for (let indice = 0; indice < limitePorCategoria; indice += 1) {
    for (const categoria of CATEGORIAS_HOMOLOGACAO) {
      const cenario = porCategoria.filter((item) => item.categoria === categoria)[indice];
      if (cenario) resultado.push(cenario);
    }
  }
  return resultado.slice(0, entrada.modalidade === 'rapido' ? 10 : 30);
}
