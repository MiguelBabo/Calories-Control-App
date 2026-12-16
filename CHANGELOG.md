# Changelog

Registro de todas as mudanças do projeto, da mais recente para a mais antiga.
Formato: título, descrição, data e hora (America/Sao_Paulo).

---

## Cadastro volta a ser só por admin, com tela de usuários
**Data:** 2026-12-16 00:51

- **Decisão do usuário:** o cadastro aberto (entrada anterior) foi desfeito por causa do risco de qualquer pessoa com a URL criar conta e gastar a cota do Gemini. `POST /auth/register` e o modo "Criar conta" do login foram removidos (revert do commit `7874fe5`). Só admin cria contas.
- **Nova tela `/admin/usuarios`** (só admin; link em Perfil): formulário com nome, e-mail, senha e papel, botão **Gerar** (senha de 12 caracteres sem caracteres ambíguos, via `crypto.getRandomValues`) e lista dos usuários cadastrados. Depois de criar, mostra e-mail e senha para o admin repassar. Usa os endpoints que já existiam (`POST /users`, `GET /users`); nenhuma mudança no backend.
- **Testes:** +4 no front (bloqueia usuário comum, lista e cria, gera senha, e-mail repetido). Backend inalterado em relação ao commit anterior à abertura do cadastro.

---

## Cadastro aberto na tela de login
**Data:** 2026-12-16 00:47

- **Decisão do usuário:** qualquer pessoa pode criar a própria conta; não precisa ser admin. Antes o cadastro era fechado (só `POST /users` de admin).
- **Backend:** novo `POST /auth/register` (`name`, `email`, `password`; Zod; senha ≥ 8 e ≤ 72 bytes). O papel é **sempre `user`** (o schema não tem `role`, então um `role: admin` enviado é ignorado). Devolve `201` com token + usuário (entra direto). E-mail repetido → `409 EMAIL_TAKEN`. Rate limit por IP igual ao do login. `POST /users` (admin) continua existindo para criar admins.
- **Front:** a tela de login ganhou o modo "Criar conta" (nome, e-mail, senha) alternando com "Já tenho conta".
- **Risco aceito:** quem tiver a URL do app consegue criar conta e usar a cota do Gemini. Mitigações possíveis se precisar: código de convite, ou desligar o cadastro por variável de ambiente.
- **Testes:** +5 no backend (cria usuário e token funciona, role não escolhível, 409, validação, rate limit) e +2 no front (cadastro entra no app, e-mail repetido).

---

## Primeiro admin criado no Supabase
**Data:** 2026-12-16 00:41

- Rodado `npm run create-admin -w backend` (modo não interativo) contra o banco do `.env` (Supabase): usuário `admin@calories.app`, role `admin`. A senha foi gerada aleatoriamente, entregue só ao usuário e **não** registrada em lugar nenhum; fica apenas o hash bcrypt no banco.
- Não houve migration: é dado, não schema (regra 6). O hash é gerado pelo `authService.createUser`, o mesmo caminho do `POST /users`.

## Phase 8: mobile front (login, day, register a meal, admin curation)
**Data:** 2026-12-15 23:34

- **Protótipo no Figma aprovado** antes do código (6 telas mobile + paleta como variáveis). Decisões do usuário: só **mobile**, cards na confirmação, **histórico fica para o futuro**, simplificar ao máximo.
- **Stack** (`frontend/`, novo workspace): Vite + React 19, Tailwind 4 (paleta do protótipo como tokens), React Router, TanStack Query. O front fala **só com o backend** (`VITE_API_URL`, padrão `http://localhost:3333`); nenhum segredo no front. Token JWT em `localStorage` (simples; sessão expirada devolve ao login).
- **Telas:** Login; **Tela do dia** (navegação de data limitada a amanhã, total, refeições com subtotal, editar quantidade/remover, itens em espera com contagem regressiva ao vivo, "Tentar agora" e "Digitar calorias", aviso quando a IA está fora); **Registrar** (texto livre → `POST /meals/parse` → cards de confirmação: escolher o que você quis dizer, trocar o preparo, quantidade editável, selos de "aproximada"/"valor da IA", esperar a IA ou digitar calorias; total no rodapé; `POST /entries` envia **só ids e quantidades**, nunca calorias); **Perfil**; **Curadoria (admin)**: fila com abas, busca por nome/apelido, aprovar com um toque, editar (fonte do valor obrigatória ao mudar calorias, só os campos alterados são enviados), apelidos, tornar padrão, excluir com confirmação. A aba Curadoria só aparece para admin e a rota é protegida.
- **Lógica testável** separada das telas: `lib/draft.js` (rascunhos da confirmação, `canSave`, corpo do `POST /entries`, refeição sugerida pelo horário em São Paulo) e `lib/format.js` ("hoje" no fuso da família, datas, tempos de espera).
- Contrato conferido contra o backend real (banco de teste local, sem IA): formatos de `parse` (`food`, `preparations`, `quantity.value`, `warnings`) batem com o que o front usa.
- Testes do front: **26 passando** (Vitest + Testing Library, `fetch` simulado; a IA nunca é chamada): login, rotas protegidas, sessão expirada, dia, retry, edição de quantidade, fluxo parse → confirmar → salvar, bloqueio enquanto há item a confirmar, curadoria. Backend segue com 516. Lint e `vite build` passam.
- **Bugs achados pelos testes:** contagem regressiva podia mostrar 1 s a mais (relógio do cliente antes do `dataUpdatedAt`); refeição sugerida à meia-noite era "café da manhã" (agora "ceia" até as 5h).
- `npm install` do workspace falhou uma vez ("Cannot read properties of null"); resolvido declarando as dependências no `package.json` e rodando `npm install` na raiz. `npm audit` acusa 2 moderadas no `nodemon`/`minimatch` do backend (já existiam, só desenvolvimento).
- **Não verificado em navegador real** (só testes automatizados e build). Fora de escopo por decisão: histórico, desktop, trocar senha, "nenhum desses → perguntar à IA" (hoje vai para digitar calorias).

