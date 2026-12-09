const SEGREDOS_PADRAO = [
  'troque-por-uma-chave-aleatoria-de-32-caracteres',
  'chave-de-teste-com-mais-de-32-caracteres',
  'chave-de-ci-com-mais-de-32-caracteres',
];

const SENHAS_PADRAO = ['troque-esta-senha', 'senha-teste-123', 'admin', 'maria_clara'];

export interface AmbienteCredenciais {
  NODE_ENV: string;
  AUTH_JWT_SECRET?: string;
  ADMIN_PASSWORD?: string;
  DATABASE_URL?: string;
}

/**
 * Bloqueia produção com credenciais de desenvolvimento. Retorna a lista de
 * problemas; lista vazia significa ambiente seguro para iniciar.
 */
export function problemasDeCredenciais(ambiente: AmbienteCredenciais): string[] {
  if (ambiente.NODE_ENV !== 'production') {
    return [];
  }

  const problemas: string[] = [];
  const segredo = ambiente.AUTH_JWT_SECRET ?? '';

  if (segredo.length < 32) {
    problemas.push('AUTH_JWT_SECRET precisa ter pelo menos 32 caracteres');
  }
  if (SEGREDOS_PADRAO.some((padrao) => segredo.includes(padrao))) {
    problemas.push('AUTH_JWT_SECRET ainda usa o valor de exemplo; gere uma chave aleatória');
  }

  const senha = ambiente.ADMIN_PASSWORD;
  if (senha && SENHAS_PADRAO.includes(senha)) {
    problemas.push('ADMIN_PASSWORD ainda usa a senha padrão de desenvolvimento');
  }

  if (ambiente.DATABASE_URL && /\/\/maria_clara:maria_clara@/.test(ambiente.DATABASE_URL)) {
    problemas.push('DATABASE_URL usa usuário e senha padrão de desenvolvimento');
  }

  return problemas;
}

export function exigirCredenciaisSeguras(ambiente: AmbienteCredenciais): void {
  const problemas = problemasDeCredenciais(ambiente);
  if (problemas.length > 0) {
    throw new Error(`Configuração insegura para produção:\n- ${problemas.join('\n- ')}`);
  }
}
