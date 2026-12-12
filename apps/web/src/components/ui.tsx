import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export function Modal({
  aberto,
  titulo,
  descricao,
  onFechar,
  children,
  largura = 'max-w-2xl',
}: {
  aberto: boolean;
  titulo: string;
  descricao?: string;
  onFechar: () => void;
  children: ReactNode;
  largura?: string;
}) {
  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-sm sm:items-center sm:p-6">
      <div className={`max-h-[92vh] w-full ${largura} overflow-y-auto rounded-t-3xl bg-white shadow-xl sm:rounded-3xl`}>
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
            {descricao && <p className="mt-0.5 text-sm text-slate-500">{descricao}</p>}
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </header>
        <div className="px-5 py-5">{children}</div>
      </div>
    </div>
  );
}

export function Campo({
  rotulo,
  dica,
  children,
  className = '',
}: {
  rotulo: string;
  dica?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="mb-1 block font-medium text-slate-700">{rotulo}</span>
      {children}
      {dica && <span className="mt-1 block text-xs text-slate-500">{dica}</span>}
    </label>
  );
}

export const entrada =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100';

export function BadgeEstado({ estado }: { estado: string }) {
  const estilos: Record<string, string> = {
    publicado: 'bg-brand-50 text-brand-700 ring-brand-200',
    aprovado: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    resolvido: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    pendente: 'bg-amber-50 text-amber-800 ring-amber-200',
    rascunho: 'bg-amber-50 text-amber-700 ring-amber-200',
    inativo: 'bg-slate-100 text-slate-500 ring-slate-200',
    ativo: 'bg-brand-50 text-brand-700 ring-brand-200',
  };

  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${estilos[estado] ?? estilos.inativo}`}>
      {estado}
    </span>
  );
}

export function Botao({
  children,
  variante = 'primario',
  tipo = 'button',
  onClick,
  disabled,
  className = '',
}: {
  children: ReactNode;
  variante?: 'primario' | 'secundario' | 'perigo' | 'texto';
  tipo?: 'button' | 'submit';
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const estilos = {
    primario: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-300',
    secundario: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
    perigo: 'border border-red-200 bg-white text-red-600 hover:bg-red-50',
    texto: 'text-slate-500 hover:text-slate-800',
  };

  return (
    <button
      type={tipo}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed ${estilos[variante]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Vazio({ titulo, descricao }: { titulo: string; descricao: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center">
      <p className="text-sm font-medium text-slate-700">{titulo}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{descricao}</p>
    </div>
  );
}

export function Alerta({ tipo = 'erro', children }: { tipo?: 'erro' | 'sucesso' | 'aviso'; children: ReactNode }) {
  const estilos = {
    erro: 'bg-red-50 text-red-700',
    sucesso: 'bg-brand-50 text-brand-800',
    aviso: 'bg-amber-50 text-amber-800',
  };
  return <p className={`rounded-xl px-3 py-2 text-sm ${estilos[tipo]}`}>{children}</p>;
}
