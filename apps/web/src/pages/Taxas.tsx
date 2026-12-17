import { dataParaInput, hojeComercialWeb } from '../lib/datas';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calculator, Check, Download, Pencil, Plus, Upload } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';
import { Alerta, BadgeEstado, Botao, Campo, entrada, Modal, Vazio } from '../components/ui';

interface Taxa {
  id: string;
  plano: string;
  bandeira: string;
  prazo: string;
  modalidade: string;
  parcelas: number;
  faixaId: string | null;
  periodo: string;
  percentual: string;
  vigenciaInicio: string;
  vigenciaFim: string | null;
  promocaoInicio: string | null;
  promocaoFim: string | null;
  fonte: string;
  estado: string;
}

interface Faixa {
  id: string;
  rotulo: string;
  minimo: string;
  maximo: string | null;
}

const ROTULOS: Record<string, string> = {
  visa_mastercard: 'Visa/Master',
  elo_amex: 'Elo/Amex',
  na_hora: 'na hora',
  um_dia_util: '1 dia útil',
  debito: 'débito',
  credito_a_vista: 'crédito à vista',
  credito_parcelado: 'crédito parcelado',
  pix: 'pix',
  promocional: 'promocional',
  pos_promocional: 'pós-promocional',
};

const taxaInicial = () => ({
  plano: 'Ton Mega+',
  bandeira: 'visa_mastercard',
  prazo: 'um_dia_util',
  modalidade: 'debito',
  parcelas: 1,
  faixaId: '',
  periodo: 'promocional',
  percentual: 0,
  vigenciaInicio: hojeComercialWeb(),
  vigenciaFim: '',
  promocaoInicio: '',
  promocaoFim: '',
  fonte: '',
  estado: 'rascunho',
});

const formatarData = new Intl.DateTimeFormat('pt-BR');

