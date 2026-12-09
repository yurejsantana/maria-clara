import { useEffect, useState, type FormEvent } from 'react';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';

interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: 'admin' | 'gestor' | 'atendente';
  ativo: boolean;
  criadoEm: string;
}

export function Usuarios() {
  const { token } = useAuth();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [papel, setPapel] = useState<Usuario['papel']>('atendente');
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function carregar() {
    try {
      const resposta = await api<{ usuarios: Usuario[] }>('/api/v1/usuarios', { token });
      setUsuarios(resposta.usuarios);
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao carregar usuários');
    }
  }

  useEffect(() => {
    void carregar();
  }, [token]);

  async function criar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);
    setSucesso(null);
    setEnviando(true);

    try {
      await api('/api/v1/usuarios', {
        metodo: 'POST',
        token,
        corpo: { nome, email, senha, papel },
      });
      setSucesso(`usuário ${email} criado`);
      setNome('');
      setEmail('');
      setSenha('');
      setPapel('atendente');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof ApiError ? falha.message : 'Falha ao criar usuário');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <header className="border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-800">equipe com acesso</h2>
        </header>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-2.5 font-medium">nome</th>
              <th className="px-5 py-2.5 font-medium">e-mail</th>
              <th className="px-5 py-2.5 font-medium">papel</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {usuarios.map((usuario) => (
              <tr key={usuario.id}>
                <td className="px-5 py-3 text-slate-800">{usuario.nome}</td>
                <td className="px-5 py-3 text-xs text-slate-600">{usuario.email}</td>
                <td className="px-5 py-3">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-700">
                    {usuario.papel}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <UserPlus size={16} /> novo acesso
        </h2>

        <form onSubmit={criar} className="mt-4 space-y-3">
          <input
            required
            value={nome}
            onChange={(evento) => setNome(evento.target.value)}
            placeholder="nome completo"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
          <input
            required
            type="email"
            value={email}
            onChange={(evento) => setEmail(evento.target.value)}
            placeholder="e-mail"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
          <input
            required
            type="password"
            minLength={8}
            value={senha}
            onChange={(evento) => setSenha(evento.target.value)}
            placeholder="senha com pelo menos 8 caracteres"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
          <select
            value={papel}
            onChange={(evento) => setPapel(evento.target.value as Usuario['papel'])}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500"
          >
            <option value="atendente">atendente</option>
            <option value="gestor">gestor</option>
            <option value="admin">administrador</option>
          </select>

          {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
          {sucesso && <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">{sucesso}</p>}

          <button
            type="submit"
            disabled={enviando}
            className="w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {enviando ? 'criando...' : 'criar acesso'}
          </button>
        </form>
      </section>
    </div>
  );
}
