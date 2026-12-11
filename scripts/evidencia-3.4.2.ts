import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from '../tests/helpers';

const linkComplexo = 'https://ton.com.br/checkout/cart?userLag=tonmega_tier&userAnticipation=0&fbp=fb.1.1700000000000.1234567890123456789&utm_source=parceiro&utm_campaign=342&redirect=https%3A%2F%2Fton.com.br%2Fcheckout%3Fcupom%3DTON25';

/** Evidência reproduzível da 3.4.2; usa banco de teste e provedor simulado. */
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
      codigo: 'ton_convencional', produtoId: t3Smart, valorTabela: 194.88,
      descontoPercentual: 25, parcelasMax: 12, jurosPercentual: 0, freteGratis: false,
      prazoMinDias: null, prazoMaxDias: null,
      linkContratacao: linkComplexo, linkCartao: linkComplexo,
      pixChaveMascarada: null, pixBeneficiario: 'Operação de teste',
      territorio: ['crato'], aplicativos: {}, canais: {}, simulacao: true,
      vigenciaInicio: '2020-01-01', vigenciaFim: null, publicada: true, criadoPor: null,
    });

    const sessaoResp = await app.inject({
      method: 'POST', url: '/api/v1/laboratorio/sessoes', headers: auth,
      payload: { nome: 'evidência 3.4.2', modo: 'simulado', conjuntoVersaoId: conjuntoV3 },
    });
    const sessaoId = sessaoResp.json().sessao.id as string;
    const mensagens = [
      'Oi, quero uma máquina.',
      'Tenho uma padaria no Crato.',
      'Vendo uns 5 mil por mês no cartão.',
      'Quero sim.',
    ];
    const linhas: string[] = [
      '# Evidência 3.4.2 — link Ton complexo e confirmação afirmativa',
      '',
      'Fixture de teste: T3 Smart, tabela R$ 194,88, desconto 25%, final R$ 146,16, até 12x.',
      'O link contém parâmetros de rastreamento, 19 dígitos e uma URL codificada. Nenhum valor é oficial da operação.',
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
      linhas.push('## Cliente', '', mensagem, '', '## Maria Clara', '', String(maria?.conteudo ?? '(sem resposta)'), '');
      ultimo = corpo;
    }

    const diagnostico = (ultimo?.diagnostico ?? {}) as Record<string, any>;
    const ferramentas = ((ultimo?.ferramentas ?? []) as Array<Record<string, any>>);
    linhas.push('## Resultado do último turno', '');
    linhas.push(`- resposta segura: ${ultimo?.respostaSegura === true ? 'sim' : 'não'}`);
    linhas.push(`- bloqueios: ${JSON.stringify(ultimo?.bloqueios ?? [])}`);
    linhas.push(`- respostas rejeitadas: ${(ultimo?.respostasRejeitadas as unknown[] ?? []).length}`);
    linhas.push(`- fluxo V3: ${diagnostico.contextoV3?.fluxo ?? '—'}`);
    linhas.push(`- oferta: ${diagnostico.avaliacao?.permissoesV3?.oferta ? 'liberada' : 'bloqueada'}`);
    linhas.push(`- link: ${diagnostico.avaliacao?.permissoesV3?.link ? 'liberado' : 'bloqueado'}`, '');
    linhas.push('## Ferramentas do último turno', '');
    for (const ferramenta of ferramentas) {
      linhas.push(`### ${ferramenta.nome}`, '');
      linhas.push('Argumentos:', '```json', JSON.stringify(ferramenta.argumentos ?? null, null, 2), '```');
      linhas.push('Retorno:', '```json', JSON.stringify(ferramenta.resultado ?? null, null, 2), '```');
      linhas.push(`Erro: ${ferramenta.erro ?? 'nenhum'}`, '');
    }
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
