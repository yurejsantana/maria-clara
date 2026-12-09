export const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL ?? 'admin@teste.local';
export const ADMIN_SENHA = process.env.TEST_ADMIN_PASSWORD ?? 'senha-teste-123';

export async function prepararBanco(opcoes: { reset?: boolean } = {}): Promise<void> {
  const db = await import('@maria-clara/db');

  if (opcoes.reset) {
    await db.resetarBanco();
  }

  await db.aplicarMigrations();

  const contagem = await db.query<{ total: string }>('select count(*)::text as total from produtos');
  if (Number(contagem.rows[0]?.total ?? '0') === 0) {
    await db.executarSeed();
  }
  await db.garantirPromptsV3();

  await db.garantirAdmin({
    email: ADMIN_EMAIL,
    senha: ADMIN_SENHA,
    nome: 'Administrador de teste',
    atualizarSenha: true,
  });
}