---

## Phase 7: admin food curation (`/admin/foods`)
**Data:** 2026-12-15 11:54

- **Só admin** (`requireAuth` + `requireRole('admin')` no router inteiro). Sem migration: `reviewed_by`, `reviewed_at` e `source = admin` já existiam desde a Fase 2.
- `GET /admin/foods`: fila de revisão (padrão `review=pending`, mais antigos primeiro), com `reviewed`/`all`, filtros `source`, `confidence`, `food_group`, busca `q` por nome **ou apelido** e paginação. Devolve `total` e `pending_total`. Busca que normaliza para vazio (`%%`) dá 400 em vez de listar tudo (bug achado pelo teste).
- `GET /admin/foods/:id`: alimento com campos de revisão e apelidos com id.
- `PATCH /admin/foods/:id`: nome, calorias, unidade, porção (rótulo e tamanho juntos ou os dois nulos), grupo, preparo, confiança, `is_common`. **Corrigir calorias exige `source_ref`** (a fonte do valor, regra 9); o valor passa a `source = admin` e o `source_ref` guarda a fonte, a data e o valor anterior. Qualquer edição fecha a revisão (`reviewed_by`/`reviewed_at`). Renomear um alimento avulso leva a base junto. Nome repetido dá 409; preparo repetido na base dá 409; **nome que é combinação dá 422** (regra 12, mesma trava dos outros caminhos).
- `POST /admin/foods/:id/approve` (fecha a revisão sem mudar valores), `POST /admin/foods/:id/make-default` (troca o padrão da base, sempre um só).
- `DELETE /admin/foods/:id`: o histórico sobrevive (`food_id` nulo + retrato); se era o padrão da base, outro preparo assume.
- Apelidos: `POST /admin/foods/:id/aliases` (409 se já é nome/apelido de alguém, 422 se for combinação) e `DELETE /admin/foods/:id/aliases/:aliasId` (só remove se o apelido é daquele alimento). O dicionário em memória do parser é invalidado a cada mudança de nome, apelido ou exclusão.
- Editar o alimento **não reescreve o histórico** (teste confere o retrato do lançamento).
- Docker Desktop estava fechado de novo; reabri e subi o banco de teste local.
- Testes: **516 passando** (25 novos: acesso, lista e filtros, edição, histórico, trava de combinação, conflitos, padrão, exclusão, apelidos). Não fiz teste de mutação desta vez.
- Fora de escopo: renomear uma base inteira de uma vez, mesclar duplicados e o "reportar valor estranho" do usuário comum.

---

## Migration `pending_entries_and_manual_foods` aplicada no Supabase
**Data:** 2026-12-15 11:46

- Aplicada a pedido do usuário (batch 6, `knex migrate:latest`). Verificado em leitura: `meal_entries` tem as colunas novas (`status`, `pending_text`, `next_attempt_at`, `attempts`, `wait_kind`, `wait_estimated`, `last_error`); 0 lançamentos. Sem migrations pendentes.
- O push da Fase 6 já estava feito (`origin/main` em `aecb9a1`); este registro vai em commit separado.
- Próximo passo do planejamento: Fase 7 (Admin: curadoria de alimentos).

---

## Phase 6: Gemini fallback (type the calories, or wait with a time estimate)
**Data:** 2026-12-07 12:30

