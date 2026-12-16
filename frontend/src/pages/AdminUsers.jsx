import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import {
  Button,
  Card,
  Chip,
  ErrorBox,
  Field,
  Icon,
  Spinner,
  TopBar,
  inputClass,
} from '../components/ui.jsx';

// No look-alike characters (0/O, 1/l/I) so the password can be read out loud or typed from a message.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function generatePassword(length = 12) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

function friendly(err) {
  if (err.code === 'EMAIL_TAKEN') return { message: 'Já existe um usuário com esse e-mail.' };
  if (err.code === 'VALIDATION_ERROR')
    return { message: 'Confira os dados: e-mail válido e senha com pelo menos 8 caracteres.' };
  return err;
}

const EMPTY = { name: '', email: '', password: '', role: 'user' };

export function AdminUsers() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [created, setCreated] = useState(null); // credentials to hand over, shown once
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const users = useQuery({ queryKey: ['users'], queryFn: () => api('/users') });

  const create = useMutation({
    mutationFn: (body) => api('/users', { method: 'POST', body }),
    onSuccess: (_res, body) => {
      setCreated({ name: body.name, email: body.email, password: body.password });
      setForm(EMPTY);
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  function submit(e) {
    e.preventDefault();
    setCreated(null);
    create.mutate({
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
      role: form.role,
    });
  }

  return (
    <>
      <TopBar
        title="Usuários"
        subtitle="Criar contas da família"
        back={
          <Link to="/perfil" aria-label="Voltar" className="p-1 text-muted">
            <Icon name="left" />
          </Link>
        }
      />
      <div className="space-y-4 p-4">
        <form onSubmit={submit} className="space-y-3.5 rounded-2xl border border-line bg-card p-4">
          <Field label="Nome">
            <input
              className={inputClass}
              value={form.name}
              onChange={set('name')}
              maxLength={100}
              required
            />
          </Field>
          <Field label="E-mail">
            <input
              className={inputClass}
              type="email"
              value={form.email}
              onChange={set('email')}
              required
            />
          </Field>
          <Field
            label="Senha"
            hint="Mínimo de 8 caracteres. Passe para a pessoa; ela não é mostrada depois."
          >
            <div className="flex gap-2">
              <input
                className={inputClass}
                value={form.password}
                onChange={set('password')}
                minLength={8}
                autoComplete="off"
                required
              />
              <Button
                variant="outline"
                className="shrink-0 !px-3"
                onClick={() => setForm((f) => ({ ...f, password: generatePassword() }))}
              >
                Gerar
              </Button>
            </div>
          </Field>
          <Field label="Papel">
            <select className={inputClass} value={form.role} onChange={set('role')}>
              <option value="user">Usuário</option>
              <option value="admin">Administrador</option>
            </select>
          </Field>
          <ErrorBox error={create.error && friendly(create.error)} />
          <Button type="submit" className="w-full" disabled={create.isPending}>
            {create.isPending ? 'Criando…' : 'Criar usuário'}
          </Button>
        </form>

        {created && (
          <Card tone="amber" className="space-y-1 text-sm" role="status">
            <p className="font-semibold">Usuário criado. Passe estes dados para {created.name}:</p>
            <p>E-mail: {created.email}</p>
            <p>Senha: {created.password}</p>
          </Card>
        )}

        <h2 className="pt-2 text-sm font-semibold text-muted">Usuários cadastrados</h2>
        {users.isPending && <Spinner />}
        <ErrorBox error={users.error} />
        {users.data?.users.map((u) => (
          <Card key={u.id} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{u.name}</p>
              <p className="truncate text-xs text-muted">{u.email}</p>
            </div>
            {u.role === 'admin' && <Chip>admin</Chip>}
          </Card>
        ))}
      </div>
    </>
  );
}
