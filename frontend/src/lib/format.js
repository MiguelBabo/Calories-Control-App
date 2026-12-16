export const MEALS = [
  { id: 'cafe_da_manha', label: 'Café da manhã', short: 'Café' },
  { id: 'almoco', label: 'Almoço', short: 'Almoço' },
  { id: 'lanche', label: 'Lanche', short: 'Lanche' },
  { id: 'jantar', label: 'Jantar', short: 'Jantar' },
  { id: 'ceia', label: 'Ceia', short: 'Ceia' },
];
export const mealLabel = (id) => MEALS.find((m) => m.id === id)?.label ?? id;

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const num = (n) => nf.format(n ?? 0);
export const kcal = (n) => `${num(Math.round(n ?? 0))} kcal`;
export const amount = (q, unit) => `${num(q)} ${unit}`;

// "today" for the family (the backend decides the same way, in America/Sao_Paulo)
export function todayISO(now = new Date(), timeZone = 'America/Sao_Paulo') {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now); // YYYY-MM-DD
}

export function shiftDate(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function dateTitle(iso, today) {
  if (iso === today) return 'Hoje';
  if (iso === shiftDate(today, -1)) return 'Ontem';
  if (iso === shiftDate(today, 1)) return 'Amanhã';
  return new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T12:00:00Z`));
}

export const dateSubtitle = (iso) =>
  new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T12:00:00Z`));

export function waitText(seconds) {
  if (seconds === null || seconds === undefined) return '';
  if (seconds <= 5) return 'em instantes';
  if (seconds < 60) return `~${seconds} s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return min >= 10 ? `~${min} min` : `~${min} min ${sec} s`;
}

// kcal shown on screen while the person edits; the server always recalculates on save
export const kcalOf = (quantity, kcalPer100) =>
  Math.round((((quantity ?? 0) * kcalPer100) / 100) * 10) / 10;
