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

export const ALVO_POR_MODALIDADE = {
  rapido: 10,
  intermediario: 30,
  completo: 100,
} as const;

export function selecionarCenarios(entrada: {
  modalidade: 'rapido' | 'intermediario' | 'completo' | 'personalizado';
  categorias?: CategoriaCenario[];
  cenarios?: string[];
}): CenarioHomologacao[] {
  if (entrada.modalidade === 'personalizado') {
    const ids = new Set(entrada.cenarios ?? []);
    if (ids.size > 0) {
      const porId = new Map(CENARIOS_V3_5.map((item) => [item.id, item]));
      const selecionados: CenarioHomologacao[] = [];
      for (const id of entrada.cenarios ?? []) {
        const item = porId.get(id);
        if (item && !selecionados.some((s) => s.id === item.id)) {
          selecionados.push(item);
        }
      }
      return selecionados;
    }
    return entrada.categorias?.length
      ? CENARIOS_V3_5.filter((cenario) => entrada.categorias!.includes(cenario.categoria))
      : [];
  }

  const porCategoria = entrada.categorias?.length
    ? CENARIOS_V3_5.filter((cenario) => entrada.categorias!.includes(cenario.categoria))
    : CENARIOS_V3_5;

  if (entrada.modalidade === 'completo') {
    return porCategoria;
  }

  const alvo = entrada.modalidade === 'rapido'
    ? ALVO_POR_MODALIDADE.rapido
    : ALVO_POR_MODALIDADE.intermediario;

  const grupos = new Map<CategoriaCenario, CenarioHomologacao[]>();
  const categoriasAtivas = CATEGORIAS_HOMOLOGACAO.filter((cat) =>
    porCategoria.some((item) => item.categoria === cat));
  for (const cat of categoriasAtivas) {
    grupos.set(cat, porCategoria.filter((item) => item.categoria === cat));
  }

  // Round-robin equilibrado por categoria até atingir exatamente o alvo da modalidade
  // (10 no rápido, 30 no intermediário) sem redução silenciosa quando há poucas categorias.
  const resultado: CenarioHomologacao[] = [];
  let indice = 0;
  while (resultado.length < alvo) {
    let adicionouNaRodada = false;
    for (const cat of categoriasAtivas) {
      if (resultado.length >= alvo) break;
      const lista = grupos.get(cat) ?? [];
      const item = lista[indice];
      if (item) {
        resultado.push(item);
        adicionouNaRodada = true;
      }
    }
    if (!adicionouNaRodada) break;
    indice += 1;
  }

  return resultado;
}
