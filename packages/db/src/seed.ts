import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BLOCOS_PROMPT_V3, normalizarTexto } from '@maria-clara/core';
import { getPool, query } from './client';
import { garantirConjuntoV3 } from './repos/inteligencia';
import { sincronizarCatalogoLegado } from './repos/catalogo';

const ARQUIVO_MUNICIPIOS = process.env.MUNICIPIOS_FILE
  ?? path.resolve(process.cwd(), 'db/data/municipios.csv');

const ARQUIVO_SEED = process.env.SEED_FILE
  ?? path.resolve(process.cwd(), 'db/seed.sql');

interface Municipio {
  codigoIbge: number;
  nome: string;
  uf: string;
}

function interpretarLinha(linha: string): string[] {
  const campos: string[] = [];
  let atual = '';
  let dentroDeAspas = false;

  for (let i = 0; i < linha.length; i += 1) {
    const caractere = linha[i];
    if (caractere === '"') {
      if (dentroDeAspas && linha[i + 1] === '"') {
        atual += '"';
        i += 1;
      } else {
        dentroDeAspas = !dentroDeAspas;
      }
    } else if (caractere === ',' && !dentroDeAspas) {
      campos.push(atual);
      atual = '';
    } else {
      atual += caractere;
    }
  }

  campos.push(atual);
  return campos;
}

async function lerMunicipios(): Promise<Municipio[]> {
  const conteudo = (await readFile(ARQUIVO_MUNICIPIOS, 'utf8')).replace(/^\uFEFF/, '');
  const linhas = conteudo.split(/\r?\n/).filter((linha) => linha.trim().length > 0);
  linhas.shift();

  return linhas.map((linha) => {
    const [codigo, nome, uf] = interpretarLinha(linha);
    if (!codigo || !nome || !uf) {
      throw new Error(`Linha inválida em ${ARQUIVO_MUNICIPIOS}: ${linha}`);
    }
    return { codigoIbge: Number(codigo), nome, uf };
  });
}

export async function carregarMunicipios(): Promise<number> {
  const municipios = await lerMunicipios();
  const tamanhoLote = 500;

  for (let inicio = 0; inicio < municipios.length; inicio += tamanhoLote) {
    const lote = municipios.slice(inicio, inicio + tamanhoLote);
    const valores: unknown[] = [];
    const linhas: string[] = [];

    lote.forEach((municipio, indice) => {
      const base = indice * 4;
      linhas.push(`($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`);
      valores.push(
        municipio.codigoIbge,
        municipio.nome,
        normalizarTexto(municipio.nome),
        municipio.uf,
      );
    });

    await query(
      `insert into municipios_brasil (codigo_ibge, nome, nome_normalizado, uf)
       values ${linhas.join(', ')}
       on conflict (codigo_ibge) do update set
         nome = excluded.nome,
         nome_normalizado = excluded.nome_normalizado,
         uf = excluded.uf`,
      valores,
    );
  }

  return municipios.length;
}

export async function carregarSeed(): Promise<void> {
  const sql = await readFile(ARQUIVO_SEED, 'utf8');
  await query(sql);
  await garantirPromptsV3();
  await sincronizarCatalogoLegado();
}

export async function garantirPromptsV3(): Promise<void> {
  await garantirConjuntoV3(BLOCOS_PROMPT_V3.map((bloco) => ({ nome: bloco.nome, conteudo: bloco.conteudo })));
}

export async function executarSeed(): Promise<{ municipios: number }> {
  const municipios = await carregarMunicipios();
  await carregarSeed();
  return { municipios };
}

export async function contarRegistros(): Promise<Record<string, number>> {
  const resultado = await getPool().query<{ tabela: string; total: string }>(`
    select 'configuracoes' as tabela, count(*)::text as total from configuracoes
    union all select 'municipios_brasil', count(*)::text from municipios_brasil
    union all select 'cidades_territorio', count(*)::text from cidades_territorio
    union all select 'produtos', count(*)::text from produtos
    union all select 'ofertas', count(*)::text from ofertas
    union all select 'taxas', count(*)::text from taxas
  `);

  return Object.fromEntries(resultado.rows.map((linha) => [linha.tabela, Number(linha.total)]));
}
