import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from '../tests/helpers';

/**
 * Evidência reproduzível da regressão 3.4.1. Usa banco de teste e provedor
 * simulado; não envia mensagens reais nem publica prompt. A fixture T3 Smart
 * (R$ 191,88, 25%, R$ 143,91, 12x) é criada apenas no banco de teste.
 */
async function main() {
  await prepararBanco({ reset: true });
  const db = await import('@maria-clara/db');
  const { buildApp } = await import('../apps/api/src/app');
  const app = await buildApp();
  try {
    const login = await app.inject({
      method: 'POST', url: '/api/v1/auth/login',
      payload: { email: ADMIN_EMAIL, senha: ADMIN_SENHA },
    });
    const token = login.json().token as string;
    const auth = { authorization: `Bearer ${token}` };
    const conjuntos = await db.inteligenciaRepo.listarConjuntos();
    const conjuntoV3 = conjuntos.find((item) => item.codigo === 'v3_comercial')!.versao_id!;
    const t3Smart = (await db.produtosRepo.listar(false)).find((item) => item.codigo === 't3_smart')!.id;

    await db.v3Repo.salvarCondicaoFluxo({
      codigo: 'ton_convencional', produtoId: t3Smart, valorTabela: 191.88,
      descontoPercentual: 25, parcelasMax: 12, jurosPercentual: 0, freteGratis: false,
      prazoMinDias: null, prazoMaxDias: null,
      linkContratacao: 'https://ton.com.br/checkout/t3-smart-341',
      linkCartao: 'https://ton.com.br/checkout/t3-smart-341',
      pixChaveMascarada: null, pixBeneficiario: 'Operação de teste',
      territorio: ['crato'], aplicativos: {}, canais: {}, simulacao: true,
      vigenciaInicio: '2020-01-01', vigenciaFim: null, publicada: true, criadoPor: null,
    });

    const sessaoResp = await app.inject({
      method: 'POST', url: '/api/v1/laboratorio/sessoes', headers: auth,
      payload: { nome: 'evidência 3.4.1', modo: 'simulado', conjuntoVersaoId: conjuntoV3 },
    });
    const sessaoId = sessaoResp.json().sessao.id as string;
    const mensagens = [
      'Oi, quero uma máquina.',
      'Tenho uma padaria no Crato.',
      'Vendo uns 5 mil por mês no cartão.',
      'Quanto custa?',
    ];
    const linhas: string[] = [
      '# Evidência 3.4.1 — conversa obrigatória (modo simulado)',
      '',
      'Fixture de teste: T3 Smart, tabela R$ 191,88, desconto 25%, final R$ 143,91, até 12x.',
      'Link: https://ton.com.br/checkout/t3-smart-341. Nenhum valor é oficial da operação.',
      '',
    ];
    let ultimo: Record<string, unknown> | null = null;
    for (const mensagem of mensagens) {
      const resposta = await app.inject({
        method: 'POST', url: `/api/v1/laboratorio/sessoes/${sessaoId}/mensagens`,
        headers: auth, payload: { mensagem },
      });
      const corpo = resposta.json() as Record<string, unknown>;
      const lista = (corpo.mensagens as Array<Record<string, unknown>>) ?? [];
      const maria = [...lista].reverse().find((item) => item.papel === 'maria_clara');
      linhas.push(`## Cliente`, '', mensagem, '', `## Maria Clara`, '', String(maria?.conteudo ?? '(sem resposta)'), '');
      ultimo = corpo;
    }

    const diagnostico = (ultimo?.diagnostico ?? {}) as Record<string, any>;
    const ferramentas = ((ultimo?.ferramentas ?? []) as Array<Record<string, any>>);
    linhas.push('## Diagnóstico do último turno', '');
    linhas.push(`- fluxo V3: ${diagnostico.contextoV3?.fluxo ?? '—'}`);
    linhas.push(`- perfil: ${diagnostico.avaliacao?.classificacao?.perfil ?? '—'}`);
    linhas.push(`- produto sugerido: ${diagnostico.avaliacao?.produtoSugerido?.nome ?? '—'}`);
    linhas.push(`- pendências: ${(diagnostico.avaliacao?.camposFaltantes ?? []).join(', ') || 'nenhuma'}`);
    linhas.push(`- oferta: ${diagnostico.avaliacao?.permissoesV3?.oferta ? 'liberada' : 'bloqueada'}`);
    linhas.push(`- preço público: ${diagnostico.avaliacao?.permissoesV3?.precoPublico ? 'liberado' : 'bloqueado'}`);
    linhas.push(`- link: ${diagnostico.avaliacao?.permissoesV3?.link ? 'liberado' : 'bloqueado'}`, '');
    linhas.push('## Ferramentas do último turno', '');
    for (const ferramenta of ferramentas) {
      linhas.push(`### ${ferramenta.nome}`, '');
      linhas.push('Argumentos:', '```json', JSON.stringify(ferramenta.argumentos ?? null, null, 2), '```');
      linhas.push('Retorno:', '```json', JSON.stringify(ferramenta.resultado ?? null, null, 2), '```');
      linhas.push(`Erro: ${ferramenta.erro ?? 'nenhum'}`, '');
    }
    linhas.push('## Restrições determinísticas', '');
    for (const restricao of (diagnostico.restricoes ?? []) as string[]) linhas.push(`- ${restricao}`);
    console.log(linhas.join('\n'));
  } finally {
    await app.close();
    await db.fecharPool();
  }
}

main().catch((erro) => {
  console.error(erro);
  process.exitCode = 1;
});
