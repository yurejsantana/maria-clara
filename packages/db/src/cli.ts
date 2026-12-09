import 'dotenv/config';
import { garantirAdminDoAmbiente } from './admin';
import { fecharPool } from './client';
import { aplicarMigrations, resetarBanco } from './migrate';
import { contarRegistros, executarSeed } from './seed';

async function principal(): Promise<void> {
  const comando = process.argv[2];
  const argumentos = process.argv.slice(3);

  switch (comando) {
    case 'migrate': {
      const aplicadas = await aplicarMigrations();
      console.log(aplicadas.length ? `Migrations aplicadas: ${aplicadas.join(', ')}` : 'Nenhuma migration pendente');
      break;
    }
    case 'seed': {
      const resultado = await executarSeed();
      const contagens = await contarRegistros();
      console.log(`Municípios carregados: ${resultado.municipios}`);
      console.table(contagens);
      break;
    }
    case 'admin': {
      await garantirAdminDoAmbiente();
      console.log('Administrador garantido');
      break;
    }
    case 'setup': {
      const aplicadas = await aplicarMigrations();
      console.log(`Migrations: ${aplicadas.length}`);
      await executarSeed();
      await garantirAdminDoAmbiente();
      console.log('Banco pronto');
      break;
    }
    case 'reset': {
      if (!argumentos.includes('--force')) {
        throw new Error('Use --force para recriar o schema');
      }
      if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DESTRUCTIVE_RESET !== 'true') {
        throw new Error('db:reset é bloqueado em produção; use migrations incrementais');
      }
      await resetarBanco();
      const aplicadas = await aplicarMigrations();
      await executarSeed();
      await garantirAdminDoAmbiente();
      console.log(`Banco recriado com ${aplicadas.length} migrations`);
      break;
    }
    default:
      console.log('Comandos: migrate | seed | admin | setup | reset --force');
  }
}

principal()
  .catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => fecharPool());
