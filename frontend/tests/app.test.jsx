import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, USER, emptyDay, fail, mockApi, renderApp } from './helpers.jsx';

describe('login and routes', () => {
  it('sends anonymous visitors to the login screen', async () => {
    mockApi({});
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('logs in, keeps the token and lands on the day', async () => {
    const calls = mockApi({
      'POST /auth/login': { token: 'tok-123', user: USER },
      'GET /entries': emptyDay,
      'GET /ai/status': { configured: true, available: true },
    });
    renderApp('/login');
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-secreta');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Nada registrado neste dia.')).toBeInTheDocument();
    expect(localStorage.getItem('calories.token')).toBe('tok-123');
    expect(calls.find((c) => c.key === 'GET /entries').headers.Authorization).toBe(
      'Bearer tok-123',
    );
  });

  it('shows a friendly message for a wrong password', async () => {
    mockApi({ 'POST /auth/login': fail(401, 'INVALID_CREDENTIALS', 'Invalid email or password') });
    renderApp('/login');
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'errada');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos');
    expect(localStorage.getItem('calories.token')).toBeNull();
  });

  it('hides the admin area from regular users and shows it to admins', async () => {
    localStorage.setItem('calories.token', 't');
    mockApi({
      'GET /auth/me': { user: USER },
      'GET /entries': emptyDay,
      'GET /ai/status': { configured: true, available: true },
    });
    const { unmount } = renderApp('/admin');
    expect(await screen.findByText('Nada registrado neste dia.')).toBeInTheDocument(); // bounced to "/"
    expect(screen.queryByText('Curadoria')).not.toBeInTheDocument();
    unmount();

    mockApi({
      'GET /auth/me': { user: ADMIN },
      'GET /admin/foods': { total: 0, pending_total: 0, foods: [] },
    });
    renderApp('/admin');
    expect(await screen.findByText('Nada para revisar. 🎉')).toBeInTheDocument();
  });

  it('an expired session sends the person back to the login', async () => {
    localStorage.setItem('calories.token', 'old');
    mockApi({
      'GET /auth/me': { user: USER },
      'GET /entries': fail(401, 'UNAUTHENTICATED', 'expired'),
      'GET /ai/status': { configured: false },
    });
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(localStorage.getItem('calories.token')).toBeNull();
  });
});

describe('day', () => {
  const day = {
    date: '2026-12-15',
    total_kcal: 420,
    entries_count: 2,
    pending_count: 1,
    complete: false,
    meals: [
      {
        meal_type: 'almoco',
        kcal: 420,
        entries: [
          {
            id: 'e1',
            status: 'ready',
            food_name: 'Arroz, cozido',
            base_unit: 'g',
            quantity: 200,
            kcal_total: 420,
            meal_type: 'almoco',
          },
          {
            id: 'e2',
            status: 'pending',
            pending_text: 'Quinoa',
            food_name: null,
            kcal_total: null,
            meal_type: 'almoco',
            wait: { state: 'waiting', retry_after_seconds: 80, estimated: true },
          },
        ],
      },
    ],
  };
  const setup = (extra = {}) => {
    localStorage.setItem('calories.token', 't');
    return mockApi({
      'GET /auth/me': { user: USER },
      'GET /entries': day,
      'GET /ai/status': { configured: true, available: true },
      ...extra,
    });
  };

  it('shows the total, the meals and the waiting item with its estimate', async () => {
    setup();
    renderApp('/');
    expect(await screen.findByText('Arroz, cozido')).toBeInTheDocument();
    expect(screen.getByText('TOTAL DO DIA')).toBeInTheDocument();
    expect(screen.getByText('+ 1 aguardando')).toBeInTheDocument();
    expect(
      screen.getByText(/Aguardando a IA · volta em ~1 min 20 s \(estimativa\)/),
    ).toBeInTheDocument();
  });

  it('"Tentar agora" calls the retry endpoint', async () => {
    const calls = setup({ 'POST /entries/e2/retry': { entry: {}, day } });
    renderApp('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Tentar agora' }));
    await waitFor(() => expect(calls.some((c) => c.key === 'POST /entries/e2/retry')).toBe(true));
  });

  it('warns when the AI is down', async () => {
    setup({ 'GET /ai/status': { configured: true, available: false, retry_after_seconds: 90 } });
    renderApp('/');
    expect(await screen.findByText(/A IA está indisponível agora/)).toBeInTheDocument();
  });

  it('editing a quantity sends only the new quantity', async () => {
    const calls = setup({ 'PATCH /entries/e1': { entry: {}, day } });
    renderApp('/');
    await userEvent.click(await screen.findByText('Arroz, cozido'));
    const input = screen.getByLabelText('Quantidade (g)');
    await userEvent.clear(input);
    await userEvent.type(input, '250,5');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar quantidade' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'PATCH /entries/e1')?.body).toEqual({ quantity: 250.5 }),
    );
  });
});

