import { useEffect, useState, type FormEvent } from 'react';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';
import { Alerta, Botao, Campo, entrada, Modal } from './ui';

export interface RascunhoTreinamento {
  origem: 'laboratorio' | 'homologacao' | 'manual';
  sessaoTesteId?: string | null;
  homologacaoResultadoId?: string | null;
  mensagemCliente: string;
  respostaOriginal?: string | null;
  marca?: 'ton' | 'stone' | 'geral';
  fluxo?: string;
  categoria?: string;
  contexto?: string | null;
}

const CATEGORIAS_SUGERIDAS: Array<{ valor: string; rotulo: string }> = [
  { valor: 'qualificacao', rotulo: 'Qualificação' },
  { valor: 'apresentacao_produto', rotulo: 'Apresentação de produto' },
  { valor: 'duvida_pre_venda', rotulo: 'Dúvida pré-venda' },
  { valor: 'objecao_preco', rotulo: 'Objeção de preço' },
  { valor: 'taxas_concorrencia', rotulo: 'Taxas e concorrência' },
  { valor: 'fechamento_link', rotulo: 'Fechamento e link' },
  { valor: 'pronta_entrega', rotulo: 'Pronta entrega' },
  { valor: 'stone_territorio', rotulo: 'Stone no território' },
  { valor: 'stone_fora_territorio', rotulo: 'Stone fora do território' },
  { valor: 'suporte_cliente', rotulo: 'Suporte a cliente' },
  { valor: 'seguranca_comercial', rotulo: 'Segurança comercial' },
  { valor: 'geral', rotulo: 'Geral' },
];

const FLUXOS_SUGERIDOS: Array<{ valor: string; rotulo: string }> = [
  { valor: 'ton_convencional', rotulo: 'Ton convencional' },
  { valor: 'ton_pronta_entrega', rotulo: 'Ton pronta entrega' },
  { valor: 'stone_pre_venda', rotulo: 'Pré-venda Stone' },
  { valor: 'stone_fora_territorio', rotulo: 'Stone fora do território' },
  { valor: 'suporte', rotulo: 'Suporte a cliente' },
  { valor: 'geral', rotulo: 'Geral' },
];

