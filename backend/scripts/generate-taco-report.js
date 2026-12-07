// Generates docs/TACO_ANOMALIES.md: everything in the TACO load that could NOT be aligned or that
// deserves a human check.   usage: npm run taco:report -w backend
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFoodRows } from '../seeds/lib/buildFoodRows.js';

const { foods, report } = buildFoodRows();
const tacoRows = foods.filter((f) => f.source === 'taco');
const nameInDb = (id) =>
  foods.find((f) => f.source === 'taco' && f.source_ref.includes(`nº ${id}:`));

const lines = [];
const out = (...l) => lines.push(...l);

out('# Relatório de desalinhamentos da TACO', '');
out(
  '> Gerado por `npm run taco:report -w backend`. **Não edite à mão**: altere os dados em `backend/seeds/` e gere de novo.',
  '',
);
out('## Resumo', '');
out(
  `- A TACO oficial tem **597** alimentos. **${tacoRows.length}** estão no banco (todos os que têm valor numérico de energia).`,
  `- **${report.missingEnergy.length}** não puderam ser carregados: a fonte não traz energia (seção 1).`,
  `- **${report.energyMismatch.length}** foram carregados mas ficaram com \`needs_review = true\`: a energia publicada diverge dos macronutrientes do próprio item (seção 2).`,
  `- **${report.renamed.length}** nomes tinham erro de digitação ou formatação na fonte (seção 3).`,
  `- **${report.autoClassified.length}** alimentos foram classificados automaticamente em grupo/unidade/tipo por palavras-chave (seção 4).`,
  '',
);

// ── 1. Not loaded ──────────────────────────────────────────────────────────
out('## 1. Não carregados: sem valor de energia na TACO', '');
out(
  'A planilha oficial traz `*` ou `NA` no lugar da energia. Não inventei valor: esses itens **não estão no banco**.',
  '',
);
out(
  '| Nº | Alimento | Categoria | Valor na fonte | O que existe no banco hoje |',
  '|---:|---|---|---|---|',
);
const alternatives = {
  450: 'Há "Iogurte sabor morango" (TACO nº 451) e "Iogurte sabor pêssego" (nº 452).',
  457: 'Há "Leite desnatado" = 35 kcal/100 ml (estimativa aprovada, não TACO).',
  458: 'Há "Leite integral" = 61 kcal/100 ml (estimativa aprovada, não TACO).',
  516: 'Nada. Sal não tem calorias; a TACO traz NA, não 0.',
  517: 'Nada. Sal não tem calorias; a TACO traz NA, não 0.',
  591: 'Há "Coco cru" (TACO nº 590). Coco verde (água/polpa) não tem valor na TACO.',
};
for (const t of report.missingEnergy) {
  out(`| ${t.id} | ${t.name} | ${t.category} | \`${t.kcalRaw}\` | ${alternatives[t.id] ?? '-'} |`);
}
out('');
out(
  'Você precisa pesquisar o valor correto (TBCA/rótulo) para esses 6. Quando tiver, é só me passar ou cadastrar pelo admin.',
  '',
);

// ── 2. Energy mismatch ────────────────────────────────────────────────────
out('## 2. Carregados, mas sinalizados para revisão (`needs_review = true`)', '');
out(
  'Critério: comparei a energia publicada com a calculada pelos macronutrientes do mesmo item (Atwater: 4 kcal/g de proteína e carboidrato, 9 kcal/g de gordura). Sinalizei quando a diferença passa de 15 kcal **e** de 15%. O kJ publicado é coerente com a kcal em todos os itens (0 divergências).',
  '',
);
out(
  '| Nº | Alimento | kcal na TACO | kcal pelos macros | Diferença | Comentário |',
  '|---:|---|---:|---:|---:|---|',
);
const comments = {
  474: 'Hipótese: a TACO não tem coluna de álcool (7 kcal/g), que explicaria a diferença para mais. Não verificado.',
  220: 'No banco o item aparece como "Limão tahiti" (alimento comum). Sem explicação óbvia.',
  540: 'No banco aparece como "Feijoada" (alimento comum). Sem explicação óbvia.',
};
for (const t of report.energyMismatch) {
  const diff = t.kcal - t.atwater;
  out(
    `| ${t.id} | ${t.name} | ${t.kcal} | ${t.atwater} | ${diff > 0 ? '+' : ''}${diff} | ${comments[t.id] ?? 'Sem explicação óbvia: conferir na TACO/TBCA.'} |`,
  );
}
out('');
out(
  'Observação: a divergência **não prova** que a TACO está errada (os fatores de conversão que ela usa podem ser outros). Por isso o valor da TACO foi mantido, apenas marcado com `needs_review` e `confidence = medium`.',
  '',
);

