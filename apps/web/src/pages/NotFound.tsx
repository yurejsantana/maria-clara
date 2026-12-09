import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f7f5] px-6 text-center">
      <p className="text-5xl font-semibold text-brand-600">404</p>
      <p className="text-sm text-slate-600">esta página não existe.</p>
      <Link to="/" className="text-sm font-medium text-brand-700 hover:text-brand-800">
        voltar ao painel
      </Link>
    </div>
  );
}
