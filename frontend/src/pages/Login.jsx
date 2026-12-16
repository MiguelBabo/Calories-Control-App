import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { Button, ErrorBox, Field, inputClass } from '../components/ui.jsx';

function friendlyError(err) {
  if (err.code === 'INVALID_CREDENTIALS' || err.status === 401)
    return { message: 'E-mail ou senha incorretos' };
  if (err.code === 'TOO_MANY_ATTEMPTS')
    return { message: 'Muitas tentativas. Tente de novo em alguns minutos.' };
  if (err.code === 'EMAIL_TAKEN')
    return { message: 'Este e-mail já tem cadastro. Toque em "Já tenho conta".' };
  if (err.code === 'VALIDATION_ERROR')
    return { message: 'Confira os dados: e-mail válido e senha com pelo menos 8 caracteres.' };
  return err;
}

export function Login() {
  const { user, login, register } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const isRegister = mode === 'register';

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (isRegister) await register(name.trim(), email.trim(), password);
      else await login(email.trim(), password);
    } catch (err) {
      setError(friendlyError(err));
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
      <p className="text-center text-sm text-muted">
        {isRegister ? 'Crie sua conta para começar' : 'Entre para registrar o que você comeu hoje'}
      </p>
      <form
        onSubmit={submit}
        className="w-full space-y-3.5 rounded-2xl border border-line bg-card p-5"
      >
        {isRegister && (
          <Field label="Nome">
            <input
              className={inputClass}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
            />
          </Field>
        )}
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
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            minLength={isRegister ? 8 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          {isRegister ? (busy ? 'Criando…' : 'Criar conta') : busy ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>
      <button
        type="button"
        className="text-sm font-semibold text-brand-dark"
        onClick={() => {
          setMode(isRegister ? 'login' : 'register');
          setError(null);
        }}
      >
        {isRegister ? 'Já tenho conta' : 'Criar conta'}
      </button>
    </div>
  );
}
