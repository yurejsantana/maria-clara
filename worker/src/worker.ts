import 'dotenv/config';
import { fecharPool, pedidosRepo, query } from '@maria-clara/db';

const INTERVALO_MS = Number(process.env.WORKER_HEARTBEAT_MS ?? 60_000);

async function verificarBanco(): Promise<void> {
  try {
    await query('select 1');
    console.log(JSON.stringify({ nivel: 'info', evento: 'heartbeat', horario: new Date().toISOString() }));
  } catch (erro) {
    console.error(JSON.stringify({
      nivel: 'error',
      evento: 'heartbeat_falhou',
      erro: erro instanceof Error ? erro.message : String(erro),
    }));
  }
}

/**
 * O worker nunca envia WhatsApp. Ele expira reservas e deixa a mensagem
 * candidata na fila para revisão humana enquanto a integração estiver desligada.
 */
async function processarPendencias(): Promise<void> {
  try {
    const expiradas = await pedidosRepo.expirarReservas();
    const tarefas = await pedidosRepo.listarTarefasFollowupPendentes();
    let enfileiradas = 0;
    for (const tarefa of tarefas) {
      const resposta = await query<{ total: string }>(
        `select count(*)::text as total from mensagens_teste
         where sessao_id = $1 and papel = 'cliente' and criado_em > $2`,
        [tarefa.sessao_teste_id, tarefa.agendada_para],
      );
      if (Number(resposta.rows[0]?.total ?? 0) > 0) {
        await pedidosRepo.marcarTarefaFollowup(tarefa.id, 'pulada', { motivo: 'resposta_do_cliente' });
        continue;
      }
      await pedidosRepo.marcarTarefaFollowup(tarefa.id, 'enfileirada', {
        simulado: true,
        canal: 'whatsapp_desativado',
        mensagemCandidata: 'retomada comercial aguardando aprovação humana',
        sequencia: tarefa.sequencia,
      });
      enfileiradas += 1;
    }
    if (expiradas || enfileiradas || tarefas.length) {
      console.log(JSON.stringify({
        nivel: 'info', evento: 'pendencias_processadas',
        reservas_expiradas: expiradas, tarefas_avaliadas: tarefas.length, followups_enfileirados: enfileiradas,
      }));
    }
  } catch (erro) {
    console.error(JSON.stringify({
      nivel: 'error', evento: 'pendencias_falharam',
      erro: erro instanceof Error ? erro.message : String(erro),
    }));
  }
}

console.log(JSON.stringify({ nivel: 'info', evento: 'worker_iniciado' }));
const timer = setInterval(() => { void verificarBanco(); void processarPendencias(); }, INTERVALO_MS);
void verificarBanco();
void processarPendencias();

async function encerrar(): Promise<void> {
  clearInterval(timer);
  await fecharPool();
  process.exit(0);
}

process.on('SIGINT', () => void encerrar());
process.on('SIGTERM', () => void encerrar());
