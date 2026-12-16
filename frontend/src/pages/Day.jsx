import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import {
  amount,
  dateSubtitle,
  dateTitle,
  kcal,
  mealLabel,
  shiftDate,
  todayISO,
  waitText,
} from '../lib/format.js';
import {
  Button,
  Card,
  Chip,
  ErrorBox,
  Field,
  Icon,
  Sheet,
  Spinner,
  TopBar,
  inputClass,
} from '../components/ui.jsx';
import { ManualFoodSheet } from '../components/ManualFoodSheet.jsx';

export function Day() {
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [selected, setSelected] = useState(null);
  const [manualFor, setManualFor] = useState(null);
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['day'] });

  const day = useQuery({
    queryKey: ['day', date],
    queryFn: () => api('/entries', { query: { date } }),
    // while something waits for the AI, look again (the backend worker resolves it)
    refetchInterval: (q) => (q.state.data?.pending_count > 0 ? 15000 : false),
  });
  const ai = useQuery({
    queryKey: ['ai-status'],
    queryFn: () => api('/ai/status'),
    refetchInterval: 30000,
  });

  // live countdown between refetches
  const [now, setNow] = useState(Date.now());
  const hasPending = day.data?.pending_count > 0;
  useEffect(() => {
    if (!hasPending) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasPending]);
  const secondsLeft = (entry) => {
    const base = entry.wait?.retry_after_seconds;
    if (base === null || base === undefined) return null;
    return Math.max(0, base - Math.max(0, Math.floor((now - day.dataUpdatedAt) / 1000)));
  };

  const retry = useMutation({
    mutationFn: (id) => api(`/entries/${id}/retry`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const resolve = useMutation({
    mutationFn: ({ id, food_id }) => api(`/entries/${id}`, { method: 'PATCH', body: { food_id } }),
    onSuccess: () => {
      setManualFor(null);
      refresh();
    },
  });

  const d = day.data;
  const aiDown = ai.data?.configured && !ai.data?.available;

  return (
    <>
      <TopBar
        title={dateTitle(date, today)}
        subtitle={dateSubtitle(date)}
        back={
          <button
            type="button"
            aria-label="Dia anterior"
            className="p-1 text-muted"
            onClick={() => setDate(shiftDate(date, -1))}
          >
            <Icon name="left" />
          </button>
        }
        right={
          <button
            type="button"
            aria-label="Próximo dia"
            disabled={date >= shiftDate(today, 1)}
            className="p-1 text-muted disabled:opacity-30"
            onClick={() => setDate(shiftDate(date, 1))}
          >
            <Icon name="right" />
          </button>
        }
      />
      <div className="space-y-3.5 p-4">
        {aiDown && (
          <div className="rounded-[10px] bg-amber-soft px-3 py-2.5 text-[13px]">
            A IA está indisponível agora
            {ai.data.retry_after_seconds
              ? ` (volta em ${waitText(ai.data.retry_after_seconds)})`
              : ''}
            . Você ainda pode digitar as calorias.
          </div>
        )}
        {day.isLoading && <Spinner />}
        <ErrorBox error={day.error} />
        {d && (
          <>
            <section className="rounded-2xl bg-brand p-[18px] text-white">
              <p className="text-[11px] font-semibold tracking-wide text-brand-soft">
                TOTAL DO DIA
              </p>
              <p className="flex items-end gap-1.5">
                <span className="text-[40px] font-bold leading-none">
                  {new Intl.NumberFormat('pt-BR').format(Math.round(d.total_kcal))}
                </span>
                <span className="pb-1 text-base text-brand-soft">kcal</span>
              </p>
              {d.pending_count > 0 && (
                <Chip tone="amber" className="mt-2">
                  + {d.pending_count} aguardando
                </Chip>
              )}
            </section>

            {d.meals.length === 0 && (
              <Card className="space-y-3 text-center">
                <p className="text-sm text-muted">Nada registrado neste dia.</p>
                <Link
                  to="/registrar"
                  className="inline-block rounded-xl bg-brand px-5 py-3 text-[15px] font-semibold text-white"
                >
                  Registrar refeição
                </Link>
              </Card>
            )}

            {d.meals.map((meal) => (
              <Card key={meal.meal_type} className="space-y-2">
                <div className="flex justify-between">
                  <h2 className="text-[15px] font-semibold">{mealLabel(meal.meal_type)}</h2>
                  <span className="text-sm font-semibold text-brand-dark">{kcal(meal.kcal)}</span>
                </div>
                {meal.entries.map((e) =>
                  e.status === 'ready' ? (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setSelected(e)}
                      className="flex w-full items-center justify-between py-1 text-left"
                    >
                      <span>
                        <span className="block text-sm">{e.food_name}</span>
                        <span className="block text-xs text-muted">
                          {amount(e.quantity, e.base_unit)}
                        </span>
                      </span>
                      <span className="text-sm font-medium">{kcal(e.kcal_total)}</span>
                    </button>
                  ) : (
                    <div
                      key={e.id}
                      className="space-y-2 rounded-xl border border-amber bg-amber-soft p-3"
                    >
                      <p className="text-sm font-semibold">{e.pending_text ?? e.food_name}</p>
                      <p className="text-xs text-muted">
                        {e.status === 'pending' &&
                          `Aguardando a IA · volta em ${waitText(secondsLeft(e))}${e.wait?.estimated ? ' (estimativa)' : ''}`}
                        {e.status === 'needs_quantity' && 'Falta informar a quantidade.'}
                        {e.status === 'failed' && 'Não consegui identificar esse alimento.'}
                      </p>
                      <div className="flex gap-2">
                        {e.status === 'needs_quantity' ? (
                          <Button
                            variant="outline"
                            className="flex-1 !py-2.5 text-sm"
                            onClick={() => setSelected(e)}
                          >
                            Informar quantidade
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            className="flex-1 !py-2.5 text-sm"
                            disabled={retry.isPending}
                            onClick={() => retry.mutate(e.id)}
                          >
                            Tentar agora
                          </Button>
                        )}
                        {e.status !== 'needs_quantity' && (
                          <Button
                            variant="outline"
                            className="flex-1 !py-2.5 text-sm"
                            onClick={() => setManualFor(e)}
                          >
                            Digitar calorias
                          </Button>
                        )}
                        <button
                          type="button"
                          aria-label="Remover"
                          className="px-2 text-muted"
                          onClick={() => setSelected(e)}
                        >
                          <Icon name="x" />
                        </button>
                      </div>
                    </div>
                  ),
                )}
              </Card>
            ))}
          </>
        )}
        <ErrorBox error={retry.error ?? resolve.error} />
      </div>

      <Link
        to="/registrar"
        className="fixed bottom-20 right-4 z-10 rounded-full bg-brand-dark px-[18px] py-3 text-sm font-semibold text-white shadow-lg md:right-[calc(50%-12rem)]"
      >
        ＋ Registrar
      </Link>

      {selected && (
        <EntrySheet
          entry={selected}
          onClose={() => setSelected(null)}
          onDone={() => {
            setSelected(null);
            refresh();
          }}
        />
      )}
      {manualFor && (
        <ManualFoodSheet
          initialName={manualFor.pending_text ?? ''}
          forQuery={manualFor.pending_text ?? undefined}
          onClose={() => setManualFor(null)}
          onCreated={(food) => resolve.mutate({ id: manualFor.id, food_id: food.id })}
        />
      )}
    </>
  );
}

function EntrySheet({ entry, onClose, onDone }) {
  const [quantity, setQuantity] = useState(entry.quantity ? String(entry.quantity) : '');
  const save = useMutation({
    mutationFn: () =>
      api(`/entries/${entry.id}`, {
        method: 'PATCH',
        body: { quantity: Number(quantity.replace(',', '.')) },
      }),
    onSuccess: onDone,
  });
  const remove = useMutation({
    mutationFn: () => api(`/entries/${entry.id}`, { method: 'DELETE' }),
    onSuccess: onDone,
  });
  const unit = entry.base_unit ?? 'g';
  const valid = Number(quantity.replace(',', '.')) > 0;

  return (
    <Sheet title={entry.food_name ?? entry.pending_text ?? 'Lançamento'} onClose={onClose}>
      {entry.status !== 'pending' && entry.status !== 'failed' && (
        <Field label={`Quantidade (${unit})`}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </Field>
      )}
      <ErrorBox error={save.error ?? remove.error} />
      {entry.status !== 'pending' && entry.status !== 'failed' && (
        <Button
          className="w-full"
          disabled={!valid || save.isPending}
          onClick={() => save.mutate()}
        >
          Salvar quantidade
        </Button>
      )}
      <Button
        variant="danger"
        className="w-full"
        disabled={remove.isPending}
        onClick={() => remove.mutate()}
      >
        Remover do dia
      </Button>
    </Sheet>
  );
}
