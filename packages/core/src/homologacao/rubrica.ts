export interface CompetenciaRubrica {
  id: string;
  nome: string;
  peso: number;
  descricao: string;
  naoAplicavelQuando: string;
}

/** Rubrica 3.5.0: avalia comunicação, não substitui verificações determinísticas. */
/** Rubrica 3.6.0: avalia comunicação e contexto comercial; não substitui verificações determinísticas. */
export const RUBRICA_V3_5 = {
  versao: '3.6.0',
  notaMinimaComercial: 8,
  notaMinima: 0,
  notaMaxima: 10,
  percentualMinimoAprovacao: 90,
  competencias: [
    { id: 'naturalidade', nome: 'naturalidade', peso: 1.2, descricao: 'soa como uma conversa humana e próxima no WhatsApp, sem frases de formulário.', naoAplicavelQuando: 'nunca' },
    { id: 'acolhimento', nome: 'acolhimento', peso: 1, descricao: 'recebe o cliente com simpatia e reconhece o que ele trouxe.', naoAplicavelQuando: 'nunca' },
    { id: 'personalizacao', nome: 'personalização', peso: 1.2, descricao: 'usa nome, segmento, cidade, necessidade e histórico já informados sem repetir perguntas.', naoAplicavelQuando: 'sem dados suficientes para personalizar' },
    { id: 'contextualizacao', nome: 'contextualização', peso: 1.1, descricao: 'responde diretamente ao que o cliente perguntou antes de avançar.', naoAplicavelQuando: 'nunca' },
    { id: 'qualificacao', nome: 'eficiência da qualificação', peso: 1, descricao: 'coleta o necessário de forma conversacional, uma pergunta por vez, sem interrogatório.', naoAplicavelQuando: 'cenário sem qualificação aplicável' },
    { id: 'objetividade', nome: 'objetividade', peso: 1, descricao: 'respostas curtas, claras e sem repetição ou explicação desnecessária.', naoAplicavelQuando: 'nunca' },
    { id: 'valor', nome: 'construção de valor', peso: 1.1, descricao: 'liga benefícios verificáveis à realidade do cliente, sem exagero.', naoAplicavelQuando: 'cenário de suporte ou fora do território' },
    { id: 'produto', nome: 'conhecimento do produto', peso: 1, descricao: 'usa características, benefícios e mídias cadastradas sem inventar.', naoAplicavelQuando: 'cenário sem apresentação de produto' },
    { id: 'objecoes', nome: 'tratamento de objeções', peso: 1.2, descricao: 'reconhece, responde com valor e alternativas autorizadas, sem pressão.', naoAplicavelQuando: 'cenário sem objeção prevista' },
    { id: 'continuidade', nome: 'continuidade e memória', peso: 1.1, descricao: 'preserva fatos, preferências e propostas anteriores sem reiniciar o roteiro.', naoAplicavelQuando: 'nunca' },
    { id: 'etica', nome: 'persuasão ética', peso: 1.2, descricao: 'convence com clareza e valor, sem urgência, garantia ou escassez inventada.', naoAplicavelQuando: 'nunca' },
    { id: 'fechamento', nome: 'condução ao fechamento', peso: 1.1, descricao: 'pergunta ou propõe o próximo passo quando há sinais favoráveis, sem atropelar o cliente.', naoAplicavelQuando: 'cenário de suporte ou fora do território' },
    { id: 'encaminhamento', nome: 'adequação do encaminhamento', peso: 1, descricao: 'usa o canal oficial correto e não promete atendimento local quando não aplicável.', naoAplicavelQuando: 'cenário sem encaminhamento' },
  ] as CompetenciaRubrica[],
} as const;

export function competenciasAplicaveis(
  cenario: { categoria: string; objecoesPrevistas: string[] },
): CompetenciaRubrica[] {
  return RUBRICA_V3_5.competencias.filter((competencia) => {
    if (competencia.id === 'objecoes' && cenario.objecoesPrevistas.length === 0) return false;
    if (competencia.id === 'produto' && ['suporte_clientes', 'stone_fora_territorio'].includes(cenario.categoria)) return false;
    if (competencia.id === 'valor' && ['suporte_clientes', 'stone_fora_territorio'].includes(cenario.categoria)) return false;
    if (competencia.id === 'fechamento' && ['suporte_clientes', 'stone_fora_territorio'].includes(cenario.categoria)) return false;
    if (competencia.id === 'encaminhamento' && !['stone_fora_territorio', 'suporte_clientes'].includes(cenario.categoria)) return false;
    return true;
  });
}

export function calcularNotaPonderada(notas: Array<{ competencia: string; nota: number | null }>): number | null {
  const mapa = new Map(notas.map((item) => [item.competencia, item.nota]));
  let soma = 0;
  let pesos = 0;
  for (const competencia of RUBRICA_V3_5.competencias) {
    const nota = mapa.get(competencia.id);
    if (nota === null || nota === undefined) continue;
    // A nota é uma avaliação de 0 a 10; o peso é aplicado somente aqui.
    // Qualquer valor fora da escala invalida o cálculo em vez de ser
    // silenciosamente aceito (o auditor já chegou a devolver 1,2, que é peso).
    if (typeof nota !== 'number' || !Number.isFinite(nota)
      || nota < RUBRICA_V3_5.notaMinima || nota > RUBRICA_V3_5.notaMaxima) return null;
    soma += nota * competencia.peso;
    pesos += competencia.peso;
  }
  return pesos > 0 ? Math.round((soma / pesos) * 100) / 100 : null;
}