- **Migration `create_meal_entries` aplicada no Supabase** a pedido (verificada em leitura: colunas, FKs `cascade`/`set null`, restrições, 0 linhas) e **push** das fases 3 a 5 (`origin/main` em `a7870ec`).
- **Disjuntor da IA** (`aiFoodService`): quando o Gemini pede para esperar, o app para de chamá-lo até o horário previsto, responde na hora e gasta zero cota com chamadas que falhariam. Um sucesso limpa o bloqueio; configuração errada e resposta inútil não bloqueiam. `GET /ai/status` expõe disponibilidade e previsão de volta.
- **Digitar as calorias:** `POST /foods/manual` cria o alimento (`source = manual`, `needs_review = true`, `confidence = low`, `created_by`). Mesmas travas do resto: recusa combinações, nunca sobrescreve (409), valida faixas e nome; o texto buscado vira apelido. Funciona sem IA.
- **Esperar:** em `POST /entries` um item pode ser `{ pending_text }`. Novos estados do lançamento (`ready`, `pending`, `needs_quantity`, `failed`) garantidos por restrições no banco. Só `ready` conta no total do dia; o dia traz `pending_count` e `complete`; cada item em espera traz `wait` com contagem regressiva ao vivo, tipo (`rate_limited`, `quota_exhausted`, `unavailable`, `queued`) e se o tempo é só estimativa. Sem tabela de fila: o estado vive no lançamento.
- **Worker** (`pendingEntryService` + timer em `server.js`, desligável por `PENDING_WORKER_INTERVAL_MS=0`): não faz nada com a IA bloqueada; no máximo 3 por rodada; lease com `FOR UPDATE SKIP LOCKED` (duas rodadas nunca pegam o mesmo lançamento); pedidos do mesmo alimento (singular/plural) viram **uma** consulta; respeita a quantidade digitada; combinação vira vários lançamentos; o que precisa da pessoa vira `failed`; falha transitória recua (30 s × 2ⁿ, teto 30 min) e desiste após 20 tentativas ou 48 h.
- **Resolver na mão:** `PATCH /entries/:id` com `food_id` resolve um item em espera aproveitando a quantidade digitada; `POST /entries/:id/retry` tenta de novo agora.
- **Migration `pending_entries_and_manual_foods`** (**ainda NÃO aplicada no Supabase**, aguardando ordem do usuário). Atenção à ordem de deploy: aplicar a migration **antes** de subir o código novo, senão o worker erra a cada rodada (nova regra 13 no CLAUDE.md).
- **Teste de mutação** (6 regras quebradas de propósito, baseline verde): disjuntor, lease, agrupamento, quantidade digitada, desistência e isolamento entre usuários, todas detectadas. A mutação do agrupamento **sobreviveu** na primeira rodada porque, quando a IA grava o alimento, o segundo lançamento já o acha no banco; o teste novo cobre o caso em que a IA **não grava** nada (não é alimento ou é combinação). Esse teste ainda revelou que "cadeira" e "cadeiras" viravam dois grupos e duas chamadas; o agrupamento agora usa a forma singular.
- Testes existentes adaptados a mudanças **intencionais**: após uma falha a IA fica bloqueada pelo tempo informado (o teste agora avança o relógio) e o dia ganhou `pending_count` e `complete`.
- Testes: **491 passando** (disjuntor, entrada manual, lançamentos em espera, worker, resolução manual, isolamento, restrições, timer do worker).

---

## Phase 5: the food diary (log meals, daily total per meal)
**Data:** 2026-12-07 11:47