export function Taxas() {
  const { perfil, token } = useAuth();
  const podeEditar = perfil?.papel === 'admin';

  const [taxas, setTaxas] = useState<Taxa[]>([]);
  const [faixas, setFaixas] = useState<Faixa[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [filtroPlano, setFiltroPlano] = useState('');
  const [filtroBandeira, setFiltroBandeira] = useState('');
  const [filtroModalidade, setFiltroModalidade] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');

  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState<Taxa | null>(null);
  const [form, setForm] = useState(taxaInicial);
  const [salvando, setSalvando] = useState(false);

  const [modalImportacao, setModalImportacao] = useState(false);
  const [csv, setCsv] = useState('');
  const [resultadoImportacao, setResultadoImportacao] = useState<{ importadas: number; rejeitadas: { linha: number; motivo: string }[] } | null>(null);

  const [calcValor, setCalcValor] = useState(1000);
  const [calcPercentual, setCalcPercentual] = useState(1.99);
  const [calcResultado, setCalcResultado] = useState<{ valorTaxa: string; valorLiquido: string } | null>(null);

  const planos = useMemo(() => [...new Set(taxas.map((taxa) => taxa.plano))], [taxas]);

  const filtradas = useMemo(() => taxas.filter((taxa) => (
    (!filtroPlano || taxa.plano === filtroPlano)
    && (!filtroBandeira || taxa.bandeira === filtroBandeira)
    && (!filtroModalidade || taxa.modalidade === filtroModalidade)
    && (!filtroEstado || taxa.estado === filtroEstado)
  )), [taxas, filtroPlano, filtroBandeira, filtroModalidade, filtroEstado]);

  async function carregar() {
    try {
      const [resposta, respostaFaixas] = await Promise.all([
        api<{ taxas: Taxa[] }>('/api/v1/taxas', { token }),
        api<{ faixas: Faixa[] }>('/api/v1/faixas', { token }),
      ]);
      setTaxas(resposta.taxas);
      setFaixas(respostaFaixas.faixas);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar taxas');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, [token]);

  function notificar(mensagem: string) {
    setAviso(mensagem);
    setErro(null);
    window.setTimeout(() => setAviso(null), 3500);
  }

  function abrir(taxa?: Taxa) {
    setErro(null);
    setEditando(taxa ?? null);
    setForm(
      taxa
        ? {
            plano: taxa.plano,
            bandeira: taxa.bandeira,
            prazo: taxa.prazo,
            modalidade: taxa.modalidade,
            parcelas: taxa.parcelas,
            faixaId: taxa.faixaId ?? '',
            periodo: taxa.periodo,
            percentual: Number(taxa.percentual),
            vigenciaInicio: dataParaInput(taxa.vigenciaInicio),
            vigenciaFim: dataParaInput(taxa.vigenciaFim),
            promocaoInicio: dataParaInput(taxa.promocaoInicio),
            promocaoFim: dataParaInput(taxa.promocaoFim),
            fonte: taxa.fonte,
            estado: taxa.estado,
          }
        : taxaInicial(),
    );
    setModal(true);
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setErro(null);
    const corpo = {
      ...form,
      faixaId: form.faixaId || null,
      percentual: Number(form.percentual),
      parcelas: form.modalidade === 'credito_parcelado' ? Number(form.parcelas) : 1,
      vigenciaFim: form.vigenciaFim || null,
      promocaoInicio: form.promocaoInicio || null,
      promocaoFim: form.promocaoFim || null,
    };

    try {
      if (editando) {
        await api(`/api/v1/taxas/${editando.id}`, { metodo: 'PUT', corpo, token });
      } else {
        await api('/api/v1/taxas', { metodo: 'POST', corpo, token });
      }
      setModal(false);
      notificar('taxa salva');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar taxa');
    } finally {
      setSalvando(false);
    }
  }

  async function mudarEstado(taxa: Taxa, estado: string) {
    try {
      await api(`/api/v1/taxas/${taxa.id}/estado`, { metodo: 'PATCH', corpo: { estado }, token });
      notificar(`taxa ${estado}`);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao alterar estado');
    }
  }

  async function exportar() {
    try {
      const resposta = await fetch('/api/v1/taxas/export.csv', {
        headers: { authorization: `Bearer ${token}` },
      });
      if (!resposta.ok) throw new Error('Falha ao exportar');
      const conteudo = await resposta.blob();
      const url = URL.createObjectURL(conteudo);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'taxas.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setErro('não foi possível exportar o CSV');
    }
  }

  async function importar(evento: FormEvent) {
    evento.preventDefault();
    setSalvando(true);
    setErro(null);
    try {
      const resposta = await api<{ importadas: number; rejeitadas: { linha: number; motivo: string }[] }>(
        '/api/v1/taxas/import',
        { metodo: 'POST', corpo: { csv }, token },
      );
      setResultadoImportacao(resposta);
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao importar CSV');
    } finally {
      setSalvando(false);
    }
  }

  async function calcular(evento: FormEvent) {
    evento.preventDefault();
    try {
      const resposta = await api<{ resultado: { valorTaxa: string; valorLiquido: string } }>(
        '/api/v1/calculadora/taxa',
        { metodo: 'POST', corpo: { valor: calcValor, percentual: calcPercentual }, token },
      );
      setCalcResultado(resposta.resultado);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao calcular');
    }
  }

  if (carregando) {
    return <p className="text-sm text-slate-500">carregando taxas...</p>;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">tabela de taxas</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              taxa por plano, bandeira, modalidade, parcelas e prazo, com vigência sem sobreposição.
              percentuais em rascunho servem para simulação e não entram no atendimento.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Botao variante="secundario" onClick={() => void exportar()}><Download size={15} /> exportar</Botao>
            {podeEditar && (
              <>
                <Botao variante="secundario" onClick={() => { setResultadoImportacao(null); setCsv(''); setModalImportacao(true); }}>
                  <Upload size={15} /> importar
                </Botao>
                <Botao onClick={() => abrir()}><Plus size={15} /> nova taxa</Botao>
              </>
            )}
          </div>
        </div>
        {erro && <div className="mt-4"><Alerta>{erro}</Alerta></div>}
        {aviso && <div className="mt-4"><Alerta tipo="sucesso"><Check size={14} className="mr-1 inline" />{aviso}</Alerta></div>}

        <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo rotulo="plano">
            <select className={entrada} value={filtroPlano} onChange={(e) => setFiltroPlano(e.target.value)}>
              <option value="">todos</option>
              {planos.map((plano) => <option key={plano} value={plano}>{plano}</option>)}
            </select>
          </Campo>
          <Campo rotulo="bandeira">
            <select className={entrada} value={filtroBandeira} onChange={(e) => setFiltroBandeira(e.target.value)}>
              <option value="">todas</option>
              <option value="visa_mastercard">Visa/Master</option>
              <option value="elo_amex">Elo/Amex</option>
            </select>
          </Campo>
          <Campo rotulo="modalidade">
            <select className={entrada} value={filtroModalidade} onChange={(e) => setFiltroModalidade(e.target.value)}>
              <option value="">todas</option>
              <option value="debito">débito</option>
              <option value="credito_a_vista">crédito à vista</option>
              <option value="credito_parcelado">crédito parcelado</option>
              <option value="pix">pix</option>
            </select>
          </Campo>
          <Campo rotulo="estado">
            <select className={entrada} value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
              <option value="">todos</option>
              <option value="rascunho">rascunho</option>
              <option value="publicado">publicado</option>
              <option value="inativo">inativo</option>
            </select>
          </Campo>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">plano</th>
                <th className="px-4 py-2.5 font-medium">bandeira</th>
                <th className="px-4 py-2.5 font-medium">modalidade</th>
                <th className="px-4 py-2.5 font-medium">parcelas</th>
                <th className="max-2xl:hidden px-4 py-2.5 font-medium">prazo</th>
                <th className="max-2xl:hidden px-4 py-2.5 font-medium">período</th>
                <th className="px-4 py-2.5 font-medium">taxa</th>
                <th className="px-4 py-2.5 font-medium">vigência</th>
                <th className="px-4 py-2.5 font-medium">estado</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtradas.map((taxa) => (
                <tr key={taxa.id}>
                  <td className="px-4 py-3 font-medium text-slate-800">
                    {taxa.plano}
                    {taxa.faixaId && (
                      <span className="block text-[11px] font-normal text-slate-400">
                        {faixas.find((faixa) => faixa.id === taxa.faixaId)?.rotulo ?? 'faixa'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{ROTULOS[taxa.bandeira] ?? taxa.bandeira}</td>
                  <td className="px-4 py-3 text-slate-600">{ROTULOS[taxa.modalidade] ?? taxa.modalidade}</td>
                  <td className="px-4 py-3 text-slate-600">{taxa.parcelas}x</td>
                  <td className="max-2xl:hidden px-4 py-3 text-slate-600">{ROTULOS[taxa.prazo] ?? taxa.prazo}</td>
                  <td className="max-2xl:hidden px-4 py-3 text-slate-600">{ROTULOS[taxa.periodo] ?? taxa.periodo}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{Number(taxa.percentual).toFixed(2)}%</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatarData.format(new Date(`${taxa.vigenciaInicio.slice(0, 10)}T12:00:00`))}
                    {taxa.vigenciaFim ? ` até (exclusive) ${formatarData.format(new Date(`${taxa.vigenciaFim.slice(0, 10)}T12:00:00`))}` : ' em diante'}
                  </td>
                  <td className="px-4 py-3"><BadgeEstado estado={taxa.estado} /></td>
                  <td className="px-4 py-3 text-right">
                    {podeEditar && (
                      <div className="flex justify-end gap-1.5">
                        <Botao variante="texto" onClick={() => abrir(taxa)}><Pencil size={14} /> editar</Botao>
                        {taxa.estado !== 'publicado' ? (
                          <Botao variante="texto" onClick={() => void mudarEstado(taxa, 'publicado')}>publicar</Botao>
                        ) : (
                          <Botao variante="texto" onClick={() => void mudarEstado(taxa, 'inativo')}>inativar</Botao>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtradas.length === 0 && (
          <div className="p-5"><Vazio titulo="nenhuma taxa encontrada" descricao="ajuste os filtros ou cadastre uma nova faixa." /></div>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Calculator size={16} /> calculadora de taxa</h3>
          <p className="mt-1 text-sm text-slate-500">cálculo determinístico com precisão decimal e arredondamento comercial.</p>
          <form onSubmit={calcular} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Campo rotulo="valor da venda (R$)">
              <input type="number" step="0.01" min={0} className={entrada} value={calcValor} onChange={(e) => setCalcValor(Number(e.target.value))} />
            </Campo>
            <Campo rotulo="taxa (%)">
              <input type="number" step="0.01" min={0} max={99.99} className={entrada} value={calcPercentual} onChange={(e) => setCalcPercentual(Number(e.target.value))} />
            </Campo>
            <Botao tipo="submit">calcular</Botao>
          </form>
          {calcResultado && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-xs text-slate-500">taxa</p>
                <p className="text-lg font-semibold text-slate-900">R$ {calcResultado.valorTaxa}</p>
              </div>
              <div className="rounded-xl bg-brand-50 p-3">
                <p className="text-xs text-brand-700">valor líquido</p>
                <p className="text-lg font-semibold text-brand-800">R$ {calcResultado.valorLiquido}</p>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 text-sm text-amber-900">
          <p className="font-semibold">taxas pendentes de confirmação</p>
          <p className="mt-1">
            os percentuais da carga inicial vieram do PRD e permanecem como rascunho. publique apenas
            depois de conferir com o regulamento e a planilha da operação.
          </p>
        </div>
      </section>

      <Modal
        aberto={modal}
        titulo={editando ? 'editar taxa' : 'nova taxa'}
        descricao="combinação comercial com vigência única"
        onFechar={() => setModal(false)}
      >
        <form onSubmit={salvar} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="plano">
              <input className={entrada} value={form.plano} onChange={(e) => setForm({ ...form, plano: e.target.value })} required />
            </Campo>
            <Campo rotulo="faixa de faturamento" dica="opcional; vale para planos segmentados por volume">
              <select className={entrada} value={form.faixaId} onChange={(e) => setForm({ ...form, faixaId: e.target.value })}>
                <option value="">todas as faixas</option>
                {faixas.map((faixa) => <option key={faixa.id} value={faixa.id}>{faixa.rotulo}</option>)}
              </select>
            </Campo>
            <Campo rotulo="bandeira">
              <select className={entrada} value={form.bandeira} onChange={(e) => setForm({ ...form, bandeira: e.target.value })}>
                <option value="visa_mastercard">Visa/Master</option>
                <option value="elo_amex">Elo/Amex</option>
              </select>
            </Campo>
            <Campo rotulo="modalidade">
              <select className={entrada} value={form.modalidade} onChange={(e) => setForm({ ...form, modalidade: e.target.value, parcelas: e.target.value === 'credito_parcelado' ? Math.max(2, form.parcelas) : 1 })}>
                <option value="debito">débito</option>
                <option value="credito_a_vista">crédito à vista</option>
                <option value="credito_parcelado">crédito parcelado</option>
                <option value="pix">pix</option>
              </select>
            </Campo>
            <Campo rotulo="parcelas">
              <input type="number" min={1} max={24} className={entrada} value={form.parcelas} disabled={form.modalidade !== 'credito_parcelado'} onChange={(e) => setForm({ ...form, parcelas: Number(e.target.value) })} />
            </Campo>
            <Campo rotulo="prazo de recebimento">
              <select className={entrada} value={form.prazo} onChange={(e) => setForm({ ...form, prazo: e.target.value })}>
                <option value="na_hora">na hora</option>
                <option value="um_dia_util">1 dia útil</option>
              </select>
            </Campo>
            <Campo rotulo="período">
              <select className={entrada} value={form.periodo} onChange={(e) => setForm({ ...form, periodo: e.target.value })}>
                <option value="promocional">promocional</option>
                <option value="pos_promocional">pós-promocional</option>
              </select>
            </Campo>
            <Campo rotulo="taxa (%)">
              <input type="number" step="0.01" min={0} max={99.99} className={entrada} value={form.percentual} onChange={(e) => setForm({ ...form, percentual: Number(e.target.value) })} required />
            </Campo>
            <Campo rotulo="fonte">
              <input className={entrada} value={form.fonte} onChange={(e) => setForm({ ...form, fonte: e.target.value })} required />
            </Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="vigência inicial">
              <input type="date" className={entrada} value={form.vigenciaInicio} onChange={(e) => setForm({ ...form, vigenciaInicio: e.target.value })} required />
            </Campo>
            <Campo rotulo="vigência final" dica="primeiro dia sem vigência; vazio significa sem prazo">
              <input type="date" className={entrada} value={form.vigenciaFim} onChange={(e) => setForm({ ...form, vigenciaFim: e.target.value })} />
            </Campo>
            <Campo rotulo="promoção começa">
              <input type="date" className={entrada} value={form.promocaoInicio} onChange={(e) => setForm({ ...form, promocaoInicio: e.target.value })} />
            </Campo>
            <Campo rotulo="promoção termina">
              <input type="date" className={entrada} value={form.promocaoFim} onChange={(e) => setForm({ ...form, promocaoFim: e.target.value })} />
            </Campo>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Botao variante="secundario" onClick={() => setModal(false)}>cancelar</Botao>
            <Botao tipo="submit" disabled={salvando}>{salvando ? 'salvando...' : 'salvar taxa'}</Botao>
          </div>
        </form>
      </Modal>

      <Modal
        aberto={modalImportacao}
        titulo="importar taxas"
        descricao="CSV com separador ; e as mesmas colunas da exportação"
        onFechar={() => setModalImportacao(false)}
      >
        <form onSubmit={importar} className="space-y-4">
          <Campo rotulo="conteúdo CSV">
            <textarea className={`${entrada} font-mono text-xs`} rows={8} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder="plano;bandeira;prazo;modalidade;parcelas;periodo;percentual;vigencia_inicio;vigencia_fim;promocao_inicio;promocao_fim;fonte;estado" required />
          </Campo>
          {resultadoImportacao && (
            <div className="space-y-2 text-sm">
              <Alerta tipo="sucesso">{resultadoImportacao.importadas} linha(s) importada(s)</Alerta>
              {resultadoImportacao.rejeitadas.map((item) => (
                <Alerta key={item.linha} tipo="aviso">linha {item.linha}: {item.motivo}</Alerta>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Botao variante="secundario" onClick={() => setModalImportacao(false)}>fechar</Botao>
            <Botao tipo="submit" disabled={salvando}>{salvando ? 'importando...' : 'importar'}</Botao>
          </div>
        </form>
      </Modal>
    </div>
  );
}
