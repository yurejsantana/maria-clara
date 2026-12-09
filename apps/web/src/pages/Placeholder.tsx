import type { ComponentType } from 'react';
import { Clock3 } from 'lucide-react';

interface Props {
  titulo: string;
  descricao: string;
  etapa: string;
  itens: string[];
  icone: ComponentType<{ size?: number; className?: string }>;
}

export function Placeholder({ titulo, descricao, etapa, itens, icone: Icone }: Props) {
  return (
    <div className="mx-auto max-w-3xl">
      <section className="rounded-2xl border border-slate-200 bg-white p-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Icone size={24} />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold text-slate-900">{titulo}</h2>
          <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
            <Clock3 size={12} /> {etapa}
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{descricao}</p>

        <ul className="mt-6 space-y-2 border-t border-slate-100 pt-5 text-sm text-slate-600">
          {itens.map((item) => (
            <li key={item} className="flex gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-300" />
              {item}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
