import { query } from '../client';

export interface RegistroAuditoria {
  atorId: string | null;
  acao: string;
  entidade: string;
  entidadeId?: string | null;
  dados?: Record<string, unknown>;
  ip?: string | null;
}

export async function registrar(registro: RegistroAuditoria): Promise<void> {
  await query(
    `insert into logs_auditoria (ator_id, ator_tipo, acao, entidade, entidade_id, dados, ip)
     values ($1, 'usuario', $2, $3, $4, $5::jsonb, $6)`,
    [
      registro.atorId,
      registro.acao,
      registro.entidade,
      registro.entidadeId ?? null,
      JSON.stringify(registro.dados ?? {}),
      registro.ip ?? null,
    ],
  );
}
