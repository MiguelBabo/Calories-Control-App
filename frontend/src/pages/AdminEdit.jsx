import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { FOOD_GROUPS } from '../lib/foodGroups.js';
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

export function AdminEdit() {
  const { id } = useParams();
  const food = useQuery({ queryKey: ['admin-food', id], queryFn: () => api(`/admin/foods/${id}`) });
  if (food.isLoading)
    return (
      <>
        <TopBar title="Alimento" />
        <Spinner />
      </>
    );
  if (food.error)
    return (
      <>
        <TopBar title="Alimento" />
        <div className="p-4">
          <ErrorBox error={food.error} />
        </div>
      </>
    );
  return <EditForm key={food.data.food.updated_at} food={food.data.food} />;
}

const toNum = (s) => Number(String(s).replace(',', '.'));

function EditForm({ food }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: food.name,
    kcal: String(food.kcal_per_100),
    unit: food.base_unit,
    servingLabel: food.serving_label ?? '',
    servingSize: food.serving_size === null ? '' : String(food.serving_size),
    group: food.food_group ?? '',
    confidence: food.confidence ?? 'low',
    sourceRef: '',
  });
  const [alias, setAlias] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const done = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-foods'] });
    queryClient.invalidateQueries({ queryKey: ['admin-food', food.id] });
  };
  const leave = () => {
    done();
    navigate('/admin');
  };

  const kcalChanged = toNum(form.kcal) !== food.kcal_per_100;
  const hasServing = form.servingLabel.trim() !== '' && form.servingSize !== '';

  // only what changed travels (the API closes the review on any edit)
  function patchBody() {
    const body = {};
    if (form.name.trim() !== food.name) body.name = form.name.trim();
    if (kcalChanged) {
      body.kcal_per_100 = toNum(form.kcal);
      body.source_ref = form.sourceRef.trim();
    }
    if (form.unit !== food.base_unit) body.base_unit = form.unit;
    if (form.group && form.group !== food.food_group) body.food_group = form.group;
    if (form.confidence !== (food.confidence ?? 'low')) body.confidence = form.confidence;
    const servingChanged =
      form.servingLabel.trim() !== (food.serving_label ?? '') ||
      toNum(form.servingSize || 0) !== (food.serving_size ?? 0);
    if (servingChanged) {
      body.serving_label = hasServing ? form.servingLabel.trim() : null;
      body.serving_size = hasServing ? toNum(form.servingSize) : null;
    }
    if (!kcalChanged && form.sourceRef.trim()) body.source_ref = form.sourceRef.trim();
    return body;
  }
  const body = patchBody();
  const needsSource = kcalChanged && form.sourceRef.trim().length < 3;

  const save = useMutation({
    mutationFn: () => api(`/admin/foods/${food.id}`, { method: 'PATCH', body }),
    onSuccess: leave,
  });
  const approve = useMutation({
    mutationFn: () => api(`/admin/foods/${food.id}/approve`, { method: 'POST' }),
    onSuccess: leave,
  });
  const remove = useMutation({
    mutationFn: () => api(`/admin/foods/${food.id}`, { method: 'DELETE' }),
    onSuccess: leave,
  });
  const makeDefault = useMutation({
    mutationFn: () => api(`/admin/foods/${food.id}/make-default`, { method: 'POST' }),
    onSuccess: done,
  });
  const addAlias = useMutation({
    mutationFn: () =>
      api(`/admin/foods/${food.id}/aliases`, { method: 'POST', body: { alias: alias.trim() } }),
    onSuccess: () => {
      setAlias('');
      done();
    },
  });
  const delAlias = useMutation({
    mutationFn: (aliasId) =>
      api(`/admin/foods/${food.id}/aliases/${aliasId}`, { method: 'DELETE' }),
    onSuccess: done,
  });

  const error =
    save.error ??
    approve.error ??
    remove.error ??
    makeDefault.error ??
    addAlias.error ??
    delAlias.error;

  return (
    <>
      <TopBar
        title={food.name}
        back={
          <Link to="/admin" aria-label="Voltar" className="p-1 text-muted">
            <Icon name="left" />
          </Link>
        }
      />
      <div className="space-y-3 p-4 pb-56">
        <Card className="space-y-3.5">
          <Field label="Nome">
            <input className={inputClass} value={form.name} onChange={set('name')} />
          </Field>
          <div className="flex gap-3">
            <div className="flex-1">
              <Field label="Calorias / 100">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  value={form.kcal}
                  onChange={set('kcal')}
                />
              </Field>
            </div>
            <div className="w-24">
              <Field label="Unidade">
                <select className={inputClass} value={form.unit} onChange={set('unit')}>
                  <option value="g">g</option>
                  <option value="ml">ml</option>
                </select>
              </Field>
            </div>
          </div>
          <Field
            label={`Fonte do valor${kcalChanged ? ' *' : ''}`}
            hint="Ex.: TACO 4ª ed., rótulo do fabricante"
            error={kcalChanged && needsSource ? 'Obrigatório ao mudar as calorias' : undefined}
          >
            <input
              className={`${inputClass} ${kcalChanged && needsSource ? '!border-amber' : ''}`}
              value={form.sourceRef}
              onChange={set('sourceRef')}
              placeholder={food.source_ref ?? ''}
            />
          </Field>
          <div className="flex gap-3">
            <div className="flex-1">
              <Field label="Porção">
                <input
                  className={inputClass}
                  value={form.servingLabel}
                  onChange={set('servingLabel')}
                  placeholder="colher de sopa"
                />
              </Field>
            </div>
            <div className="w-28">
              <Field label="Tamanho">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  value={form.servingSize}
                  onChange={set('servingSize')}
                  placeholder="20"
                />
              </Field>
            </div>
          </div>
          <Field label="Grupo">
            <select className={inputClass} value={form.group} onChange={set('group')}>
              <option value="">—</option>
              {FOOD_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Confiança">
            <select className={inputClass} value={form.confidence} onChange={set('confidence')}>
              <option value="high">alta</option>
              <option value="medium">média</option>
              <option value="low">baixa</option>
            </select>
          </Field>
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-muted">Apelidos</span>
            <div className="flex flex-wrap gap-1.5">
              {food.aliases.map((a) => (
                <Chip key={a.id} tone="gray" className="gap-1">
                  {a.alias}
                  <button
                    type="button"
                    aria-label={`Remover apelido ${a.alias}`}
                    onClick={() => delAlias.mutate(a.id)}
                  >
                    <Icon name="x" size={12} />
                  </button>
                </Chip>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                className={inputClass}
                aria-label="Novo apelido"
                placeholder="novo apelido"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
              />
              <Button
                variant="outline"
                className="!px-4"
                disabled={alias.trim().length < 2 || addAlias.isPending}
                onClick={() => addAlias.mutate()}
              >
                ＋
              </Button>
            </div>
          </div>
          {food.preparation && !food.is_default && (
            <Button
              variant="outline"
              className="w-full !py-2.5 text-sm"
              disabled={makeDefault.isPending}
              onClick={() => makeDefault.mutate()}
            >
              Tornar o preparo padrão de “{food.base_name}”
            </Button>
          )}
        </Card>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md space-y-2 border-t border-line bg-card p-4">
        <ErrorBox error={error} />
        <Button
          className="w-full"
          disabled={Object.keys(body).length === 0 || needsSource || save.isPending}
          onClick={() => save.mutate()}
        >
          Salvar e marcar como revisado
        </Button>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1"
            disabled={approve.isPending}
            onClick={() => approve.mutate()}
          >
            Aprovar sem mudar
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            disabled={remove.isPending}
            onClick={() => {
              if (
                window.confirm(`Excluir “${food.name}”? O histórico de quem já registrou continua.`)
              )
                remove.mutate();
            }}
          >
            Excluir
          </Button>
        </div>
      </div>
    </>
  );
}
