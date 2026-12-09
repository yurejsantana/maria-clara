export const CADENCIA_FOLLOWUP_MINUTOS = [30, 120, 1_440, 1_440, 720] as const;

export type MotivoPausaFollowup =
  | 'resposta_do_cliente'
  | 'opt_out'
  | 'comprovante_pendente'
  | 'pagamento_confirmado'
  | 'encaminhamento_realizado'
  | 'fora_do_horario'
  | 'conversa_encerrada';

export function pausaFollowup(motivo: MotivoPausaFollowup): { pausar: true; motivo: MotivoPausaFollowup } {
  return { pausar: true, motivo };
}

export function devePausarFollowup(estado: {
  respondeu?: boolean;
  optOut?: boolean;
  comprovantePendente?: boolean;
  pagamentoConfirmado?: boolean;
  encaminhamentoRealizado?: boolean;
  conversaEncerrada?: boolean;
}): MotivoPausaFollowup | null {
  if (estado.optOut) return 'opt_out';
  if (estado.respondeu) return 'resposta_do_cliente';
  if (estado.comprovantePendente) return 'comprovante_pendente';
  if (estado.pagamentoConfirmado) return 'pagamento_confirmado';
  if (estado.encaminhamentoRealizado) return 'encaminhamento_realizado';
  if (estado.conversaEncerrada) return 'conversa_encerrada';
  return null;
}

export interface HorarioComercial {
  abre: string;
  fecha: string;
}

export type GradeHorario = Record<'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom', HorarioComercial | null>;

export const GRADE_COMERCIAL_PADRAO: GradeHorario = {
  seg: { abre: '08:00', fecha: '18:00' },
  ter: { abre: '08:00', fecha: '18:00' },
  qua: { abre: '08:00', fecha: '18:00' },
  qui: { abre: '08:00', fecha: '18:00' },
  sex: { abre: '08:00', fecha: '18:00' },
  sab: null,
  dom: null,
};

const DIAS: Array<'dom' | 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab'> = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

function partesNoFuso(data: Date, fuso: string): { dia: number; hora: number; minuto: number } {
  const formato = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const partes = Object.fromEntries(formato.formatToParts(data).map((parte) => [parte.type, parte.value]));
  const indice = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(partes.weekday ?? '');
  return {
    dia: indice >= 0 ? indice : 0,
    hora: Number(partes.hour ?? 0),
    minuto: Number(partes.minute ?? 0),
  };
}

function minutosDoDia(texto: string): number {
  const [hora, minuto] = texto.split(':').map(Number);
  return (hora ?? 0) * 60 + (minuto ?? 0);
}

/**
 * Avança até o próximo horário comercial. O receptivo continua 24h; esta
 * função existe apenas para o follow-up ativo.
 */
export function proximoHorarioComercial(
  data: Date,
  fuso: string,
  grade: GradeHorario,
  intervaloMinutos = 0,
): Date {
  const candidato = new Date(data.getTime() + intervaloMinutos * 60_000);
  for (let tentativa = 0; tentativa < 14 * 24 * 4; tentativa += 1) {
    const partes = partesNoFuso(candidato, fuso);
    const janela = grade[DIAS[partes.dia]!] ?? null;
    if (janela) {
      const minutoAtual = partes.hora * 60 + partes.minuto;
      const abre = minutosDoDia(janela.abre);
      const fecha = minutosDoDia(janela.fecha);
      if (minutoAtual >= abre && minutoAtual < fecha) return candidato;
      if (minutoAtual < abre) {
        candidato.setTime(candidato.getTime() + (abre - minutoAtual) * 60_000);
        return candidato;
      }
    }
    // Próximo dia: avança para 00:00 no fuso por aproximação de 15 minutos.
    const restante = 15 - (partes.minuto % 15);
    candidato.setTime(candidato.getTime() + restante * 60_000);
  }
  return candidato;
}

export function agendaFollowup(
  inicio: Date,
  fuso: string,
  grade: GradeHorario,
): Date[] {
  const agenda: Date[] = [];
  let anterior = inicio;
  for (const minutos of CADENCIA_FOLLOWUP_MINUTOS) {
    const proxima = proximoHorarioComercial(anterior, fuso, grade, minutos);
    agenda.push(proxima);
    anterior = proxima;
  }
  return agenda;
}
