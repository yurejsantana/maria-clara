import 'dotenv/config';
import { executarSeed, fecharPool, garantirAdminDoAmbiente } from '@maria-clara/db';

try {
  const resultado = await executarSeed();
  await garantirAdminDoAmbiente();
  console.log(`Seed concluído: ${resultado.municipios} municípios`);
} catch (erro) {
  console.error('Falha no seed:', erro);
  process.exitCode = 1;
} finally {
  await fecharPool();
}