describe('register a meal', () => {
  const parsed = {
    text: '2 ovos e quinoa',
    items: [
      {
        text: '2 ovos',
        status: 'matched',
        food: { id: 'f1', name: 'Ovo, cozido', kcal_per_100: 146, base_unit: 'g' },
        alternatives: [],
        needs_confirmation: false,
        warnings: ['quantity_approximate'],
        quantity: { value: 100, unit: 'g' },
        preparations: [],
      },
      {
        text: 'quinoa',
        status: 'ai_unavailable',
        food: null,
        alternatives: [],
        needs_confirmation: false,
        warnings: [],
        quantity: null,
        preparations: [],
      },
    ],
    totals: { kcal: 146 },
  };

  it('parse -> confirm -> save sends ids and quantities only, then goes back to the day', async () => {
    localStorage.setItem('calories.token', 't');
    const calls = mockApi({
      'GET /auth/me': { user: USER },
      'POST /meals/parse': parsed,
      'POST /entries': { entries: [], day: emptyDay },
      'GET /entries': emptyDay,
      'GET /ai/status': { configured: true, available: false, retry_after_seconds: 60 },
    });
    renderApp('/registrar');
    await userEvent.type(await screen.findByLabelText('O que você comeu?'), '2 ovos e quinoa');
    await userEvent.click(screen.getByRole('radio', { name: 'Almoço' }));
    await userEvent.click(screen.getByRole('button', { name: 'Interpretar refeição' }));

    expect(await screen.findByText('Ovo, cozido')).toBeInTheDocument();
    expect(screen.getByText('quantidade aproximada')).toBeInTheDocument();
    expect(screen.getByText(/A IA está indisponível/)).toBeInTheDocument();
    expect(screen.getByText('146 kcal', { selector: 'span.text-lg' })).toBeInTheDocument();

    const qty = screen.getByLabelText('Quantidade');
    await userEvent.clear(qty);
    await userEvent.type(qty, '120');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar refeição' }));

    await waitFor(() => expect(calls.find((c) => c.key === 'POST /entries')).toBeTruthy());
    expect(calls.find((c) => c.key === 'POST /entries').body).toEqual({
      meal_type: 'almoco',
      raw_text: '2 ovos e quinoa',
      items: [{ food_id: 'f1', quantity: 120 }, { pending_text: 'quinoa' }],
    });
    expect(await screen.findByText('Nada registrado neste dia.')).toBeInTheDocument();
  });

  it('the save button stays disabled while an item needs confirmation', async () => {
    localStorage.setItem('calories.token', 't');
    const typo = {
      text: '1 fejao',
      items: [
        {
          text: 'fejao',
          status: 'typo',
          needs_confirmation: true,
          food: { id: 'f9', name: 'Feijão, cozido', kcal_per_100: 76, base_unit: 'g' },
          alternatives: [],
          warnings: [],
          quantity: { value: 100 },
          preparations: [],
        },
      ],
      totals: {},
    };
    mockApi({ 'GET /auth/me': { user: USER }, 'POST /meals/parse': typo });
    renderApp('/registrar');
    await userEvent.type(await screen.findByLabelText('O que você comeu?'), '1 fejao');
    await userEvent.click(screen.getByRole('button', { name: 'Interpretar refeição' }));
    expect(await screen.findByText('Você quis dizer:')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar refeição' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /Feijão, cozido/ }));
    expect(screen.getByRole('button', { name: 'Salvar refeição' })).toBeEnabled();
  });
});

describe('admin curation', () => {
  const food = {
    id: 'a1',
    name: 'Quinoa cozida',
    kcal_per_100: 120,
    base_unit: 'g',
    source: 'ai',
    confidence: 'medium',
    needs_review: true,
    serving_label: null,
    serving_size: null,
    food_group: null,
    preparation: null,
    is_default: true,
    base_name: 'Quinoa cozida',
    aliases: [{ id: 'al1', alias: 'kinwa' }],
    updated_at: 'x',
  };

  it('lists the queue and approves with one tap', async () => {
    localStorage.setItem('calories.token', 't');
    const calls = mockApi({
      'GET /auth/me': { user: ADMIN },
      'GET /admin/foods': { total: 1, pending_total: 1, foods: [food] },
      'POST /admin/foods/a1/approve': { food },
    });
    renderApp('/admin');
    expect(await screen.findByText('Quinoa cozida')).toBeInTheDocument();
    expect(screen.getByText('Fila de revisão (1)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    await waitFor(() =>
      expect(calls.some((c) => c.key === 'POST /admin/foods/a1/approve')).toBe(true),
    );
  });

  it('changing the calories requires a source, and only changed fields are sent', async () => {
    localStorage.setItem('calories.token', 't');
    const calls = mockApi({
      'GET /auth/me': { user: ADMIN },
      'GET /admin/foods/a1': { food },
      'PATCH /admin/foods/a1': { food },
      'GET /admin/foods': { total: 0, pending_total: 0, foods: [] },
    });
    renderApp('/admin/a1');
    const kcal = await screen.findByLabelText('Calorias / 100');
    const save = screen.getByRole('button', { name: 'Salvar e marcar como revisado' });
    expect(save).toBeDisabled(); // nothing changed yet

    await userEvent.clear(kcal);
    await userEvent.type(kcal, '125');
    expect(save).toBeDisabled(); // calories changed but no source
    expect(screen.getByText('Obrigatório ao mudar as calorias')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/Fonte do valor/), 'Rótulo do fabricante');
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'PATCH /admin/foods/a1')?.body).toEqual({
        kcal_per_100: 125,
        source_ref: 'Rótulo do fabricante',
      }),
    );
  });
});

