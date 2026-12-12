function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const APENAS_MARCA = /^(?:ton|stone|maquininha|maquina|modelo|aparelho|produto|da|de|do|a|o|\s)+$/;

export function ehApenasMarcaOuGenerico(valor: unknown): boolean {
  const limpo = normalizar(String(valor ?? '')).replace(/[_/|()-]+/g, ' ').trim();
  if (!limpo) return true;
  return APENAS_MARCA.test(limpo);
}

export function normalizarProduto(valor: unknown): string {
  return normalizar(String(valor ?? ''))
    .replace(/[_/|()-]+/g, ' ')
    .replace(/\b(?:ton|stone|maquininha|maquina|modelo|aparelho|produto|da|de|do|a|o)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extrairAssinaturaModelo(textoNormalizado: string): string | null {
  const smart = textoNormalizado.match(/\bt3\s*smart\b/);
  if (smart) return 't3 smart';
  const curto = textoNormalizado.match(/\b(t[123])\b/);
  if (curto?.[1]) return curto[1];
  return null;
}

export function produtoDoTermo<T extends { id: string; nome: string; codigo: string }>(
  produtos: T[],
  termo: unknown,
): T | null {
  const bruto = String(termo ?? '').trim();
  if (!bruto) return null;

  const porId = produtos.find((produto) => produto.id === bruto);
  if (porId) return porId;

  const buscado = normalizarProduto(bruto);
  if (!buscado) return null;

  // 1. Correspondência exata por código ou nome normalizado.
  const exato = produtos.find((produto) =>
    normalizarProduto(produto.codigo) === buscado
    || normalizarProduto(produto.nome) === buscado
    || normalizarProduto(`${produto.nome} ${produto.codigo}`) === buscado);
  if (exato) return exato;

  // 2. Assinatura explícita de família Ton (t3 smart != t3 != t2 != t1).
  // Evita que "t3" ou "t3 normal" caia em "t3_smart" só porque t3_smart tem prioridade maior.
  const assinaturaBuscada = extrairAssinaturaModelo(buscado);
  if (assinaturaBuscada) {
    const porAssinatura = produtos.find((produto) => {
      const cand = normalizarProduto(`${produto.nome} ${produto.codigo}`);
      const assinaturaCand = extrairAssinaturaModelo(cand);
      return assinaturaCand === assinaturaBuscada;
    });
    if (porAssinatura) return porAssinatura;
    // Se pediu um modelo específico da família Ton (ex.: t1) que não existe ativo,
    // NÃO cair em outro modelo diferente.
    return null;
  }

  // Se o texto menciona um modelo desconhecido tipo "t4" ou "t9", não reaproveitar outro modelo.
  if (/\bt\d+\b/.test(buscado)) return null;

  // 3. Correspondência por todas as palavras sem colidir T3 com T3 Smart.
  const palavrasBuscadas = buscado.split(/\s+/);
  const porPalavras = produtos.find((produto) => {
    const candidato = normalizarProduto(`${produto.nome} ${produto.codigo}`);
    const palavras = new Set(candidato.split(/\s+/));
    if (palavras.has('smart') && !palavrasBuscadas.includes('smart')) return false;
    return palavrasBuscadas.every((palavra) => palavras.has(palavra));
  });
  if (porPalavras) return porPalavras;

  return produtos.find((produto) => {
    const candidato = normalizarProduto(`${produto.nome} ${produto.codigo}`);
    if (candidato.includes('smart') && !buscado.includes('smart')) return false;
    return candidato.includes(buscado);
  }) ?? null;
}

export interface ResolucaoProdutoComercial<T> {
  produto: T | null;
  termoSolicitado: string | null;
  origem: 'id' | 'codigo' | 'modelo' | 'produto' | 'fallback' | 'nao_encontrado';
  apenasMarca: boolean;
}

/**
 * Resolve o produto comercial com prioridade segura:
 * produtoId > codigo > modelo > produto > fallback.
 *
 * Nunca confunde nome de marca ("ton", "stone") com nome de produto e nunca
 * reaproveita silenciosamente o preço de outro modelo quando o modelo solicitado
 * não existe no catálogo ativo.
 */
export function resolverProdutoComercial<T extends { id: string; nome: string; codigo: string }>(
  produtos: T[],
  argumentos: {
    produtoId?: unknown;
    codigo?: unknown;
    modelo?: unknown;
    produto?: unknown;
  },
  fallback: T | null = null,
): ResolucaoProdutoComercial<T> {
  const tentativas: Array<{ chave: 'id' | 'codigo' | 'modelo' | 'produto'; valor: unknown }> = [
    { chave: 'id', valor: argumentos.produtoId },
    { chave: 'codigo', valor: argumentos.codigo },
    { chave: 'modelo', valor: argumentos.modelo },
    { chave: 'produto', valor: argumentos.produto },
  ];

  let termoNaoEncontrado: string | null = null;
  let recebeuApenasMarca = false;

  for (const tentativa of tentativas) {
    const bruto = String(tentativa.valor ?? '').trim();
    if (!bruto) continue;
    if (tentativa.chave !== 'id' && ehApenasMarcaOuGenerico(bruto)) {
      recebeuApenasMarca = true;
      continue;
    }
    const encontrado = produtoDoTermo(produtos, bruto);
    if (encontrado) {
      return {
        produto: encontrado,
        termoSolicitado: bruto,
        origem: tentativa.chave,
        apenasMarca: false,
      };
    }
    if (!termoNaoEncontrado) termoNaoEncontrado = bruto;
  }

  // Se foi pedido um modelo específico que NÃO existe, retorna null explicitamente.
  if (termoNaoEncontrado) {
    return {
      produto: null,
      termoSolicitado: termoNaoEncontrado,
      origem: 'nao_encontrado',
      apenasMarca: false,
    };
  }

  // Nenhum modelo específico (ou apenas o nome genérico da marca): usa recomendação padrão.
  if (fallback) {
    return {
      produto: fallback,
      termoSolicitado: null,
      origem: 'fallback',
      apenasMarca: recebeuApenasMarca,
    };
  }

  return {
    produto: null,
    termoSolicitado: null,
    origem: 'nao_encontrado',
    apenasMarca: recebeuApenasMarca,
  };
}
