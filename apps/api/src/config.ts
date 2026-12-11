import 'dotenv/config';
import { z } from 'zod';
import { exigirCredenciaisSeguras } from '@maria-clara/core';

const opcional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((valor) => (valor === '' ? undefined : valor), schema.optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.string().url().default('http://localhost:5173'),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  AUTH_PROVIDER: z.enum(['local', 'supabase']).default('local'),
  AUTH_JWT_SECRET: z.string().min(32, 'AUTH_JWT_SECRET deve ter pelo menos 32 caracteres'),
  AUTH_JWT_ISSUER: z.string().default('maria-clara-api'),
  AUTH_JWT_AUDIENCE: z.string().default('maria-clara'),
  AUTH_TOKEN_TTL_HOURS: z.coerce.number().int().positive().default(8),
  SUPABASE_URL: opcional(z.string().url()),
  SUPABASE_ANON_KEY: opcional(z.string()),
  STORAGE_DIR: z.string().default('./storage'),
  ADMIN_PASSWORD: opcional(z.string()),
  OPENAI_API_KEY: opcional(z.string().min(20)),
  OPENAI_BASE_URL: opcional(z.string().url()),
  OPENAI_API_BASE: opcional(z.string().url()),
}).superRefine((valores, contexto) => {
  if (valores.AUTH_PROVIDER !== 'supabase') return;
  if (!valores.SUPABASE_URL) {
    contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['SUPABASE_URL'], message: 'SUPABASE_URL é obrigatória com AUTH_PROVIDER=supabase' });
  }
  if (!valores.SUPABASE_ANON_KEY) {
    contexto.addIssue({ code: z.ZodIssueCode.custom, path: ['SUPABASE_ANON_KEY'], message: 'SUPABASE_ANON_KEY é obrigatória com AUTH_PROVIDER=supabase' });
  }
});

export type Config = z.infer<typeof schema>;

export const config: Config = schema.parse(process.env);

exigirCredenciaisSeguras({
  NODE_ENV: config.NODE_ENV,
  AUTH_JWT_SECRET: config.AUTH_JWT_SECRET,
  ADMIN_PASSWORD: config.ADMIN_PASSWORD,
  DATABASE_URL: config.DATABASE_URL,
});
