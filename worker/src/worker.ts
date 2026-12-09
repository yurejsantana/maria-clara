import 'dotenv/config';
import { fecharPool, query } from '@maria-clara/db';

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

console.log(JSON.stringify({ nivel: 'info', evento: 'worker_iniciado' }));
const timer = setInterval(() => void verificarBanco(), INTERVALO_MS);
void verificarBanco();

async function encerrar(): Promise<void> {
  clearInterval(timer);
  await fecharPool();
  process.exit(0);
}

process.on('SIGINT', () => void encerrar());
process.on('SIGTERM', () => void encerrar());
