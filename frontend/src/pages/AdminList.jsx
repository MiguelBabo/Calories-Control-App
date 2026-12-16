import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { num } from '../lib/format.js';
import {
  Button,
  Card,
  Chip,
  ErrorBox,
  Icon,
  Spinner,
  TopBar,
  inputClass,
} from '../components/ui.jsx';

const TABS = [
  { id: 'pending', label: 'Fila de revisão' },
  { id: 'reviewed', label: 'Revisados' },
  { id: 'all', label: 'Todos' },
];
const SOURCE = { taco: 'TACO', estimate: 'estimativa', ai: 'IA', manual: 'manual', admin: 'admin' };
const PAGE = 25;

function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function AdminList() {
  const queryClient = useQueryClient();
  const [review, setReview] = useState('pending');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());

  const list = useInfiniteQuery({
    queryKey: ['admin-foods', review, q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api('/admin/foods', {
        query: { review, q: q.length >= 2 ? q : undefined, limit: PAGE, offset: pageParam },
      }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.foods.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const approve = useMutation({
    mutationFn: (id) => api(`/admin/foods/${id}/approve`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-foods'] }),
  });

  const pages = list.data?.pages ?? [];
  const foods = pages.flatMap((p) => p.foods);
  const pending = pages[0]?.pending_total;

  return (
    <>
      <TopBar title="Curadoria de alimentos" />
      <div className="space-y-3 p-4">
        <div className="flex gap-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setReview(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${review === t.id ? 'bg-brand text-white' : 'border border-line bg-white text-muted'}`}
            >
              {t.label}
              {t.id === 'pending' && pending !== undefined ? ` (${pending})` : ''}
            </button>
          ))}
        </div>
        <div className="relative">
          <Icon name="search" size={16} className="absolute left-3.5 top-3.5 text-muted" />
          <input
            className={`${inputClass} !bg-white pl-9`}
            placeholder="Buscar por nome ou apelido"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <ErrorBox error={list.error ?? approve.error} />
        {list.isLoading && <Spinner />}
        {!list.isLoading && foods.length === 0 && (
          <p className="py-8 text-center text-sm text-muted">
            {review === 'pending' ? 'Nada para revisar. 🎉' : 'Nenhum alimento encontrado.'}
          </p>
        )}
        {foods.map((f) => (
          <Card key={f.id} className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[15px] font-semibold">{f.name}</p>
              <p className="whitespace-nowrap text-sm font-bold text-brand-dark">
                {num(f.kcal_per_100)} kcal/100 {f.base_unit}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Chip
                tone={f.source === 'taco' || f.source === 'admin' ? 'green' : 'amber'}
                className="!text-[11px]"
              >
                {SOURCE[f.source]}
              </Chip>
              {f.confidence && (
                <Chip tone="gray" className="!text-[11px]">
                  confiança{' '}
                  {f.confidence === 'high' ? 'alta' : f.confidence === 'medium' ? 'média' : 'baixa'}
                </Chip>
              )}
            </div>
            <div className="flex gap-2">
              {f.needs_review && (
                <Button
                  className="flex-1 !py-2.5 text-sm"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate(f.id)}
                >
                  Aprovar
                </Button>
              )}
              <Link
                to={`/admin/${f.id}`}
                className="flex-1 rounded-xl border border-line bg-white py-2.5 text-center text-sm font-semibold"
              >
                Editar
              </Link>
            </div>
          </Card>
        ))}
        {list.hasNextPage && (
          <Button
            variant="outline"
            className="w-full"
            disabled={list.isFetchingNextPage}
            onClick={() => list.fetchNextPage()}
          >
            Carregar mais
          </Button>
        )}
      </div>
    </>
  );
}
