import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { Button, ErrorBox, Field, Sheet, inputClass } from './ui.jsx';

// "The AI could not help: I type the calories myself." The food is saved flagged for review.
export function ManualFoodSheet({ initialName = '', forQuery, onCreated, onClose }) {
  const [name, setName] = useState(initialName);
  const [kcal, setKcal] = useState('');
  const [unit, setUnit] = useState('g');

  const create = useMutation({
    mutationFn: () =>
      api('/foods/manual', {
        method: 'POST',
        body: {
          name,
          kcal_per_100: Number(kcal.replace(',', '.')),
          base_unit: unit,
          ...(forQuery ? { for_query: forQuery } : {}),
        },
      }),
    onSuccess: (res) => onCreated(res.food),
  });

  // the food already exists: just use it
  const existing = create.error?.code === 'FOOD_EXISTS' ? create.error.details?.food : null;
  const valid = name.trim().length >= 2 && kcal !== '' && Number(kcal.replace(',', '.')) >= 0;

  return (
    <Sheet title="Digitar as calorias" onClose={onClose}>
      <Field label="Alimento">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="flex gap-3">
        <div className="flex-1">
          <Field label={`Calorias por 100 ${unit}`}>
            <input
              className={inputClass}
              inputMode="decimal"
              value={kcal}
              onChange={(e) => setKcal(e.target.value)}
              placeholder="120"
            />
          </Field>
        </div>
        <div className="w-24">
          <Field label="Unidade">
            <select className={inputClass} value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="g">g</option>
              <option value="ml">ml</option>
            </select>
          </Field>
        </div>
      </div>
      <p className="text-xs text-muted">Será marcado para o administrador revisar.</p>
      {existing ? (
        <div className="space-y-2 rounded-[10px] bg-amber-soft p-3 text-[13px]">
          <p>
            Esse alimento já existe: <b>{existing.name}</b>.
          </p>
          <Button className="w-full" onClick={() => onCreated(existing)}>
            Usar o que já existe
          </Button>
        </div>
      ) : (
        <ErrorBox error={create.error} />
      )}
      <Button
        className="w-full"
        disabled={!valid || create.isPending}
        onClick={() => create.mutate()}
      >
        {create.isPending ? 'Salvando…' : 'Salvar alimento'}
      </Button>
    </Sheet>
  );
}
