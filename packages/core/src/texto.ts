export function normalizarTexto(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizarCidade(valor: string): string {
  return normalizarTexto(valor)
    .replace(/[,\-]\s*(ce|cn|pe|rn|pb|pi|ma|ba|se|al|to|pa|ap|am|rr|ac|ro|mt|ms|go|df|mg|es|rj|sp|pr|sc|rs)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function minusculasPreservandoTokens(texto: string): string {
  const tokens: string[] = [];
  const guardar = (valor: string) => `\u0000${tokens.push(valor) - 1}\u0000`;

  const protegido = texto
    .replace(/https?:\/\/\S+/gi, guardar)
    .replace(/`[^`]+`/g, guardar)
    .replace(/\b[A-Z0-9]{5,}\b/g, guardar)
    .toLowerCase();

  return protegido.replace(/\u0000(\d+)\u0000/g, (_, indice: string) => tokens[Number(indice)] ?? '');
}

/**
 * Normaliza telefone para dígitos com DDI 55 quando o número brasileiro tem
 * DDD + 8/9 dígitos. Entradas já com DDI permanecem com um único 55.
 */
export function normalizarTelefone(valor: string): string {
  const digitos = valor.replace(/\D/g, '');
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) return digitos;
  return digitos;
}