- **Push feito** a pedido: `origin/main` em `20b5e8d` (fases 3 e 4). **Supabase verificado em modo leitura** depois que o usuário rodou migration e seed: 614 alimentos, nenhum sem base, 362 com preparo, 502 padrões para 502 bases.
- **Nova migration `create_meal_entries`** (**ainda não aplicada no Supabase**). Cada lançamento guarda um **retrato do alimento** (`food_name`, `base_unit`, `kcal_per_100`), então o histórico não muda se um admin corrigir o alimento e sobrevive à exclusão dele (`food_id` vira nulo). Restrições no banco para refeição, quantidade (0 < q ≤ 10.000), unidade e calorias.
- **Endpoints:** `POST /entries` (uma refeição inteira, 1 a 30 itens, tudo ou nada), `GET /entries?date=` (o dia: refeições na ordem do dia, subtotal de cada uma e total), `PATCH /entries/:id` (quantidade, refeição, dia, ou trocar o alimento/preparo) e `DELETE /entries/:id`. O que `POST /meals/parse` devolve é o que a tela confirma e envia para `POST /entries`.
- **As calorias são sempre calculadas no servidor**; qualquer `kcal` enviado pelo cliente é ignorado. Editar a quantidade mantém o retrato original; trocar o alimento tira um retrato novo e exige a quantidade se a unidade mudar (g ↔ ml).
- **Fuso horário:** "hoje" é o dia em `America/Sao_Paulo` (`APP_TIMEZONE`), não o do servidor (UTC). Às 23h30 em São Paulo o UTC já está no dia seguinte, e usar a data do servidor jogaria o jantar no dia errado. Datas viajam como texto `AAAA-MM-DD` (o driver `pg` agora devolve colunas `date` sem converter em `Date`, que deslocaria o dia). Aceita de 2020-01-01 até amanhã.
- **Isolamento:** cada pessoa só vê e altera os próprios lançamentos; os de outros respondem 404 sem revelar que existem.
- **Teste de mutação:** quebrei de propósito três regras para ver se os testes reclamam. Fuso ignorado: 7 testes falharam. Edição usando a caloria atual do alimento em vez do retrato: 3 falharam. Filtro de usuário removido: 3 falharam. (Uma quarta tentativa "sobreviveu" por erro meu no `sed`, que deixava a linha original vencer; refeita do jeito certo, foi detectada.) Código restaurado e verificado.
- O Docker Desktop estava fechado e o banco de teste caiu; reabri o aplicativo e subi o contêiner.
- Testes: **416 passando** (datas, criação, validação, dia agrupado, edição, exclusão, isolamento, histórico após excluir o alimento, fluxo parse → diário, restrições do banco).

---

## Phase 4: meal parser, base food + preparation, and "combinations are never stored"
**Data:** 2026-12-07 02:31

**Motivo (regra de negócio levantada pelo usuário):** guardar refeições montadas ("arroz com frango") faria o banco inchar com combinações e poluiria a busca de alimentos simples. Decisões do usuário: manter as **preparações inseparáveis** (pizza, hot-dog...), criar **`base_name` + `preparation`** e encaixar **quantidade** no mesmo parser. Erro meu reconhecido: o `lookup` da Fase 3 aceitava refeições e eu relatei o teste com "arroz com frango" como sucesso.

- **`POST /meals/parse {text}`**: separa a frase em itens, resolve cada um no banco, calcula quantidade e calorias, soma o total. Não salva a refeição (isso é da Fase 5).
- **Separador** (`mealSegmenter`): separadores fortes sempre dividem (`, ; . + & /`, quebra de linha, ` - `); "e/com/mais" são fracos e só dividem se o trecho inteiro não é um alimento conhecido (testa todas as formas de cortar e pontua pelo **número de palavras cobertas**, o que mantém "manteiga com sal" e "frango com pele" inteiros). Se nada é reconhecido a frase fica inteira para a IA decidir. Dicionário em memória de nomes e apelidos (sem SQL por trecho).
- **Quantidades** (`utils/quantity.js`): gramas, kg, ml, litro, colher de sopa/chá, xícara, copo, fatia, unidade, `2 ovos`, `meia banana`, `1 e meia`, `1/2`, `0,5 kg`, `arroz 200g`, plurais. Usa a porção do alimento quando a unidade bate; medidas genéricas são **aproximadas e sinalizadas**; sem quantidade vale 1 porção (sinalizado); sem porção, pede a quantidade em vez de chutar.
- **Migration `add_base_and_preparation_to_foods`**: `base_name`, `preparation`, `is_default`, com índice único (um padrão por base) e índice único (base, preparo). Derivadas dos nomes da TACO: **502 bases**, 362 linhas com preparo. Padrão por base: alimentos curados vencem; depois a ordem usual (carnes grelhado/assado/cozido, frutas cru, demais cozido/refogado). O seed faz **backfill** das linhas já existentes no Supabase sem tocar em linhas que já têm base (IA ou admin).
- **Contrato da IA**: `kind` = `primary` | `inseparable` | `combination` (+ `base_name`, `preparation`, `components`). `combination` devolve os componentes e **nada é gravado**. **Trava determinística**: se o nome gerado se separa em ≥ 2 alimentos conhecidos, é combinação. A IA recebe nomes de bases parecidas para reutilizar a grafia; um preparo que falta é gerado **dentro da base existente** (base e preparo forçados). Mesma base+preparo já existente reaproveita a linha.
- **`POST /foods/lookup`** recusa combinações com `422 LOOKS_LIKE_A_MEAL` (sem chamar a IA) e valida links/marcação antes da checagem de refeição.
- **Falha parcial**: se a IA cair, só aquele item vira `ai_unavailable` (com tempo de espera) e o resto é calculado.
- **Regra "erro de digitação"** refinada: uma palavra que **estende** uma palavra do nome por 2+ letras ("goiabada" = goiaba + "da") não é erro de digitação e vai para a IA. Achado no teste real.
- **Verificação real com o Gemini** (4 chamadas, banco de teste local): "arroz com frango" e "pão com ovo e café com leite" usaram **0 chamadas**; "romeu e julieta" foi classificado pela IA como **combinação** (queijo + goiabada) e nada foi gravado; "frango frito" gerou só o preparo que faltava na base "Frango, peito, sem pele" e a repetição já veio do banco; "quinoa" virou alimento primário com base própria. Limitação observada: "arroz com quinoa e frango frito" fez uma chamada a mais, porque o trecho "quinoa e frango frito" ficou junto e a IA o separou.
- Correções feitas pelos testes: "ovos" casava com "Macarrão, trigo, cru, com ovos" (agora as formas singular e plural competem e vence a de melhor casamento); componentes devolvidos pela IA passam pela mesma normalização do texto digitado.
- `docs/TACO_ANOMALIES.md` ganhou a seção de base e preparo; `CLAUDE.md` ganhou a regra 12.
- Testes: **351 passando** (quantidade, preparo, separador com todas as formas de digitar, dicionário, parser com Gemini falso, integridade de base/preparo/padrão, restrições e backfill do banco).
- **A migration e o backfill ainda NÃO foram aplicados no Supabase**, aguardando ordem do usuário.