// ── 3. Renamed ────────────────────────────────────────────────────────────
out('## 3. Erros de digitação ou formatação na fonte', '');
out('| Nº | Nome na planilha oficial | Nome no banco | Tratamento |', '|---:|---|---|---|');
for (const t of report.renamed) {
  out(
    `| ${t.id} | ${t.originalName} | ${nameInDb(t.id)?.name ?? t.name} | ${t.nameNotes.join(' ')} |`,
  );
}
out('');
out(
  'Os números `1` e `2` que a planilha colocou no fim de "Cana, aguardente" e "Cerveja, pilsen" parecem notas de rodapé; **não verifiquei o que elas dizem**.',
  '',
);

// ── 4. Auto-classification ────────────────────────────────────────────────
out('## 4. Classificação automática (grupo, unidade e tipo)', '');
const rest = report.autoClassified;
out(
  `${rest.length} alimentos fora da lista curada foram classificados por palavras-chave do nome e da categoria da TACO. É aproximado: um admin pode corrigir o grupo depois. Estes itens **não têm porção típica** (o usuário digita a quantidade) e \`is_common = false\`.`,
  '',
);
out(
  `- Unidade **ml**: ${rest.filter((r) => r.unit === 'ml').length} itens (bebidas, sucos, leites fluidos). A TACO dá energia por 100 g; tratei 1 ml ≈ 1 g.`,
  `- Tipo **composto**: ${rest.filter((r) => r.type === 'composite').length} itens (categoria "Alimentos preparados", pastel, quibe, milanesa etc.).`,
  '',
);
const byGroup = new Map();
for (const r of rest) byGroup.set(r.group, [...(byGroup.get(r.group) ?? []), r]);
for (const [group, items] of [...byGroup.entries()].sort()) {
  out(`<details><summary><strong>${group}</strong> (${items.length})</summary>`, '');
  for (const r of items) {
    const tags = [r.unit === 'ml' ? 'ml' : null, r.type === 'composite' ? 'composto' : null]
      .filter(Boolean)
      .join(', ');
    out(`- nº ${r.id}: ${r.name}${tags ? ` *(${tags})*` : ''}`);
  }
  out('', '</details>', '');
}

// ── 5. Base food + preparation ───────────────────────────────────────────
out('## 5. Base do alimento e preparo (derivados do nome)', '');
const bases = new Map();
for (const f of foods) bases.set(f.base_name, [...(bases.get(f.base_name) ?? []), f]);
const multi = [...bases.entries()].filter(([, members]) => members.length > 1);
out(
  `Cada alimento foi organizado como **base** + **preparo**, lendo a última parte do nome da TACO (cru, cozido, grelhado, frito, assado, refogado, à milanesa). Resultado: **${bases.size}** bases, **${foods.filter((f) => f.preparation).length}** linhas com preparo e **${foods.filter((f) => !f.preparation).length}** sem preparo no nome. Cada base tem exatamente um preparo **padrão** (o que vale quando a pessoa digita só "frango"): os alimentos curados vencem; sem curado, vale a ordem usual (carnes: grelhado, assado, cozido...; frutas: cru; demais: cozido, refogado...).`,
  '',
);
out(
  `<details><summary><strong>Bases com mais de um preparo (${multi.length})</strong>: o asterisco marca o padrão</summary>`,
  '',
);
for (const [name, members] of multi) {
  out(
    `- ${name}: ${members.map((m) => `${m.is_default ? '*' : ''}${m.preparation ?? 'sem preparo'}`).join(', ')}`,
  );
}
out('', '</details>', '');

// ── 6. Method ─────────────────────────────────────────────────────────────
out('## 6. Como os dados foram conferidos (e o que NÃO foi)', '');
out(
  '- **Fonte:** planilha oficial da TACO 4ª ed. baixada do site do NEPA/UNICAMP e lida direto do arquivo.',
  '- **Conferido:** energia de todos os itens numéricos contra uma cópia de terceiros no GitHub: **0 divergências**. Conferências pontuais no PDF oficial bateram para arroz tipo 1 (128), arroz integral (124), banana prata (98), feijoada (117) e azeite de oliva (884); os demais itens não foram conferidos no PDF.',
  '- **NÃO foi possível** conferir todos os itens contra o PDF automaticamente: o texto extraído do PDF quebra nomes longos em duas linhas e desloca os valores, então a comparação automática não é confiável e foi descartada. Não a conte como validação.',
  '- A cópia de terceiros tinha perdido valores (azeite e óleos como `NA`), por isso a planilha oficial é a fonte, e a cópia só serve de conferência.',
  '',
);

const out2 = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'docs',
  'TACO_ANOMALIES.md',
);
fs.mkdirSync(path.dirname(out2), { recursive: true });
fs.writeFileSync(out2, `${lines.join('\n')}\n`);
console.log(`Wrote ${out2}`);