describe('admin users screen', () => {
  const people = {
    users: [
      { id: '1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
      { id: '2', name: 'Ana', email: 'ana@example.com', role: 'user' },
    ],
  };

  it('is closed to regular users', async () => {
    localStorage.setItem('calories.token', 't');
    mockApi({
      'GET /auth/me': { user: USER },
      'GET /entries': emptyDay,
      'GET /ai/status': { configured: true, available: true },
    });
    renderApp('/admin/usuarios');
    expect(await screen.findByText('Nada registrado neste dia.')).toBeInTheDocument();
  });

  it('lists users, creates one and shows the credentials to hand over', async () => {
    localStorage.setItem('calories.token', 't');
    let list = people;
    const calls = mockApi({
      'GET /auth/me': { user: ADMIN },
      'GET /users': () => list,
      'POST /users': ({ body }) => {
        list = { users: [...people.users, { id: '3', ...body }] };
        return { __status: true, status: 201, body: { user: { id: '3', ...body } } };
      },
    });
    renderApp('/admin/usuarios');
    expect(await screen.findByText('ana@example.com')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Nome'), 'Bia');
    await userEvent.type(screen.getByLabelText('E-mail'), 'bia@example.com');
    await userEvent.type(screen.getByLabelText(/Senha/), 'senha-segura-1');
    await userEvent.click(screen.getByRole('button', { name: 'Criar usuário' }));

    expect(await screen.findByRole('status')).toHaveTextContent('senha-segura-1');
    expect(calls.find((c) => c.key === 'POST /users').body).toEqual({
      name: 'Bia',
      email: 'bia@example.com',
      password: 'senha-segura-1',
      role: 'user',
    });
    expect(await screen.findAllByText('bia@example.com')).not.toHaveLength(0);
  });

  it('generates a password of at least 8 characters', async () => {
    localStorage.setItem('calories.token', 't');
    mockApi({ 'GET /auth/me': { user: ADMIN }, 'GET /users': people });
    renderApp('/admin/usuarios');
    await userEvent.click(await screen.findByRole('button', { name: 'Gerar' }));
    expect(screen.getByLabelText(/Senha/).value).toHaveLength(12);
  });

  it('warns about a repeated e-mail', async () => {
    localStorage.setItem('calories.token', 't');
    mockApi({
      'GET /auth/me': { user: ADMIN },
      'GET /users': people,
      'POST /users': fail(409, 'EMAIL_TAKEN', 'E-mail already registered'),
    });
    renderApp('/admin/usuarios');
    await userEvent.type(await screen.findByLabelText('Nome'), 'Ana');
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText(/Senha/), 'senha-segura-1');
    await userEvent.click(screen.getByRole('button', { name: 'Criar usuário' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe um usuário');
  });
});
