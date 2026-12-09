import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { getPool } from './client';

const DIR_PADRAO = path.resolve(process.cwd(), 'supabase/migrations');

async function garantirTabelaDeControle(): Promise<void> {
  await getPool().query(`
    create table if not exists schema_migrations (
      versao text primary key,
      checksum text not null,
      aplicada_em timestamptz not null default now()
    )
  `);
}

export async function aplicarMigrations(diretorio = process.env.MIGRATIONS_DIR ?? DIR_PADRAO): Promise<string[]> {
  const arquivos = (await readdir(diretorio))
    .filter((arquivo) => arquivo.endsWith('.sql'))
    .sort();

  await garantirTabelaDeControle();

  const client = await getPool().connect();
  const aplicadas: string[] = [];

  try {
    await client.query('select pg_advisory_lock(824201)');
    await garantirTabelaDeControle();

    for (const arquivo of arquivos) {
      const conteudo = await readFile(path.join(diretorio, arquivo), 'utf8');
      const checksum = createHash('sha256').update(conteudo).digest('hex');
      const existente = await client.query<{ checksum: string }>(
        'select checksum from schema_migrations where versao = $1',
        [arquivo],
      );

      if (existente.rowCount) {
        if (existente.rows[0]?.checksum !== checksum) {
          throw new Error(`Migration ${arquivo} já aplicada com conteúdo diferente`);
        }
        continue;
      }

      await client.query('begin');
      try {
        await client.query(conteudo);
        await client.query(
          'insert into schema_migrations (versao, checksum) values ($1, $2)',
          [arquivo, checksum],
        );
        await client.query('commit');
        aplicadas.push(arquivo);
      } catch (erro) {
        await client.query('rollback');
        throw erro;
      }
    }
  } finally {
    await client.query('select pg_advisory_unlock(824201)');
    client.release();
  }

  return aplicadas;
}

export async function resetarBanco(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Reset bloqueado em produção');
  }

  await getPool().query('drop schema if exists public cascade');
  await getPool().query('create schema public');
  await getPool().query('grant usage on schema public to public');
}
