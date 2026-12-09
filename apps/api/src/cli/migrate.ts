import 'dotenv/config';
import { aplicarMigrations, fecharPool } from '@maria-clara/db';

try {
  const aplicadas = await aplicarMigrations();
  console.log(aplicadas.length ? `Migrations aplicadas: ${aplicadas.join(', ')}` : 'Nenhuma migration pendente');
} catch (erro) {
  console.error('Falha ao aplicar migrations:', erro);
  process.exitCode = 1;
} finally {
  await fecharPool();
}
