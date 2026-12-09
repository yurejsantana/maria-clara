import { normalizarTexto } from '../texto';

export type IntencaoComercial =
  | 'indefinida'
  | 'nova_contratacao'
  | 'contratacao_adicional'
  | 'suporte'
  | 'cancelamento'
  | 'relacionamento'
  | 'duvida'
  | 'recrutamento'
  | 'outro';

export type TipoClienteComercial =
  | 'indefinido'
  | 'novo'
  | 'cliente_stone'
  | 'cliente_ton'
  | 'cliente_ambos';

export type RotaComercial =
  | 'funil_comercial'
  | 'canal_oficial'
  | 'intervencao_humana'
  | 'esclarecer'
  | 'banco_curriculos';

export interface CanalOficial {
  id: string;
  marca: 'ton' | 'stone';
  tipo: string;
  rotulo: string;
  telefone: string | null;
  url: string | null;
  validadoEm: string | Date | null;
  ativo: boolean;
}

export interface DecisaoIntencao {
  tipoCliente: TipoClienteComercial;
  intencao: IntencaoComercial;
  comercial: boolean;
  rota: RotaComercial;
  marcaFluxo: 'ton' | 'stone' | null;
  canal: CanalOficial | null;
  podeCriarOportunidade: boolean;
  podeCriarFollowupVendas: boolean;
  exigeFaturamento: boolean;
  exigeTerritorio: boolean;
  exigeHumano: boolean;
  motivo: string;
  camposFaltantes: string[];
}

export interface EntradaIntencao {
  tipoCliente?: TipoClienteComercial | null;
  intencao?: IntencaoComercial | string | null;
  marcaInteresse?: 'ton' | 'stone' | null;
  canais?: CanalOficial[];
  linkBancoCurriculos?: string | null;
}

const INTENCOES_VALIDAS: ReadonlySet<string> = new Set([
  'indefinida', 'nova_contratacao', 'contratacao_adicional', 'suporte', 'cancelamento',
  'relacionamento', 'duvida', 'recrutamento', 'outro',
]);

const NAO_COMERCIAIS: ReadonlySet<IntencaoComercial> = new Set([
  'suporte', 'cancelamento', 'relacionamento', 'duvida', 'recrutamento', 'outro', 'indefinida',
]);

export function normalizarIntencao(valor: string | null | undefined): IntencaoComercial {
  if (!valor) return 'indefinida';
  const normalizado = normalizarTexto(valor).replace(/\s+/g, '_');
  if (normalizado === 'contratar') return 'nova_contratacao';
  if (normalizado === 'contratacao_adicional' || normalizado === 'contratar_adicional') {
    return 'contratacao_adicional';
  }
  return INTENCOES_VALIDAS.has(normalizado) ? normalizado as IntencaoComercial : 'outro';
}

export function normalizarTipoCliente(valor: string | null | undefined): TipoClienteComercial {
  const normalizado = (valor ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  if (['novo', 'cliente_stone', 'cliente_ton', 'cliente_ambos'].includes(normalizado)) {
    return normalizado as TipoClienteComercial;
  }
  return 'indefinido';
}

export function canalValido(canal: CanalOficial): boolean {
  return Boolean(
    canal.ativo
    && canal.validadoEm
    && (canal.telefone?.trim() || canal.url?.trim()),
  );
}

function canalDaMarca(canais: CanalOficial[], marca: 'ton' | 'stone'): CanalOficial | null {
  return canais.find((canal) => canal.marca === marca && canalValido(canal)) ?? null;
}

/**
 * Decide o caminho antes de qualquer oferta. Cliente existente não é descartado
 * nem convertido automaticamente em lead novo: a intenção é que define a rota.
 */
export function decidirIntencao(entrada: EntradaIntencao): DecisaoIntencao {
  const tipoCliente = normalizarTipoCliente(entrada.tipoCliente);
  const intencao = normalizarIntencao(entrada.intencao);
  const canais = entrada.canais ?? [];
  const comercial = intencao === 'nova_contratacao' || intencao === 'contratacao_adicional';
  const base = {
    tipoCliente,
    intencao,
    comercial,
    marcaFluxo: null as 'ton' | 'stone' | null,
    canal: null as CanalOficial | null,
    podeCriarOportunidade: false,
    podeCriarFollowupVendas: false,
    exigeFaturamento: false,
    exigeTerritorio: false,
    exigeHumano: false,
    camposFaltantes: [] as string[],
  };

  if (intencao === 'recrutamento') {
    return {
      ...base,
      rota: 'banco_curriculos',
      exigeHumano: !entrada.linkBancoCurriculos,
      motivo: entrada.linkBancoCurriculos ? 'banco_curriculos_configurado' : 'banco_curriculos_pendente',
      camposFaltantes: entrada.linkBancoCurriculos ? [] : ['link_banco_curriculos'],
    };
  }

  if (intencao === 'indefinida') {
    return {
      ...base,
      rota: 'esclarecer',
      motivo: 'intencao_indefinida',
      camposFaltantes: ['intencao'],
    };
  }

  if (!comercial) {
    const marca = entrada.marcaInteresse ?? (
      tipoCliente === 'cliente_stone' ? 'stone'
        : tipoCliente === 'cliente_ton' ? 'ton'
          : tipoCliente === 'cliente_ambos' ? 'stone' : null
    );
    const canal = marca ? canalDaMarca(canais, marca) : null;
    return {
      ...base,
      rota: canal ? 'canal_oficial' : 'intervencao_humana',
      marcaFluxo: marca,
      canal,
      exigeHumano: !canal,
      motivo: canal ? 'encaminhar_canal_validado' : 'canal_nao_validado',
      camposFaltantes: canal ? [] : ['canal_oficial_validado'],
    };
  }

  // Nova contratação ou contratação adicional: ambos seguem o fluxo comercial.
  // A marca pode ser preferência; sem marca, a classificação por faturamento decide.
  const marcaFluxo = entrada.marcaInteresse ?? null;
  if (tipoCliente === 'indefinido') {
    return {
      ...base,
      rota: 'esclarecer',
      marcaFluxo,
      motivo: 'tipo_cliente_indefinido',
      camposFaltantes: ['tipo_cliente', 'faturamento'],
      exigeFaturamento: true,
    };
  }

  return {
    ...base,
    rota: 'funil_comercial',
    marcaFluxo,
    podeCriarOportunidade: marcaFluxo === 'stone',
    podeCriarFollowupVendas: true,
    exigeFaturamento: true,
    exigeTerritorio: marcaFluxo === 'stone',
    motivo: intencao === 'contratacao_adicional'
      ? 'contratacao_adicional_segue_funil'
      : 'nova_contratacao_segue_funil',
    camposFaltantes: marcaFluxo === 'stone' ? ['cidade', 'faturamento'] : ['faturamento'],
  };
}

export function naoGeraOportunidadeNemFollowup(decisao: DecisaoIntencao): boolean {
  return !decisao.comercial || decisao.rota !== 'funil_comercial';
}
