import { buildApp } from '../apps/api/src/app';
import { inteligenciaRepo } from '@maria-clara/db';

const app = await buildApp();
const login = await app.inject({
  method: 'POST', url: '/api/v1/auth/login',
  payload: { email: 'admin@maria.local', senha: 'troque-esta-senha' },
});
const token = login.json().token as string;
const headers = { authorization: `Bearer ${token}` };

const perfis = [
  ['lead Ton', 'oi, quero contratar uma maquininha ton, faturamento 5 mil, minha cidade é crato'],
  ['lead Stone', 'quero contratar stone, faturamento 20 mil, minha cidade é crato'],
  ['cliente existente', 'já sou cliente stone e quero uma maquininha, faturamento 20 mil, minha cidade é crato'],
  ['faturamento projetado ausente', 'vou abrir meu negócio e quero contratar stone'],
  ['cidade fora do território', 'quero contratar stone, faturamento 20 mil, sou de são paulo'],
] as const;

for (const [nome, mensagem] of perfis) {
  const criada = await app.inject({
    method: 'POST', url: '/api/v1/laboratorio/sessoes', headers,
    payload: { nome, modo: 'simulado' },
  });
  const sessao = criada.json().sessao;
  const resposta = await app.inject({
    method: 'POST', url: `/api/v1/laboratorio/sessoes/${sessao.id}/mensagens`, headers,
    payload: { mensagem },
  });
  const corpo = resposta.json();
  const maria = corpo.mensagens.find((item: { papel: string }) => item.papel === 'maria_clara');
  console.log(`\n### ${nome}`);
  console.log(`cliente: ${mensagem}`);
  console.log(`maria clara: ${maria?.conteudo}`);
  console.log(`perfil: ${corpo.avaliacao.classificacao.perfil} | motivo: ${corpo.avaliacao.classificacao.motivo}`);
  console.log(`território: ${corpo.avaliacao.territorio?.resultado ?? 'desconhecido'} | intenção: ${corpo.avaliacao.intencao.intencao} | oferta: ${corpo.avaliacao.podeApresentarOferta}`);
  console.log(`ferramentas: ${corpo.ferramentas.map((item: { nome: string }) => item.nome).join(', ')}`);
  console.log(`tokens: ${corpo.uso.tokensEntrada}+${corpo.uso.tokensSaida} | custo estimado: R$ ${corpo.uso.custoEstimado.toFixed(6)} | bloqueios: ${corpo.bloqueios.join(', ') || 'nenhum'}`);
}

const usoSimulado = await inteligenciaRepo.usoMensal('simulado');
const usoReal = await inteligenciaRepo.usoMensal('openai');
console.log(`\n### consumo separado`);
console.log(`simulado: ${usoSimulado.sessoes} sessões | R$ ${usoSimulado.custo.toFixed(6)} | ${usoSimulado.tokensEntrada}+${usoSimulado.tokensSaida} tokens`);
console.log(`real: ${usoReal.sessoes} sessões | R$ ${usoReal.custo.toFixed(6)} | ${usoReal.tokensEntrada}+${usoReal.tokensSaida} tokens`);

await app.close();
process.exit(0);
