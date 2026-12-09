import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../lib/api';

export function Login() {
  const { perfil, entrar } = useAuth();
  const navigate = useNavigate();
  const localizacao = useLocation();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (perfil) return <Navigate to="/" replace />;

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);
    setEnviando(true);

    try {
      await entrar(email, senha);
      const origem = (localizacao.state as { origem?: string } | null)?.origem;
      navigate(origem ?? '/', { replace: true });
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Não foi possível entrar agora');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden flex-col justify-between bg-brand-700 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-sm font-semibold">
            MC
          </div>
          <div>
            <p className="text-sm font-semibold">maria clara</p>
            <p className="text-xs text-brand-100">inteligência comercial</p>
          </div>
        </div>

        <div className="max-w-md">
          <p className="text-3xl font-medium leading-snug">
            atendimento comercial para stone e ton, do primeiro contato ao fechamento.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-brand-100">
            a agente qualifica, apresenta a oferta adequada e encaminha cada oportunidade
            para o time certo. você acompanha tudo em um painel único.
          </p>
        </div>

        <p className="text-xs text-brand-200">operação local · america/fortaleza</p>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <form onSubmit={aoEnviar} className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white">
              MC
            </div>
            <p className="text-sm font-semibold text-slate-900">maria clara</p>
          </div>

          <h1 className="text-2xl font-semibold text-slate-900">entrar no painel</h1>
          <p className="mt-1 text-sm text-slate-500">use o acesso criado para a sua equipe.</p>

          <label className="mt-8 block text-sm font-medium text-slate-700" htmlFor="email">
            e-mail
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(evento) => setEmail(evento.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            placeholder="voce@operacao.com.br"
          />

          <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="senha">
            senha
          </label>
          <input
            id="senha"
            type="password"
            required
            autoComplete="current-password"
            value={senha}
            onChange={(evento) => setSenha(evento.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            placeholder="••••••••"
          />

          {erro && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {erro}
            </p>
          )}

          <button
            type="submit"
            disabled={enviando}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {enviando ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowRight size={16} />}
            {enviando ? 'entrando...' : 'entrar'}
          </button>

          <p className="mt-6 text-center text-xs text-slate-400">
            acesso restrito à equipe da operação
          </p>
        </form>
      </section>
    </div>
  );
}
