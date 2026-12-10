const dataCurta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

/**
 * Formata datas comerciais sem lançar RangeError quando a API devolve null,
 * uma data simples (YYYY-MM-DD) ou um timestamp ISO completo.
 */
export function formatarDataCurta(data: string | Date | null | undefined): string {
  if (!data) return '—';
  const texto = data instanceof Date ? data.toISOString() : String(data).trim();
  if (!texto) return '—';
  const parsed = data instanceof Date
    ? data
    : /^\d{4}-\d{2}-\d{2}$/.test(texto)
      ? new Date(`${texto}T12:00:00`)
      : new Date(texto);
  if (Number.isNaN(parsed.getTime())) return texto.slice(0, 10);
  return dataCurta.format(parsed);
}
