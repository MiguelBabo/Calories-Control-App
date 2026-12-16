import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { Button, ErrorBox, Field, inputClass } from '../components/ui.jsx';

export function Login() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(
        err.code === 'INVALID_CREDENTIALS' || err.status === 401
          ? { message: 'E-mail ou senha incorretos' }
          : err.code === 'TOO_MANY_ATTEMPTS'
            ? { message: 'Muitas tentativas. Tente de novo em alguns minutos.' }
            : err,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6">
      <div className="flex h-[72px] w-[72px] items-center justify-center rounded-[20px] bg-brand text-4xl">
        🥗
      </div>
      <h1 className="text-2xl font-bold">Calorias da Família</h1>
      <p className="text-center text-sm text-muted">Entre para registrar o que você comeu hoje</p>
      <form
        onSubmit={submit}
        className="w-full space-y-3.5 rounded-2xl border border-line bg-card p-5"
      >
        <Field label="E-mail">
          <input
            className={inputClass}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>
        <Field label="Senha">
          <input
            className={inputClass}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>
      <p className="text-center text-xs text-muted">
        Não há cadastro: as contas são criadas pelo administrador.
      </p>
    </div>
  );
}
