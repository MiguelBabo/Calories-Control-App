import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { Layout } from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import { Login } from './pages/Login.jsx';
import { Day } from './pages/Day.jsx';
import { Register } from './pages/Register.jsx';
import { Profile } from './pages/Profile.jsx';
import { AdminList } from './pages/AdminList.jsx';
import { AdminEdit } from './pages/AdminEdit.jsx';
import { AdminUsers } from './pages/AdminUsers.jsx';

function RequireAuth({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return children;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Day />} />
        <Route path="registrar" element={<Register />} />
        <Route path="perfil" element={<Profile />} />
        <Route
          path="admin"
          element={
            <RequireAuth role="admin">
              <AdminList />
            </RequireAuth>
          }
        />
        <Route
          path="admin/usuarios"
          element={
            <RequireAuth role="admin">
              <AdminUsers />
            </RequireAuth>
          }
        />
        <Route
          path="admin/:id"
          element={
            <RequireAuth role="admin">
              <AdminEdit />
            </RequireAuth>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
