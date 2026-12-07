// Generates docs/SEED_REVIEW.md: the human-readable list of the seed foods, for review
// BEFORE the seed is applied to the real database.   usage: npm run seed:review -w backend
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFoodRows } from '../seeds/lib/buildFoodRows.js';

const built = buildFoodRows();
// This document covers the 200 hand-curated common foods; the rest of TACO is in TACO_ANOMALIES.md.
const foods = built.foods.filter((f) => f.is_common);
const { aliases } = built;
const aliasesByFood = new Map();
for (const a of aliases) {
  const list = aliasesByFood.get(a.food_name_normalized) ?? [];
  list.push(a.alias);
  aliasesByFood.set(a.food_name_normalized, list);
}

const GROUP_LABELS = {
  cereais_massas: 'Cereais e massas',
  paes_biscoitos: 'Pães, biscoitos e bolos',
  leguminosas: 'Leguminosas',
  oleaginosas_sementes: 'Oleaginosas e sementes',
  verduras_legumes: 'Verduras e legumes',
  tuberculos_raizes: 'Tubérculos e raízes',
  frutas: 'Frutas',
  gorduras_oleos: 'Gorduras e óleos',
  acucares_doces: 'Açúcares e doces',
  bebidas: 'Bebidas',
  laticinios: 'Laticínios',
  ovos: 'Ovos',
  carne_bovina: 'Carne bovina',
  carne_suina: 'Carne suína',
  aves: 'Aves',
  embutidos: 'Embutidos',
  peixes_frutos_do_mar: 'Peixes e frutos do mar',
  pratos_preparados: 'Pratos preparados',
  molhos_condimentos: 'Molhos e condimentos',
  lanches_fast_food: 'Lanches e fast food',
};

const fmt = (n) => String(Number(n.toFixed(1))).replace('.', ',');
const estimates = foods.filter((f) => f.source === 'estimate');
const taco = foods.filter((f) => f.source === 'taco');

const lines = [];
lines.push('# Revisão do seed: 200 alimentos comuns', '');
lines.push(
  '> Gerado por `npm run seed:review -w backend`. **Não edite este arquivo à mão**: altere `backend/seeds/data/foods.js` e gere de novo.',
  '',
);
lines.push('## Como ler', '');
lines.push(
  `- **${taco.length} alimentos vêm da TACO** (Tabela Brasileira de Composição de Alimentos, 4ª ed., NEPA/UNICAMP): o valor energético é o oficial, arredondado para inteiro como na publicação. O nº da TACO está na coluna "Fonte".`,
  `- **${estimates.length} alimentos NÃO existem na TACO** (pizza, hot-dog, salsicha, leite fluido, etc.): o valor é uma **estimativa típica**, revisada e **aprovada em 2026-12-07** (faixas conferidas em revisão externa, **não em fonte primária**). Entram no banco como source = estimate, confidence = medium e needs_review = false. O admin pode substituir por TBCA ou rótulo a qualquer momento.`,
  '- **Energia** é por 100 g (sólidos) ou por 100 ml (líquidos, tratados como 1 ml ≈ 1 g, como a própria TACO faz).',
  '- **Porção típica** é só uma sugestão de medida caseira (não vem da TACO). O usuário sempre digita a quantidade real.',
  '',
);

lines.push('## 1. Estimativas aprovadas (itens fora da TACO)', '');
lines.push(
  'Ajustes feitos na revisão de 2026-12-07 (os demais itens foram confirmados sem alteração):',
  '',
);
lines.push(
  '| Alimento | Antes | Agora | Motivo |',
  '|---|---:|---:|---|',
  '| Macarrão cozido | 158 | **158 (mantido)** | A revisão externa sugeriu 111, mas a TACO oficial não tem macarrão comum cozido (só cru, instantâneo e ao molho bolonhesa). Mantido em 158, mais próximo de massa al dente (faixa típica de 150 a 160). |',
  '| Salsicha cozida (tipo hot dog) | 240 | **280** | Faixa típica de 260 a 310 kcal/100 g (cerca de 130 a 155 kcal por unidade de 50 g). |',
  '| Hot-dog completo | 240 | **270** | Pão + salsicha + molho costuma ficar entre 250 e 300 kcal/100 g. |',
  '| Esfiha de carne | 250 | **230** | Faixa típica de 200 a 260 kcal/100 g. |',
  '',
);
lines.push('| Alimento | kcal/100 | Porção típica | kcal da porção |', '|---|---:|---|---:|');
for (const f of estimates) {
  lines.push(
    `| ${f.name} | ${fmt(f.kcal_per_100)} | 1 ${f.serving_label} (${fmt(f.serving_size)} ${f.base_unit}) | ${Math.round((f.kcal_per_100 * f.serving_size) / 100)} |`,
  );
}
lines.push('');

lines.push('## 2. Lista completa por grupo', '');
let n = 0;
for (const [group, label] of Object.entries(GROUP_LABELS)) {
  const items = foods.filter((f) => f.food_group === group);
  if (items.length === 0) continue;
  lines.push(`### ${label} (${items.length})`, '');
  lines.push(
    '| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |',
    '|---:|---|---:|---|---:|---|',
  );
  for (const f of items) {
    n += 1;
    const source =
      f.source === 'taco' ? `TACO nº ${f.source_ref.match(/nº (\d+)/)[1]}` : '**ESTIMATIVA**';
    const kcalServing = Math.round((f.kcal_per_100 * f.serving_size) / 100);
    const type = f.food_type === 'composite' ? ' *(composto)*' : '';
    lines.push(
      `| ${n} | ${f.name}${type} | ${fmt(f.kcal_per_100)}${f.base_unit === 'ml' ? ' /ml' : ''} | 1 ${f.serving_label} (${fmt(f.serving_size)} ${f.base_unit}) | ${kcalServing} | ${source} |`,
    );
  }
  lines.push('');
}

lines.push('## 3. Cobertura', '');
lines.push(`- Alimentos: **${foods.length}** | Nomes alternativos (busca): **${aliases.length}**`);
lines.push(
  `- Compostos: **${foods.filter((f) => f.food_type === 'composite').length}** | Simples: **${foods.filter((f) => f.food_type === 'simple').length}**`,
);
lines.push('');

const out = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'docs',
  'SEED_REVIEW.md',
);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `${lines.join('\n')}\n`);
console.log(`Wrote ${out}`);
