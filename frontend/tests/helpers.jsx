import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { AuthProvider } from '../src/lib/auth.jsx';
import { App } from '../src/App.jsx';

// routes: { 'GET /entries': body | (req) => body | { status, body } }
export function mockApi(routes) {
  const calls = [];
  const fetchMock = vi.fn(async (url, init = {}) => {
    const u = new URL(url);
    const key = `${init.method ?? 'GET'} ${u.pathname}`;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ key, body, query: Object.fromEntries(u.searchParams), headers: init.headers });
    const handler = routes[key];
    if (handler === undefined)
      return new Response(JSON.stringify({ error: { code: 'NOT_MOCKED', message: key } }), {
        status: 500,
      });
    const out =
      typeof handler === 'function'
        ? handler({ body, query: Object.fromEntries(u.searchParams) })
        : handler;
    const { status = 200, body: payload } = out && out.__status ? out : { status: 200, body: out };
    return status === 204
      ? new Response(null, { status })
      : new Response(JSON.stringify(payload), { status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}
export const fail = (status, code, message) => ({
  __status: true,
  status,
  body: { error: { code, message } },
});

export function renderApp(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export const USER = { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' };
export const ADMIN = { ...USER, id: 'u2', name: 'Admin', role: 'admin' };
export const emptyDay = {
  date: '2026-12-15',
  total_kcal: 0,
  entries_count: 0,
  pending_count: 0,
  complete: true,
  meals: [],
};
