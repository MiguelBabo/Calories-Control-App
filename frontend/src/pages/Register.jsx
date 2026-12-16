import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { MEALS, kcal, kcalOf, num } from '../lib/format.js';
import {
  WARNING_TEXT,
  buildEntriesBody,
  canSave,
  defaultMeal,
  toDrafts,
  totalKcal,
  withFood,
} from '../lib/draft.js';
import { Button, Card, Chip, ErrorBox, Icon, TopBar, inputClass } from '../components/ui.jsx';
import { ManualFoodSheet } from '../components/ManualFoodSheet.jsx';

export function Register() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [meal, setMeal] = useState(defaultMeal);
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState(null); // null = step 1 (typing); array = step 2 (confirming)
  const [manual, setManual] = useState(null); // draft key being typed by hand

  const parse = useMutation({
    mutationFn: () => api('/meals/parse', { method: 'POST', body: { text } }),
    onSuccess: (res) => setDrafts(toDrafts(res)),
  });
  const save = useMutation({
    mutationFn: () =>
      api('/entries', { method: 'POST', body: buildEntriesBody(meal, text, drafts) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['day'] });
      navigate('/');
    },
  });

  const update = (key, patch) =>
    setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const replaceFood = (key, food) =>
    setDrafts((list) => list.map((d) => (d.key === key ? withFood(d, food) : d)));

  if (!drafts) {
    return (
      <>
        <TopBar title="Registrar refeição" />
        <div className="space-y-4 p-4">
          <MealPicker value={meal} onChange={setMeal} />
          <Card className="space-y-3">
            <label htmlFor="meal-text" className="text-[15px] font-semibold">
              O que você comeu?
            </label>
            <textarea
              id="meal-text"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className={`${inputClass} resize-none`}
              placeholder="2 ovos mexidos, pão com manteiga e café com leite"
            />
            <p className="text-xs text-muted">
              Escreva do jeito que falaria. Pode incluir quantidade (200g, 2 fatias, meia xícara).
            </p>
            <ErrorBox error={parse.error} />
            <Button
              className="w-full"
              disabled={text.trim().length < 2 || parse.isPending}
              onClick={() => parse.mutate()}
            >
              {parse.isPending ? 'Interpretando…' : 'Interpretar refeição'}
            </Button>
          </Card>
        </div>
      </>
    );
  }

  const shown = drafts.filter((d) => !d.removed);
  return (
    <>
      <TopBar
        title="Confirmar refeição"
        back={
          <button
            type="button"
            aria-label="Voltar"
            className="p-1 text-muted"
            onClick={() => setDrafts(null)}
          >
            <Icon name="left" />
          </button>
        }
      />
      <div className="space-y-3 p-4 pb-44">
        <MealPicker value={meal} onChange={setMeal} />
        {shown.length === 0 && (
          <Card>
            <p className="text-sm text-muted">
              Todos os itens foram removidos. Volte e escreva de novo.
            </p>
          </Card>
        )}
        {shown.map((d) => (
          <ItemCard
            key={d.key}
            draft={d}
            onQuantity={(q) => update(d.key, { quantity: q })}
            onFood={(f) => replaceFood(d.key, f)}
            onRemove={() => update(d.key, { removed: true })}
            onManual={() => setManual(d.key)}
          />
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md space-y-2.5 border-t border-line bg-card p-4">
        <ErrorBox error={save.error} />
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted">Total desta refeição</span>
          <span className="text-lg font-bold">{kcal(totalKcal(drafts))}</span>
        </div>
        <Button
          className="w-full"
          disabled={!canSave(drafts) || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? 'Salvando…' : 'Salvar refeição'}
        </Button>
      </div>

      {manual !== null &&
        (() => {
          const d = drafts.find((x) => x.key === manual);
          return (
            <ManualFoodSheet
              initialName={d.text}
              forQuery={d.text}
              onClose={() => setManual(null)}
              onCreated={(food) => {
                setDrafts((list) =>
                  list.map((x) =>
                    x.key === manual
                      ? {
                          ...x,
                          kind: 'food',
                          food,
                          choices: [],
                          preparations: [],
                          confirmed: true,
                          quantity: x.quantity,
                        }
                      : x,
                  ),
                );
                setManual(null);
              }}
            />
          );
        })()}
    </>
  );
}

function MealPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Refeição">
      {MEALS.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={value === m.id}
          onClick={() => onChange(m.id)}
          className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${value === m.id ? 'bg-brand text-white' : 'border border-line bg-white text-muted'}`}
        >
          {m.short}
        </button>
      ))}
    </div>
  );
}

function ItemCard({ draft: d, onQuantity, onFood, onRemove, onManual }) {
  const needsPick = d.kind === 'food' && !d.confirmed;
  const missingQty = d.kind === 'food' && d.confirmed && !(d.quantity > 0);
  const tone =
    d.kind === 'food' && d.confirmed && !missingQty && d.warnings.length === 0
      ? undefined
      : 'amber';

  return (
    <Card tone={tone} className="space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[15px] font-semibold">
          {d.kind === 'food' && d.confirmed ? d.food.name : `“${d.text}”`}
        </p>
        <div className="flex items-center gap-2">
          {d.kind === 'food' && d.confirmed && d.quantity > 0 && (
            <span className="text-[15px] font-bold text-brand-dark">
              {kcal(kcalOf(d.quantity, d.food.kcal_per_100))}
            </span>
          )}
          <button
            type="button"
            aria-label={`Remover ${d.text}`}
            className="text-muted"
            onClick={onRemove}
          >
            <Icon name="x" size={18} />
          </button>
        </div>
      </div>

      {needsPick && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Você quis dizer:</p>
          {d.choices.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onFood(c)}
              className="flex w-full justify-between rounded-xl border border-line bg-white px-3.5 py-2.5 text-left text-sm"
            >
              <span>{c.name}</span>
              <span className="text-muted">
                {num(c.kcal_per_100)} kcal/100 {c.base_unit}
              </span>
            </button>
          ))}
          <Button variant="outline" className="w-full !py-2.5 text-sm" onClick={onManual}>
            Nenhum desses: digitar calorias
          </Button>
        </div>
      )}

      {d.kind === 'food' && d.confirmed && (
        <div className="flex flex-wrap items-center gap-2">
          {d.preparations.length > 1 && (
            <select
              aria-label="Preparo"
              value={d.food.id}
              onChange={(e) => onFood(d.preparations.find((p) => p.id === e.target.value))}
              className="rounded-full border border-line bg-bg px-3 py-1.5 text-xs font-semibold"
            >
              {d.preparations.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.preparation ?? 'padrão'}
                </option>
              ))}
            </select>
          )}
          <div
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 ${missingQty ? 'border-amber bg-amber-soft' : 'border-line bg-bg'}`}
          >
            <input
              aria-label="Quantidade"
              inputMode="decimal"
              className="w-16 bg-transparent text-sm font-medium outline-none"
              placeholder="0"
              value={d.quantity ?? ''}
              onChange={(e) => {
                const v = Number(e.target.value.replace(',', '.'));
                onQuantity(Number.isFinite(v) && e.target.value !== '' ? v : null);
              }}
            />
            <span className="text-sm text-muted">{d.food.base_unit}</span>
          </div>
          {d.warnings.map((w) => (
            <Chip key={w} tone="amber" className="!text-[11px]">
              {WARNING_TEXT[w]}
            </Chip>
          ))}
        </div>
      )}
      {missingQty && <p className="text-xs text-muted">Informe a quantidade para continuar.</p>}

      {d.kind === 'wait' && (
        <div className="space-y-2">
          <p className="text-sm">
            {d.message} Posso <b>esperar</b> e calcular depois, ou você digita as calorias.
          </p>
          <Button variant="outline" className="w-full !py-2.5 text-sm" onClick={onManual}>
            Digitar calorias
          </Button>
        </div>
      )}

      {d.kind === 'blocked' && (
        <div className="space-y-2">
          <p className="text-sm text-muted">{d.message}</p>
          {d.message !== 'Isso não parece um alimento.' && (
            <Button variant="outline" className="w-full !py-2.5 text-sm" onClick={onManual}>
              Digitar calorias
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
