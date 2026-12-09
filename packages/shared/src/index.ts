import { z } from 'zod';

export * from './configuracoes';
export * from './comercial';

export const PAPEIS = ['admin', 'gestor', 'atendente'] as const;
export type Papel = (typeof PAPEIS)[number];

export const perfilSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  papel: z.enum(PAPEIS),
  ativo: z.boolean(),
});

export type Perfil = z.infer<typeof perfilSchema>;

export const loginSchema = z.object({
  email: z.string().email('Informe um e-mail válido'),
  senha: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres'),
});

export type Login = z.infer<typeof loginSchema>;

export const criarUsuarioSchema = z.object({
  nome: z.string().min(2, 'Informe o nome'),
  email: z.string().email('Informe um e-mail válido'),
  papel: z.enum(PAPEIS),
  senha: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres'),
});

export type CriarUsuario = z.infer<typeof criarUsuarioSchema>;

export const atualizarConfiguracaoSchema = z.object({
  valor: z.unknown(),
});

export const configuracaoSchema = z.object({
  chave: z.string(),
  valor: z.unknown(),
  categoria: z.string(),
  descricao: z.string().nullable(),
  atualizadoEm: z.string(),
});

export type Configuracao = z.infer<typeof configuracaoSchema>;

export interface RespostaLogin {
  token: string;
  expiraEm: string;
  perfil: Perfil;
}

export interface RespostaErro {
  type: string;
  title: string;
  status: number;
  detail?: string;
  traceId?: string;
}
