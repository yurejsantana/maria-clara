import { fecharPool } from '@maria-clara/db';
import { buildApp } from './app';
import { config } from './config';
import { retomarExecucoesPendentes } from './homologacao/servico';

const app = await buildApp();

async function encerrar(sinal: string): Promise<void> {
  app.log.info({ sinal }, 'encerrando api');
  await app.close();
  await fecharPool();
  process.exit(0);
}

process.on('SIGINT', () => void encerrar('SIGINT'));
process.on('SIGTERM', () => void encerrar('SIGTERM'));

try {
  await app.listen({ port: config.PORT, host: '0.0.0.0' });
  void retomarExecucoesPendentes().catch((erro) => {
    app.log.warn({ err: erro }, 'não foi possível retomar homologações pendentes');
  });
} catch (erro) {
  app.log.error(erro);
  process.exit(1);
}
