export interface FormularioHomologacao {
  nome: string;
  modalidade: string;
  categorias: string[];
  cenarios: string[];
  modeloMariaClara: string;
  modeloCliente: string;
  modeloAuditor: string;
  limiteTurnos: number;
  repeticoes: number;
  orcamentoMaximo: number;
  maxChamadas: number;
  conjuntoVersaoId: string;
  promptVersaoId: string;
}

/**
 * Normaliza listas vindas da API. O banco já usa jsonb array para conversa,
 * ferramentas e determinismo, mas registros antigos/parciais podem chegar como
 * objeto (`{}`) ou outro formato; a tela nunca deve chamar `.map` nesse caso.
 */
export function normalizarLista<T>(valor: unknown): T[] {
  return Array.isArray(valor) ? (valor as T[]) : [];
}

/**
 * Payload aceito por POST /api/v1/homologacao/execucoes.
 *
 * O schema da API é estrito: a chave `categoria` (singular) nunca deve ser
 * enviada. Categorias são um filtro (`categorias`) e cenários são IDs
 * (`cenarios`); o restante é montado campo a campo, sem espalhar o formulário.
 */
export function montarPayloadHomologacao(form: FormularioHomologacao) {
  return {
    nome: form.nome.trim(),
    modalidade: form.modalidade,
    categorias: [...form.categorias],
    cenarios: form.modalidade === 'personalizado' ? [...form.cenarios] : [],
    modeloMariaClara: form.modeloMariaClara.trim(),
    modeloCliente: form.modeloCliente.trim(),
    modeloAuditor: form.modeloAuditor.trim(),
    limiteTurnos: Number(form.limiteTurnos),
    repeticoes: Number(form.repeticoes),
    orcamentoMaximo: Number(form.orcamentoMaximo),
    maxChamadas: Number(form.maxChamadas),
    conjuntoVersaoId: form.conjuntoVersaoId || null,
    promptVersaoId: form.promptVersaoId || null,
  };
}

/** Validação local, em português, antes de chamar a API. */
export function validarFormularioHomologacao(form: FormularioHomologacao): string | null {
  if (form.nome.trim().length < 3) return 'informe um nome com pelo menos 3 caracteres';
  if (form.modalidade === 'personalizado' && form.cenarios.length === 0) {
    return 'selecione ao menos um cenário para a modalidade personalizada';
  }
  if (!Number.isFinite(form.maxChamadas) || form.maxChamadas < 3) {
    return 'o limite deve ser de pelo menos 3 chamadas por cenário';
  }
  if (form.maxChamadas > 120) return 'o limite deve ser de no máximo 120 chamadas por cenário';
  if (!Number.isFinite(form.orcamentoMaximo) || form.orcamentoMaximo <= 0) {
    return 'informe um orçamento em US$ maior que zero';
  }
  if (!Number.isFinite(form.limiteTurnos) || form.limiteTurnos < 1 || form.limiteTurnos > 20) {
    return 'informe entre 1 e 20 turnos';
  }
  if (!Number.isFinite(form.repeticoes) || form.repeticoes < 1 || form.repeticoes > 3) {
    return 'informe entre 1 e 3 repetições';
  }
  return null;
}
