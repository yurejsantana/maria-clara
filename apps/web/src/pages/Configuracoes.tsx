import { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';

interface Definicao {
  tipo: 'numero' | 'inteiro' | 'booleano' | 'texto' | 'json' | 'horario' | 'url';
  minimo?: number;
  maximo?: number;
  opcoes?: string[];
  unidade?: string;
}

interface Configuracao {
  chave: string;
  valor: unknown;
  categoria: string;
  descricao: string | null;
  atualizadoEm: string;
  definicao: Definicao | null;
}

function formatarValor(valor: unknown): string {
  if (typeof valor === 'string') return valor;
  return JSON.stringify(valor);
}

export function Configuracoes() {
  const { perfil, token } = useAuth();
  const [configuracoes, setConfiguracoes] = useState<Configuracao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState<string | null>(null);

  const podeEditar = perfil?.papel === 'admin';

  useEffect(() => {
    api<{ configuracoes: Configuracao[] }>('/api/v1/configuracoes', { token })
      .then((resposta) => setConfiguracoes(resposta.configuracoes))
      .catch((falha) => setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar'))
      .finally(() => setCarregando(false));
  }, [token]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, Configuracao[]>();
    for (const item of configuracoes) {
      const lista = mapa.get(item.categoria) ?? [];
      lista.push(item);
      mapa.set(item.categoria, lista);
    }
    return [...mapa.entries()];
  }, [configuracoes]);

  function iniciarEdicao(item: Configuracao) {
    setErro(null);
    setEditando(item.chave);
    setRascunho(
      typeof item.valor === 'string'
        ? item.valor
        : item.valor === null || item.valor === undefined
          ? ''
          : JSON.stringify(item.valor, null, 2),
    );
    setErro(null);
    setSalvo(null);
  }

  async function salvar(item: Configuracao) {
    const tipo = item.definicao?.tipo ?? 'json';
    let valor: unknown;

    try {
      if (tipo === 'numero' || tipo === 'inteiro') {
        valor = rascunho === '' ? null : Number(rascunho);
      } else if (tipo === 'booleano') {
        valor = rascunho === 'true';
      } else if (tipo === 'texto' || tipo === 'url') {
        valor = rascunho === '' ? null : rascunho;
      } else {
        valor = JSON.parse(rascunho);
      }
    } catch {
      setErro('O valor precisa estar no formato esperado');
      return;
    }

    try {
      const resposta = await api<{ configuracao: Configuracao }>(
        `/api/v1/configuracoes/${encodeURIComponent(item.chave)}`,
        { metodo: 'PUT', corpo: { valor }, token },
      );

      setConfiguracoes((atual) =>
        atual.map((config) => (config.chave === item.chave ? resposta.configuracao : config)),
      );
      setEditando(null);
      setSalvo(item.chave);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao salvar');
    }
  }

  if (carregando) {
    return <p className="text-sm text-slate-500">carregando parâmetros...</p>;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">parâmetros da operação</h2>
        <p className="mt-1 text-sm text-slate-600">
          preço, taxa, cadência e comportamento da agente são editados aqui, sem alterar código.
          cada mudança fica registrada em auditoria.
        </p>
        {!podeEditar && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            seu perfil pode consultar, mas não alterar. alterações são exclusivas do administrador.
          </p>
        )}
        {erro && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        {salvo && (
          <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
            <Check size={15} /> {salvo} atualizado
          </p>
        )}
      </section>

      {grupos.map(([categoria, itens]) => (
        <section key={categoria} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <header className="border-b border-slate-100 px-5 py-3">
            <h3 className="text-sm font-semibold capitalize text-slate-800">{categoria}</h3>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 font-medium">chave</th>
                  <th className="px-5 py-2.5 font-medium">valor</th>
                  <th className="px-5 py-2.5 font-medium">descrição</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itens.map((item) => (
                  <tr key={item.chave} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-slate-700">
                      {item.chave}
                    </td>
                    <td className="px-5 py-3">
                      {editando === item.chave ? (
                        <div className="w-64">
                          {item.definicao?.tipo === 'booleano' ? (
                            <select
                              value={rascunho}
                              onChange={(evento) => setRascunho(evento.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                            >
                              <option value="true">ativado</option>
                              <option value="false">desativado</option>
                            </select>
                          ) : item.definicao?.opcoes ? (
                            <select
                              value={rascunho}
                              onChange={(evento) => setRascunho(evento.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                            >
                              <option value="">—</option>
                              {item.definicao.opcoes.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
                            </select>
                          ) : item.definicao?.tipo === 'numero' || item.definicao?.tipo === 'inteiro' ? (
                            <input
                              type="number"
                              value={rascunho}
                              min={item.definicao.minimo}
                              max={item.definicao.maximo}
                              step={item.definicao.tipo === 'inteiro' ? 1 : 'any'}
                              onChange={(evento) => setRascunho(evento.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                            />
                          ) : (
                            <textarea
                              value={rascunho}
                              onChange={(evento) => setRascunho(evento.target.value)}
                              rows={item.definicao?.tipo === 'json' || item.definicao?.tipo === 'horario' ? 4 : 2}
                              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                            />
                          )}
                          {item.definicao && (item.definicao.minimo !== undefined || item.definicao.unidade) && (
                            <p className="mt-1 text-[11px] text-slate-400">
                              {item.definicao.minimo !== undefined && `de ${item.definicao.minimo} a ${item.definicao.maximo}`}
                              {item.definicao.unidade ? ` · ${item.definicao.unidade}` : ''}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="break-all font-mono text-xs text-slate-800">
                          {formatarValor(item.valor)}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{item.descricao}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {podeEditar && editando === item.chave ? (
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void salvar(item)}
                            className="rounded-md bg-brand-600 p-1.5 text-white hover:bg-brand-700"
                            aria-label="Salvar"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditando(null)}
                            className="rounded-md bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
                            aria-label="Cancelar"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : podeEditar ? (
                        <button
                          type="button"
                          onClick={() => iniciarEdicao(item)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          aria-label={`Editar ${item.chave}`}
                        >
                          <Pencil size={14} />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
