import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function ProtectedRoute() {
  const { perfil, carregando } = useAuth();
  const localizacao = useLocation();

  if (carregando) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f7f5]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      </div>
    );
  }

  if (!perfil) {
    return <Navigate to="/login" replace state={{ origem: localizacao.pathname }} />;
  }

  return <Outlet />;
}
