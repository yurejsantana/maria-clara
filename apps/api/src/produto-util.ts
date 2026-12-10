function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function normalizarProduto(valor: unknown): string {
  return normalizar(String(valor ?? ''))
    .replace(/[_/|()-]+/g, ' ')
    .replace(/\b(?:ton|stone|maquininha|maquina|modelo|aparelho|produto|da|de|do|a|o)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function produtoDoTermo<T extends { id: string; nome: string; codigo: string }>(
  produtos: T[],
  termo: unknown,
): T | null {
  const bruto = String(termo ?? '');
  const porId = produtos.find((produto) => produto.id === bruto.trim());
  if (porId) return porId;
  const buscado = normalizarProduto(bruto);
  if (!buscado) return null;
  const exato = produtos.find((produto) => normalizarProduto(produto.codigo) === buscado
    || normalizarProduto(produto.nome) === buscado
    || normalizarProduto(`${produto.nome} ${produto.codigo}`) === buscado);
  if (exato) return exato;
  return produtos.find((produto) => {
    const candidato = normalizarProduto(`${produto.nome} ${produto.codigo}`);
    const palavras = new Set(candidato.split(/\s+/));
    return buscado.split(/\s+/).every((palavra) => palavras.has(palavra));
  }) ?? produtos.find((produto) => normalizarProduto(`${produto.nome} ${produto.codigo}`).includes(buscado)) ?? null;
}
