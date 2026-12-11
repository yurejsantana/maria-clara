import { sanitizarFatosIA, type FatosExtraidosIA } from '../comercial/ia';
import { mascararDadosSensiveis } from './validacao';
import type { MemoriaComercial, MensagemIA } from './tipos';

const CAMPOS_MEMORIA = new Set([
  'nome', 'estabelecimento', 'segmento', 'cidade', 'uf', 'negocioEmOperacao',
  'volumeCartaoMensal', 'volumeCartaoProjetado', 'faturamentoTotal', 'faturamentoInformado',
  'faturamentoProjetado', 'faturamentoMin', 'faturamentoMax', 'tipoCliente', 'intencao',
  'marcaInteresse', 'marcaAtual', 'marcaDesejada', 'marcaMencionada', 'mesmoCpfTon', 'modelo', 'objecao',
  'objecoes', 'tentativasObjecao', 'produtosApresentados', 'orcamento', 'ultimaProposta',
  'intencaoCompra', 'linkSolicitado',
  'estadoPedido', 'acoesRealizadas', 'origem', 'preferenciaAtendimento', 'disponibilidade',
  'retornoCombinadoEm', 'observacoes',
]);

export interface ResultadoMemoria {
  memoria: MemoriaComercial;
  alteracoes: string[];
  correcoes: number;
}

/**
 * Mescla somente fatos comerciais permitidos. Valores novos e explícitos
 * corrigem os anteriores; nulos não apagam informação já confirmada.
 */
export function mesclarMemoria(
  anterior: MemoriaComercial | null | undefined,
  extraidos: Record<string, unknown>,
  em = new Date().toISOString(),
): ResultadoMemoria {
  const { fatos, camposIgnorados } = sanitizarFatosIA(extraidos);
  const memoria: MemoriaComercial = { ...(anterior ?? {}) };
  const correcoes = [...(memoria.correcoes ?? [])];
  const alteracoes: string[] = [];

  for (const [campo, valor] of Object.entries(fatos)) {
    if (!CAMPOS_MEMORIA.has(campo) || valor === null || valor === undefined || valor === '') continue;
    const anteriorNormalizado = memoria[campo as keyof MemoriaComercial];
    if (typeof valor === 'string') {
      (fatos as Record<string, unknown>)[campo] = mascararDadosSensiveis(valor.trim()).slice(0, 2_000);
    }
    if (anteriorNormalizado !== undefined && anteriorNormalizado !== null
      && String(anteriorNormalizado) !== String((fatos as Record<string, unknown>)[campo])) {
      correcoes.push({
        campo,
        anterior: anteriorNormalizado,
        novo: (fatos as Record<string, unknown>)[campo],
        em,
      });
      alteracoes.push(campo);
    } else if (anteriorNormalizado === undefined || anteriorNormalizado === null) {
      alteracoes.push(campo);
    }
    (memoria as Record<string, unknown>)[campo] = (fatos as Record<string, unknown>)[campo];
  }

  memoria.correcoes = correcoes.slice(-50);
  memoria.atualizadaEm = em;
  for (const ignorado of camposIgnorados) alteracoes.push(`ignorado:${ignorado}`);

  return { memoria, alteracoes, correcoes: correcoes.length };
}

/** Resumo determinístico e curto: complementa, mas não substitui, o histórico. */
export function resumirConversa(
  mensagens: MensagemIA[],
  anterior: string | null | undefined,
  limite = 900,
): string {
  const relevantes = mensagens
    .filter((mensagem) => mensagem.papel !== 'sistema')
    .slice(-8)
    .map((mensagem) => {
      const quem = mensagem.papel === 'cliente' ? 'cliente' : 'maria clara';
      return `${quem}: ${mascararDadosSensiveis(mensagem.conteudo).replace(/\s+/g, ' ').trim().slice(0, 180)}`;
    });
  const base = anterior?.trim() ? `${anterior.trim()}\n` : '';
  return `${base}${relevantes.join('\n')}`.slice(-limite).trim();
}

export function fatosDaMemoria(memoria: MemoriaComercial | null | undefined): FatosExtraidosIA {
  if (!memoria) return {};
  const fatos: Record<string, unknown> = {};
  for (const campo of CAMPOS_MEMORIA) {
    if (memoria[campo as keyof MemoriaComercial] !== undefined) {
      fatos[campo] = memoria[campo as keyof MemoriaComercial];
    }
  }
  return fatos as FatosExtraidosIA;
}
