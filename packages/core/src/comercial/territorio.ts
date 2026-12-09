import { normalizarCidade } from '../texto';

export type ResultadoTerritorio = 'dentro' | 'fora' | 'desconhecido';
export type PerfilTerritorial = 'ton' | 'stone' | 'indefinido';

export interface MunicipioCandidato {
  codigoIbge: number;
  nome: string;
  uf: string;
}

export interface ValidacaoTerritorio {
  resultado: ResultadoTerritorio;
  perfil: PerfilTerritorial;
  cidadeNormalizada: string;
  municipio: MunicipioCandidato | null;
  candidatos: MunicipioCandidato[];
  exigeEsclarecimento: boolean;
  podeCriarOportunidadeStone: boolean;
  podeApresentarOferta: boolean;
  motivo: string;
  camposFaltantes: string[];
}

export interface OpcoesTerritorio {
  /** Ton é nacional. O padrão true evita bloquear a marca por engano. */
  tonNacional?: boolean;
  /** Quando informado, restringe a busca a esta UF. */
  uf?: string | null;
}

/**
 * A base de municípios deve ser consultada antes desta função. Ela recebe os
 * candidatos já filtrados pelo nome normalizado e decide entre dentro, fora e
 * desconhecido sem confundir cidade inexistente com cidade fora da franquia.
 */
export function validarTerritorio(
  cidade: string | null | undefined,
  candidatos: MunicipioCandidato[],
  municipiosDoTerritorio: Iterable<number>,
  opcoes: OpcoesTerritorio = {},
): ValidacaoTerritorio {
  const cidadeNormalizada = normalizarCidade(cidade ?? '');
  const uf = opcoes.uf?.trim().toUpperCase() || null;
  const tonNacional = opcoes.tonNacional !== false;
  const dentro = new Set(municipiosDoTerritorio);

  const base = {
    cidadeNormalizada,
    candidatos,
    exigeEsclarecimento: false,
    podeCriarOportunidadeStone: false,
    podeApresentarOferta: false,
    camposFaltantes: [] as string[],
  };

  if (!cidadeNormalizada) {
    return {
      ...base,
      resultado: 'desconhecido',
      perfil: 'indefinido',
      municipio: null,
      exigeEsclarecimento: true,
      motivo: 'cidade_ausente',
      camposFaltantes: ['cidade'],
    };
  }

  const filtrados = uf ? candidatos.filter((municipio) => municipio.uf.toUpperCase() === uf) : candidatos;

  if (filtrados.length === 0) {
    return {
      ...base,
      resultado: 'desconhecido',
      perfil: 'indefinido',
      municipio: null,
      exigeEsclarecimento: true,
      motivo: 'municipio_desconhecido',
      camposFaltantes: uf ? ['cidade'] : ['cidade', 'uf'],
    };
  }

  if (filtrados.length > 1 && !uf) {
    return {
      ...base,
      resultado: 'desconhecido',
      perfil: 'indefinido',
      municipio: null,
      exigeEsclarecimento: true,
      motivo: 'municipio_ambiguo',
      camposFaltantes: ['uf'],
    };
  }

  const municipio = uf
    ? filtrados.find((item) => item.uf.toUpperCase() === uf) ?? null
    : filtrados.find((item) => item.uf.toUpperCase() === 'CE') ?? filtrados[0] ?? null;

  if (!municipio) {
    return {
      ...base,
      resultado: 'desconhecido',
      perfil: 'indefinido',
      municipio: null,
      exigeEsclarecimento: true,
      motivo: 'municipio_desconhecido',
      camposFaltantes: ['cidade'],
    };
  }

  const naLista = dentro.has(municipio.codigoIbge);
  if (naLista) {
    return {
      ...base,
      resultado: 'dentro',
      perfil: 'stone',
      municipio,
      podeCriarOportunidadeStone: true,
      podeApresentarOferta: true,
      motivo: 'municipio_no_territorio',
    };
  }

  return {
    ...base,
    resultado: 'fora',
    perfil: tonNacional ? 'ton' : 'indefinido',
    municipio,
    motivo: 'municipio_fora_do_territorio',
    podeCriarOportunidadeStone: false,
    podeApresentarOferta: tonNacional,
  };
}

export function perfilExigeTerritorio(perfil: PerfilTerritorial): boolean {
  return perfil === 'stone';
}

export function podeCriarOportunidadeStone(
  perfil: PerfilTerritorial,
  territorio: Pick<ValidacaoTerritorio, 'resultado' | 'podeCriarOportunidadeStone'>,
): boolean {
  return perfil === 'stone' && territorio.resultado === 'dentro' && territorio.podeCriarOportunidadeStone;
}
