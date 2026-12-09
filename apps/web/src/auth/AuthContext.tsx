import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { api, ApiError } from '../lib/api';

export type Papel = 'admin' | 'gestor' | 'atendente';

export interface Perfil {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
}

interface RespostaLogin {
  token: string;
  expiraEm: string;
  perfil: Perfil;
}

interface ConfigAuth {
  provedor: 'local' | 'supabase';
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
}

interface AuthContextValue {
  perfil: Perfil | null;
  token: string | null;
  carregando: boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: () => void;
}

const CHAVE_TOKEN = 'maria-clara.token';
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(CHAVE_TOKEN));
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [configAuth, setConfigAuth] = useState<ConfigAuth | null>(null);
  const clienteSupabase = useRef<SupabaseClient | null>(null);

  useEffect(() => {
    let ativo = true;

    async function carregarSessao() {
      let configuracao: ConfigAuth = { provedor: 'local', supabaseUrl: null, supabaseAnonKey: null };
      try {
        configuracao = await api<ConfigAuth>('/api/v1/auth/config');
      } catch {
        // Em indisponibilidade da API, o modo local continua sendo o padrão seguro.
      }
      if (!ativo) return;
      setConfigAuth(configuracao);

      let tokenAtual = localStorage.getItem(CHAVE_TOKEN);

      if (configuracao.provedor === 'supabase') {
        localStorage.removeItem(CHAVE_TOKEN);
        if (!configuracao.supabaseUrl || !configuracao.supabaseAnonKey) {
          setToken(null);
          setCarregando(false);
          return;
        }

        clienteSupabase.current = createClient(configuracao.supabaseUrl, configuracao.supabaseAnonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
        });
        const { data } = await clienteSupabase.current.auth.getSession();
        tokenAtual = data.session?.access_token ?? null;
        if (!ativo) return;
        setToken(tokenAtual);
      }

      if (!tokenAtual) {
        setCarregando(false);
        return;
      }

      try {
        const resposta = await api<{ perfil: Perfil }>('/api/v1/auth/me', { token: tokenAtual });
        if (ativo) setPerfil(resposta.perfil);
      } catch (erro) {
        if (erro instanceof ApiError && (erro.status === 401 || erro.status === 403)) {
          localStorage.removeItem(CHAVE_TOKEN);
          if (ativo) {
            setToken(null);
            setPerfil(null);
          }
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    void carregarSessao();
    return () => {
      ativo = false;
    };
  }, []);

  useEffect(() => {
    const cliente = clienteSupabase.current;
    if (!cliente) return;

    const { data } = cliente.auth.onAuthStateChange((_evento, sessao) => {
      if (sessao?.access_token) {
        setToken(sessao.access_token);
      } else {
        setToken(null);
        setPerfil(null);
      }
    });

    return () => data.subscription.unsubscribe();
  }, [configAuth]);

  const entrar = useCallback(async (email: string, senha: string) => {
    if (configAuth?.provedor === 'supabase') {
      const cliente = clienteSupabase.current;
      if (!cliente) throw new ApiError(503, 'Supabase Auth não configurado no servidor');

      const { data, error } = await cliente.auth.signInWithPassword({ email, password: senha });
      if (error || !data.session) {
        throw new ApiError(401, error?.message ?? 'E-mail ou senha incorretos');
      }

      const resposta = await api<{ perfil: Perfil }>('/api/v1/auth/me', {
        token: data.session.access_token,
      });
      setToken(data.session.access_token);
      setPerfil(resposta.perfil);
      return;
    }

    const resposta = await api<RespostaLogin>('/api/v1/auth/login', {
      metodo: 'POST',
      corpo: { email, senha },
    });

    localStorage.setItem(CHAVE_TOKEN, resposta.token);
    setToken(resposta.token);
    setPerfil(resposta.perfil);
  }, [configAuth]);

  const sair = useCallback(() => {
    if (configAuth?.provedor === 'supabase') {
      void clienteSupabase.current?.auth.signOut();
    } else if (token) {
      void api('/api/v1/auth/logout', { metodo: 'POST', token }).catch(() => undefined);
    }
    localStorage.removeItem(CHAVE_TOKEN);
    setToken(null);
    setPerfil(null);
  }, [configAuth, token]);

  const valor = useMemo(
    () => ({ perfil, token, carregando, entrar, sair }),
    [perfil, token, carregando, entrar, sair],
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const contexto = useContext(AuthContext);
  if (!contexto) throw new Error('useAuth precisa estar dentro de AuthProvider');
  return contexto;
}