---

## Phase 3: Gemini integration (lookup, validation, storage, failure handling)
**Data:** 2026-12-07 01:48

- **`POST /foods/lookup {query, force?}`**: banco primeiro; se não houver correspondência real, consulta o Gemini, **valida, grava e só então devolve** o alimento. `GET /foods/search` continua só no banco (autocomplete sem gastar cota).
- **Pesquisa na documentação oficial antes de codar** (as buscas web traziam informação contraditória): a API recomendada é a **Interactions API** (`generateContent` é "legada"); modelo **`gemini-3.5-flash-lite`** (Stable, free tier; o `gemini-2.5-flash` foi aposentado); os modelos Gemini 4 Carbon/Neon/Argon **não** têm free tier; `temperature`/`top_p`/`top_k` são ignorados no 3.6+ e passarão a dar erro, então não são enviados; a interação é armazenada por padrão, então enviamos `store: false`. Os limites numéricos do free tier **não estão publicados** nas docs, por isso nada é fixado no código.
- **Cliente (`services/gemini/`)**: erros classificados em `RATE_LIMITED`, `QUOTA_EXHAUSTED`, `UNAVAILABLE`, `BAD_CONFIG` e `INVALID_RESPONSE`; lê `RetryInfo.retryDelay` e `Retry-After`; cota diária informa o tempo até a meia-noite do Pacífico; retry (com jitter) só em 5xx/timeout e em limite por minuto de até 5 s; chave só em header e **censurada** das mensagens de erro.
- **Fallback do usuário:** `503 AI_UNAVAILABLE` traz `kind`, `retry_after_seconds`, `retry_at` e `estimated`, para a UI oferecer "aguardar X" (a entrada manual e a fila `pending` ficam para a Fase 6).
- **Regra "erro de digitação x alimento diferente"**: medi a similaridade real e vi que uma só medida não separa os casos ("bolo de cenoura" ~ "Cenoura crua" = 0,50; "fejao" = 0,44). Passou a valer: uma palavra com ≥ 0,4, ou várias com ≥ 0,6, é erro de digitação (candidatos do banco, sem IA); o resto vai para a IA. Defeito encontrado pelos testes: antes, "bolo de cenoura" devolvia bolo de chocolate.
- **Segurança da saída da IA:** resposta revalidada com Zod; faixas de energia, enum de grupos, nome sem links/marcação/caracteres de controle; líquido acima de 400 kcal/100 ml rejeitado; `confidence` limitada a `medium`; grava `source = ai`, `needs_review = true`, `source_ref` com modelo, data e consulta; no máximo 5 apelidos (mais o texto digitado, para a mesma busca nunca chamar a IA de novo).
- **Concorrência e cota compartilhada:** chamadas idênticas simultâneas compartilham uma só chamada; `INSERT ... ON CONFLICT` evita duplicata; limite de buscas com IA por usuário por minuto (`AI_LOOKUPS_PER_MINUTE`, padrão 6).
- **Config:** `GEMINI_API_KEY` (opcional; sem ela a busca com IA responde `AI_NOT_CONFIGURED`), `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, `GEMINI_TIMEOUT_MS`, `AI_LOOKUPS_PER_MINUTE`. `AppError` ganhou `details`; `FOOD_GROUPS` foi para `src/domain/`.
- **Verificação real (3 chamadas, só nomes de alimentos, banco de teste local, nunca o Supabase):** "bolo de cenoura" → IA em ~1,3 s; a repetição veio do banco em 11 ms sem nova chamada; "arroz com frango" → composto, 135 kcal/100 g; "cadeira de escritório" → `NOT_A_FOOD`. O servidor real também foi iniciado e respondeu `/health`, `/health/db` e 401 sem token. **O formato real de um erro 429 não pôde ser observado** (não dá para forçar a cota); o tratamento segue a convenção padrão das APIs Google (`RetryInfo`/`QuotaFailure`) e está coberto por testes com respostas simuladas.
- **Regras novas no [CLAUDE.md](CLAUDE.md):** push só com ordem explícita do usuário; regras de uso do Gemini.
- Testes: **149 passando** (cliente com 26 testes, 50 no fluxo completo com Gemini falso, validação rígida, dedupe, limite por usuário, falhas, concorrência).

---

## Load the full TACO table (591 foods) and sync it to Supabase
**Data:** 2026-12-07 01:28

- **Todos os alimentos da TACO com energia numérica foram carregados: 591** (+ as 23 estimativas aprovadas = **614** no banco). Os 200 comuns continuam curados à mão (nome amigável, porção típica, aliases) e agora marcados com `is_common = true`; os outros 414 entram com o nome oficial da TACO, **sem porção típica inventada** (o usuário digita a quantidade) e classificados automaticamente em grupo/unidade/tipo por palavras-chave.
- **Extrato oficial completo** em `backend/seeds/data/taco-4ed.json` (597 linhas, com kJ e macronutrientes para checagem). Categorias reextraídas corretamente (bateram com as contagens oficiais).
- **Desalinhamentos reportados em [docs/TACO_ANOMALIES.md](docs/TACO_ANOMALIES.md):** 6 itens sem energia na fonte (nº 450, 457, 458, 516, 517, 591) **não carregados**; 9 itens com energia divergente dos macronutrientes carregados com `needs_review = true`, `confidence = medium` (nº 114, 128, 220, 294, 474, 513, 514, 539, 540); 4 nomes com erro na fonte corrigidos (nº 274, 472, 474 e o 540, que a planilha oficial traz como "L" em vez de "Feijoada").
- **Conferência:** energia contra cópia de terceiros: 0 divergências. A comparação automática com o texto do PDF foi **descartada** (o `pdftotext` desloca valores quando o nome quebra de linha), então só houve conferência pontual no PDF (arroz tipo 1 e integral, banana prata, feijoada, azeite). Documentado.
- **Nova migration `add_is_common_to_foods`** (aplicada no Supabase, batch 3). **Busca:** alimentos comuns passam à frente dos itens crus/raros da TACO dentro do mesmo nível de relevância, e palavras de ligação ("de", "da"...) são ignoradas ("peito de frango grelhado" funciona).
- **Seed sincroniza metadados:** os 200 curados já estavam no Supabase (valores idênticos ao seed, nenhuma edição de admin), mas sem `is_common` e sem a sinalização de 4 itens. O seed agora alinha `is_common` e as flags de revisão de linhas ainda não tocadas por admin (`source` taco/estimate e `reviewed_at` nulo), **sem nunca reescrever valores calóricos**. Rodado no Supabase: 414 alimentos inseridos, 204 metadados sincronizados; a segunda execução é no-op.
- Estado final do Supabase: 614 alimentos (591 TACO + 23 estimativas), 200 comuns, 9 com `needs_review`, 372 aliases.
- Testes: 73 passando (todos os ids da TACO exatamente uma vez, itens sem energia fora do banco, flags, classificação, busca na tabela completa, sincronização de metadados e proteção de edição de admin).

---

## Revert pasta to 158 kcal/100 g and run the foods migration on Supabase
**Data:** 2026-12-07 01:12

- **Macarrão cozido volta para 158 kcal/100 g** (decisão do usuário): a TACO oficial não tem macarrão comum cozido, então o 111 sugerido na revisão externa não tinha base verificável, e 158 fica mais próximo de massa al dente. [docs/SEED_REVIEW.md](docs/SEED_REVIEW.md) e testes atualizados (59 passando).
- **Migration `20261207010000_create_foods` aplicada no Supabase** (batch 2). Verificado: tabelas `foods`, `food_aliases` e `users` existem, extensão `pg_trgm` ativa, `foods` com 0 linhas. **O seed ainda não foi rodado.**

---

## Apply external review to the 23 estimated foods and mark them approved
**Data:** 2026-12-07 01:06

Seguida a revisão feita pelo usuário (conferência das faixas de valores com o Gemini):
- **4 valores ajustados:** macarrão cozido 158 → **111**, salsicha 240 → **280**, hot-dog completo 240 → **270**, esfiha de carne 250 → **230** kcal/100 g. Os outros 19 foram confirmados sem alteração.
- **Todos os 23 tratados como aprovados:** `needs_review = false`, `confidence = medium` (TACO continua `high`) e `source` permanece `estimate`. O `source_ref` informa que são estimativas típicas fora da TACO, aprovadas em 2026-12-07 e **não conferidas em fonte primária**, para que nunca se passem por dado oficial.
- **Ponto de atenção registrado:** a revisão atribuiu 111 kcal/100 g para macarrão cozido "na TACO", mas a planilha oficial **não possui macarrão comum cozido** (só cru, instantâneo e ao molho bolonhesa). O valor 111 vale por decisão do usuário, com referência externa à TACO; massa al dente costuma ficar entre 150 e 160. Anotado em [docs/SEED_REVIEW.md](docs/SEED_REVIEW.md).
- [docs/SEED_REVIEW.md](docs/SEED_REVIEW.md) regenerado com a tabela de ajustes. Testes atualizados e novo teste para os valores aprovados: 59 passando.
- O seed continua **não aplicado** no Supabase (o usuário fará a migração).

---

## Phase 2: foods database, TACO-based seed (200 foods) and search endpoint
**Data:** 2026-12-07 00:51

- **Migration `foods` + `food_aliases`** (extensão `pg_trgm`, índices GIN, constraints de domínio). Ajustes ao rascunho: `kcal_per_100` + `base_unit` (g/ml), `serving_label` + `serving_size`, `source` ∈ `taco|estimate|ai|manual|admin`, `needs_review`. Documentado no [PLANNING.md](PLANNING.md).
- **Fonte dos dados:** planilha **oficial** da TACO 4ª ed. baixada do site do NEPA/UNICAMP e lida diretamente do XML (597/597 linhas). Conferida contra um espelho de terceiros do GitHub: 0 divergências nos valores numéricos, mas o espelho tinha perdido valores (ex.: azeite e óleos vinham como `NA`), por isso ele **não** é usado como fonte. Extrato versionado em `backend/seeds/data/taco-4ed.json` (591 alimentos com kcal numérico).
- **Seed de 200 alimentos** (`backend/seeds/data/foods.js`): **177 da TACO** (valor oficial) e **23 estimativas** para itens fora da TACO (pizza, hot-dog, salsicha, leite fluido, X-burger etc.), todas com `needs_review = true` e `confidence = low`. Cobre arroz, feijões, 20 cortes bovinos, aves, suínos, peixes, embutidos, pães, verduras, legumes, frutas, cafés, bebidas, lanches, pizzas e pratos preparados; 370 nomes alternativos (inclui inglês). Seed idempotente: nunca sobrescreve correção feita por admin.
- **Lista para revisão:** [docs/SEED_REVIEW.md](docs/SEED_REVIEW.md) (gerada por `npm run seed:review -w backend`). **O seed ainda NÃO foi aplicado no Supabase, aguardando revisão.**
- **`GET /foods/search?q=&limit=`** e **`GET /foods/:id`** (autenticados): busca ranqueada por nome e alias, sem acento/pontuação, em 4 níveis (exato, prefixo, todas as palavras começando palavras, fuzzy por trigrama que tolera erro de digitação). Quando nada é encontrado devolve lista vazia; o fallback com Gemini entra na Fase 3.
- `validate()` agora aceita `query` e `params` (resultado em `req.validated`, pois no Express 5 `req.query` é somente leitura).
- Testes: 58 passando (integridade do seed, idempotência, busca por acento/alias/typo/multi-palavra, injeção SQL, validações).
- Correção durante o desenvolvimento: casamento de palavras passou a ser por **início de palavra** (antes "oz" casava dentro de "arroz").

---

## Safety guard for tests and transparent bcrypt hash upgrade
**Data:** 2026-12-07 00:39

Correções após a configuração do Supabase:
- **Trava nos testes:** a suíte agora recusa rodar (`globalSetup` e `resetDatabase`) se o host de `DATABASE_URL` não for localhost/127.0.0.1. Motivo: os testes fazem `TRUNCATE` em `users`, e uma URL real do Supabase colocada no `.env.test` apagaria dados reais. Isso quase aconteceu: o `.env.test` tinha sido renomeado para `.env` e a versão com a URL real chegou a ficar no stage do Git (não foi commitada nem enviada). Arquivo restaurado a partir do commit e objeto removido do `.git`. Testes em `tests/safety.test.js`.
- **`.env` local corrigido** (chaves sem segredo): `NODE_ENV=development`, `PORT=3333`, `DATABASE_SSL=true`, `JWT_EXPIRES_IN=7d`, `BCRYPT_ROUNDS=12`. Haviam sido herdadas do `.env.test` (`PORT=0` faria o servidor subir em porta aleatória).
- **Upgrade transparente do hash:** o admin foi criado com `BCRYPT_ROUNDS=4` (custo fraco). Agora, no login bem-sucedido, se o custo do hash guardado for menor que `BCRYPT_ROUNDS`, a senha é re-hasheada com o custo configurado. Teste adicionado. Total: 32 testes.

---

## Phase 1: authentication (JWT + bcrypt, admin role, closed registration)
**Data:** 2026-12-07 00:10

Autenticação completa no backend:
- Migration `users` (uuid, name, email único, `password_hash`, `role` com CHECK `user|admin`, timestamps).
- `POST /auth/login` (rate limit de 10 tentativas/15 min por IP), `GET /auth/me`, `PATCH /auth/password`.
- `POST /users` e `GET /users` somente para `admin`. **Não existe cadastro público.**
- Senhas com bcrypt (`BCRYPT_ROUNDS`, padrão 12); limite de 72 bytes validado, pois o bcrypt trunca acima disso. Login compara com um hash falso quando o e-mail não existe, para não vazar a existência da conta pelo tempo de resposta.
- JWT HS256 com `sub` = id do usuário. O middleware recarrega o usuário do banco a cada requisição, então usuário removido ou rebaixado perde acesso imediatamente, sem esperar o token expirar. `alg: none` e segredo errado são rejeitados.
- Novas variáveis obrigatórias: `JWT_SECRET` (mín. 32 caracteres), `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS`. **O `.env` local precisa de `JWT_SECRET`** (comando para gerar no `.env.example`).
- Script `npm run create-admin -w backend` para criar o primeiro admin (senha digitada oculta; modo não interativo via variáveis `ADMIN_*`).
- Estrutura em camadas: repository, service, controller, routes, schemas Zod, middlewares `validate`, `requireAuth` e `requireRole`.
- Testes: 28 passando (login, tokens inválidos/expirados, permissões, troca de senha, rate limit, criação de usuários). `globalSetup` aplica as migrations no Postgres do Docker antes da suíte.
- Adicionado `.gitattributes` para normalizar quebras de linha (LF).

---

## Phase 0: monorepo, Express base, Knex and test infrastructure
**Data:** 2026-12-06 23:59

Setup inicial do backend:
- Monorepo com npm workspaces (por enquanto só `backend`; o `frontend` entra na Fase 8).
- Express 5 com helmet, cors e `express.json`; app criado por `createApp({ db, corsOrigin })` com dependências injetadas para facilitar testes.
- Variáveis de ambiente validadas com Zod em `src/config/env.js` (falha na inicialização se faltar algo). `.env.example` e `.env.test` versionados; `.env` real fica no `.gitignore`.
- Knex configurado (`knexfile.js`, pastas `migrations/` e `seeds/`), com SSL opcional para o Supabase.
- Rotas `GET /health` (liveness) e `GET /health/db` (readiness), mais handler de erros padronizado (Zod → 400, `AppError`, 404, 500).
- Postgres 16 em Docker (`docker-compose.yml`, porta 5433, dados em tmpfs) usado só nos testes de integração.
- Vitest + Supertest (3 testes passando), ESLint e Prettier, scripts `npm test`, `npm run lint`, `npm run db:up`, `npm run db:migrate:test`.

---

## Fix timezone used in changelog timestamps
**Data:** 2026-12-06 23:57

O `date` do Git Bash retorna UTC, o que gerou horários 3h adiantados nas duas primeiras entradas. Datas corrigidas e o [CLAUDE.md](CLAUDE.md) agora manda usar `Get-Date` do PowerShell (fuso local do Windows).

---

## Define project rules in CLAUDE.md
**Data:** 2026-12-06 23:51

Criado o [CLAUDE.md](CLAUDE.md) com as regras de trabalho: registro obrigatório de mudanças neste arquivo, commits em inglês, testes automatizados, front falando só com o backend, segredos apenas no backend, schema só via migrations Knex.

---

## Create project planning document
**Data:** 2026-12-06 23:51

Criado o [PLANNING.md](PLANNING.md) com visão geral, decisões (auth própria com JWT + bcrypt, cadastro fechado, Knex, monorepo npm, só calorias, alimentos compostos e refeições multi-item via IA, aliases multilíngues, role admin, fallback manual/espera do Gemini), modelo de dados, fluxos, plano do seed de 200 alimentos, opções de hospedagem do backend e fases de 0 a 9.

---
