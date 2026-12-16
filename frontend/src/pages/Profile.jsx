import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { Button, Card, Chip, TopBar } from '../components/ui.jsx';

export function Profile() {
  const { user, logout } = useAuth();
  return (
    <>
      <TopBar title="Perfil" />
      <div className="space-y-4 p-4">
        <Card className="space-y-1">
          <p className="text-lg font-bold">{user.name}</p>
          <p className="text-sm text-muted">{user.email}</p>
          {user.role === 'admin' && <Chip className="mt-2">administrador</Chip>}
        </Card>
        {user.role === 'admin' && (
          <>
            <Link
              to="/admin"
              className="block rounded-xl border border-line bg-white px-5 py-3.5 text-center text-[15px] font-semibold"
            >
              Curadoria de alimentos
            </Link>
            <Link
              to="/admin/usuarios"
              className="block rounded-xl border border-line bg-white px-5 py-3.5 text-center text-[15px] font-semibold"
            >
              Usuários
            </Link>
          </>
        )}
        <Button variant="outline" className="w-full" onClick={logout}>
          Sair
        </Button>
      </div>
    </>
  );
}
