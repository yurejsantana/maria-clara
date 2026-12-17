// Datas comerciais são dias civis, não instantes UTC.
const calendarioComercial = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function hojeComercial(agora: Date = new Date()): string {
  const partes = calendarioComercial.formatToParts(agora);
  const obter = (tipo: string) => partes.find((p) => p.type === tipo)!.value;
  return `${obter('year')}-${obter('month')}-${obter('day')}`;
}

export function dataCivil(valor: string | Date | null | undefined): string | null {
  if (valor == null || valor === '') return null;
  // pg pode devolver DATE como Date à meia-noite local do processo.
  const texto = valor instanceof Date
    ? `${String(valor.getFullYear()).padStart(4, '0')}-${String(valor.getMonth() + 1).padStart(2, '0')}-${String(valor.getDate()).padStart(2, '0')}`
    : valor.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
  const data = new Date(`${texto}T00:00:00.000Z`);
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === texto ? texto : null;
}

export function intervaloVigente(
  inicio: string | Date | null | undefined,
  fim: string | Date | null | undefined,
  hoje: string,
  fimInclusivo = true,
): boolean {
  const i = dataCivil(inicio);
  const f = dataCivil(fim);
  if (dataCivil(hoje) !== hoje || (inicio != null && !i) || (fim != null && !f)) return false;
  return !(i && i > hoje) && !(f && (fimInclusivo ? f < hoje : f <= hoje));
}

interface VigenciaTaxa {
  estado: string;
  ativo: boolean;
  vigencia_inicio: string | Date;
  vigencia_fim: string | Date | null;
  promocao_inicio: string | Date | null;
  promocao_fim: string | Date | null;
}

/** Preserva [início, fim) do banco para vigência e fim inclusivo para promoção. */
export function taxaVigente(taxa: VigenciaTaxa, hoje: string): boolean {
  return taxa.estado === 'publicado' && taxa.ativo && Boolean(dataCivil(taxa.vigencia_inicio))
    && intervaloVigente(taxa.vigencia_inicio, taxa.vigencia_fim, hoje, false)
    && intervaloVigente(taxa.promocao_inicio, taxa.promocao_fim, hoje);
}
