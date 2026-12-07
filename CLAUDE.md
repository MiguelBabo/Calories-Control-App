# CaloriesControlApp

App familiar (até 3 pessoas) de controle de calorias. Veja o contexto completo em [PLANNING.md](PLANNING.md).

## Stack

Node.js + Express (JavaScript), Knex + PostgreSQL (Supabase), Zod, bcrypt, JWT, Gemini API (free tier), React + Vite + Tailwind. Monorepo com npm workspaces (`backend/`, `frontend/`).

## Regras de trabalho

1. **Registro de mudanças (obrigatório):** a cada mudança no projeto (código, migration, config, documentação, decisão de planejamento), adicione uma entrada no topo de [CHANGELOG.md](CHANGELOG.md) com:
   - **título** da mudança
   - **descrição** do que foi feito e por quê
   - **data e hora** da modificação (fuso America/Sao_Paulo, formato `AAAA-MM-DD HH:MM`; obtenha a hora real com `Get-Date -Format 'yyyy-MM-dd HH:mm'` no PowerShell, que usa o fuso local do Windows; o `date` do Git Bash retorna UTC, não use)
2. **Commits em inglês**, formato `tipo: descrição curta` (feat, fix, chore, docs, test, refactor).
3. **Testes automatizados** acompanham cada funcionalidade. Gemini sempre mockado nos testes.
4. **Front fala só com o backend.** Nunca acesso direto ao Supabase pelo front.
5. **Chave do Gemini e demais segredos** ficam só no `.env` do backend. Nunca no repositório, no front ou em logs.
6. **Schema do banco só via migrations Knex.** Nada de alterar tabela na mão no Supabase.
7. Siga Zod para validação de entrada em todas as rotas.
8. Não aplicar seed de alimentos nem fazer deploy sem confirmação do usuário.
9. Valores calóricos são dado de saúde: nunca inventar. Use fonte (TACO etc.) ou marque como `estimate`.
10. **Git: nunca dar `push` sem a ordem explícita do usuário.** Commits locais podem ser feitos, mas cada push exige um pedido novo ("pode dar o push"); a autorização de um push não vale para os seguintes.
11. **Gemini:** os testes automatizados usam sempre um Gemini falso (`tests/helpers/fakeGemini.js`). Chamadas reais só em verificações manuais, poucas por vez (a cota gratuita é compartilhada pela família) e enviando somente nomes de alimentos. A chave nunca é impressa, logada ou colocada na URL. Valores vindos da IA entram como `source = ai`, `needs_review = true` e `confidence` no máximo `medium`.
13. **Ordem de deploy: migrations primeiro.** Aplique no Supabase as migrations novas ANTES de subir o código que depende delas (o worker consulta colunas novas; sem a migration ele erra a cada rodada). Migration em ambiente real só com ordem do usuário.
12. **Combinações nunca entram no banco.** Só alimentos isolados (com `base_name` + `preparation`) e preparações inseparáveis (pizza, hot-dog, bolo). "Arroz com frango" é sempre separado em itens pelo `POST /meals/parse`. Qualquer caminho que grave um alimento vindo da IA precisa passar pela trava de combinação.