export function ModalTreinamento({
  aberto,
  inicial,
  onFechar,
  onSalvo,
}: {
  aberto: boolean;
  inicial: RascunhoTreinamento | null;
  onFechar: () => void;
  onSalvo?: (mensagem: string) => void;
}) {
  const { token } = useAuth();
  const [mensagemCliente, setMensagemCliente] = useState('');
  const [respostaOriginal, setRespostaOriginal] = useState('');
  const [respostaDesejada, setRespostaDesejada] = useState('');
  const [explicacao, setExplicacao] = useState('');
  const [marca, setMarca] = useState<'ton' | 'stone' | 'geral'>('geral');
  const [fluxo, setFluxo] = useState('geral');
  const [categoria, setCategoria] = useState('geral');
  const [contexto, setContexto] = useState('');
  const [tags, setTags] = useState('');
  const [aprovarAgora, setAprovarAgora] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto || !inicial) return;
    setMensagemCliente(inicial.mensagemCliente || '');
    setRespostaOriginal(inicial.respostaOriginal || '');
    setRespostaDesejada('');
    setExplicacao('');
    setMarca(inicial.marca ?? 'geral');
    setFluxo(inicial.fluxo ?? 'geral');
    setCategoria(inicial.categoria ?? 'geral');
    setContexto(inicial.contexto ?? '');
    setTags('');
    setAprovarAgora(true);
    setErro(null);
  }, [aberto, inicial]);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (!inicial) return;
    setSalvando(true);
    setErro(null);
    try {
      await api('/api/v1/treinamento/exemplos', {
        metodo: 'POST',
        token,
        corpo: {
          origem: inicial.origem,
          sessaoTesteId: inicial.sessaoTesteId ?? null,
          homologacaoResultadoId: inicial.homologacaoResultadoId ?? null,
          mensagemCliente: mensagemCliente.trim(),
          respostaOriginal: respostaOriginal.trim() || null,
          respostaDesejada: respostaDesejada.trim(),
          explicacao: explicacao.trim() || null,
          marca,
          fluxo,
          categoria,
          contexto: contexto.trim() || null,
          tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
          status: aprovarAgora ? 'aprovado' : 'rascunho',
        },
      });
      onSalvo?.(
        aprovarAgora
          ? 'Exemplo de treinamento aprovado e disponível para orientar o estilo da Maria Clara.'
          : 'Exemplo salvo em rascunho; aprove-o em Maria Clara → Exemplos de treinamento quando quiser ativá-lo.',
      );
      onFechar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar exemplo de treinamento');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      aberto={aberto}
      titulo="Ensinar Maria Clara (Exemplo de Treinamento)"
      descricao="Registre como você gostaria que a Maria Clara tivesse respondido. Exemplos aprovados orientam estilo e condução comercial, sem substituir preços, taxas ou links do Catálogo e sem alterar prompts publicados."
      onFechar={onFechar}
      largura="max-w-3xl"
    >
      <form onSubmit={(e) => void salvar(e)} className="space-y-4">
        {erro && <Alerta>{erro}</Alerta>}

        <Campo rotulo="Mensagem do cliente">
          <textarea
            required
            className={`${entrada} min-h-20`}
            value={mensagemCliente}
            onChange={(e) => setMensagemCliente(e.target.value)}
            placeholder="O que o cliente perguntou ou disse"
          />
        </Campo>

        {respostaOriginal && (
          <Campo rotulo="Resposta original da Maria Clara" dica="preservada para comparação e auditoria">
            <textarea
              className={`${entrada} min-h-20 bg-slate-50 text-slate-600`}
              value={respostaOriginal}
              onChange={(e) => setRespostaOriginal(e.target.value)}
            />
          </Campo>
        )}

        <Campo
          rotulo="Como a Maria Clara deveria ter respondido"
          dica="Evite colocar preços, taxas ou links fixos aqui — esses dados sempre vêm do Catálogo e das Taxas vigentes."
        >
          <textarea
            required
            className={`${entrada} min-h-28`}
            value={respostaDesejada}
            onChange={(e) => setRespostaDesejada(e.target.value)}
            placeholder="Escreva a resposta ideal com o tom e a condução comercial desejados..."
          />
        </Campo>

        <Campo rotulo="Explicação / ensinamento (por que responder assim?)">
          <textarea
            className={`${entrada} min-h-20`}
            value={explicacao}
            onChange={(e) => setExplicacao(e.target.value)}
            placeholder="Ex.: Cliente em dúvida pré-venda sobre garantia não deve ser tratado como suporte; acolher e qualificar antes."
          />
        </Campo>

        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Marca">
            <select className={entrada} value={marca} onChange={(e) => setMarca(e.target.value as 'ton' | 'stone' | 'geral')}>
              <option value="geral">Geral (Ton e Stone)</option>
              <option value="ton">Ton</option>
              <option value="stone">Stone</option>
            </select>
          </Campo>
          <Campo rotulo="Fluxo">
            <select className={entrada} value={fluxo} onChange={(e) => setFluxo(e.target.value)}>
              {FLUXOS_SUGERIDOS.map((item) => <option key={item.valor} value={item.valor}>{item.rotulo}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Categoria">
            <select className={entrada} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              {CATEGORIAS_SUGERIDAS.map((item) => <option key={item.valor} value={item.valor}>{item.rotulo}</option>)}
            </select>
          </Campo>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Contexto adicional" dica="opcional">
            <input
              className={entrada}
              value={contexto}
              onChange={(e) => setContexto(e.target.value)}
              placeholder="Ex.: Cliente perguntando antes de fechar"
            />
          </Campo>
          <Campo rotulo="Tags" dica="separe por vírgula">
            <input
              className={entrada}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="garantia, pre-venda, t3-smart"
            />
          </Campo>
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-brand-50/60 px-3 py-2.5 text-xs text-brand-900">
          <input
            type="checkbox"
            checked={aprovarAgora}
            onChange={(e) => setAprovarAgora(e.target.checked)}
          />
          <span>
            <strong>Aprovar imediatamente</strong> para uso como exemplo recuperado (até 3 exemplos relevantes por turno; sem alterar prompts publicados).
          </span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Botao tipo="button" variante="secundario" onClick={onFechar}>Cancelar</Botao>
          <Botao tipo="submit" disabled={salvando}>
            <GraduationCap size={15} /> {salvando ? 'Salvando...' : 'Salvar exemplo'}
          </Botao>
        </div>
      </form>
    </Modal>
  );
}
