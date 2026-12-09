import 'dotenv/config';
import { fecharPool, garantirAdminDoAmbiente } from '@maria-clara/db';

async function principal(): Promise<void> {
  try {
    await garantirAdminDoAmbiente();
    console.log('Administrador garantido');
  } finally {
    await fecharPool();
  }
}

principal().catch((erro: unknown) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exitCode = 1;
});
