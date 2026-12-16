# CaloriesControlApp — Planejamento

> Documento vivo. Mudanças no planejamento também entram no [CHANGELOG.md](CHANGELOG.md).

## 1. Objetivo

App de uso **familiar (até 3 pessoas)** para registrar o que foi consumido no dia e mostrar o total de calorias (kcal).
Os usuários compartilham **uma única chave do Gemini** (free tier), que fica apenas no backend.

## 2. Decisões tomadas

| Tema | Decisão |
|---|---|
| Escopo | Somente calorias. Sem macros e sem meta diária no MVP |
| Grupo do alimento | Coluna `food_group` em `foods` (informativa, preparada para evolução futura) |
| Quantidade | O usuário informa a quantidade (g, ml ou unidades). A porção média é só sugestão |
| Alimentos compostos | Lanches, pizzas, hot-dogs etc. funcionam. A IA identifica o tipo e busca o valor energético |
| Refeição com vários itens | A IA separa o texto livre ("arroz, feijão, carne e salada") em itens, resolve cada um (DB primeiro) e soma |
| Idiomas | Um alimento é um só, independente do idioma. Nome canônico em pt-BR + tabela de aliases. A UI é traduzida pelo tradutor do navegador (i18n no app fica para depois) |
| Comunicação | Front fala **somente com o backend** (nunca direto com o Supabase) |
| Admin | Role `admin` pode corrigir alimentos com valores discrepantes |
| Auth | **JWT próprio + bcrypt** (ver 2.1) |
| Banco | PostgreSQL no Supabase, schema gerenciado por **Knex** (migrations + seeds) |
| Seed inicial | 200 alimentos mais consumidos pela classe média brasileira (ver 7) |
| Fallback do Gemini | (a) inserir kcal manualmente ou (b) aguardar com estimativa de tempo (ver 6) |
| Repositório | Monorepo, **npm** (workspaces) |
| Testes | Automatizados desde o início, Gemini sempre mockado |
| Commits | Em inglês |
| Hospedagem | Front: Vercel. Banco: Supabase. Backend: ver 8 |

### 2.1 Por que JWT próprio e não Supabase Auth

Com 3 usuários e o front falando só com o backend, auth própria fica mais simples:
- Tudo no mesmo schema, gerenciado pelo Knex (a role `admin` é só uma coluna).
- Não é preciso lidar com o schema `auth.users` do Supabase nem validar JWT de terceiros.
- Mantém o bcrypt, que já estava na stack.

Para uma chave compartilhada de IA, o **cadastro é fechado**: não existe rota pública de registro. O primeiro admin é criado por seed/script e os demais por convite do admin.
Se o escopo crescer (OAuth, recuperação de senha por e-mail), reavaliar o Supabase Auth.

## 3. Stack

- **Backend:** Node.js, Express, Knex + `pg`, Zod, bcrypt, jsonwebtoken, helmet, cors, express-rate-limit, dotenv, SDK do Gemini (validar o pacote atual em ai.google.dev), nodemon (dev).
- **Frontend:** React (Vite, JavaScript), Tailwind CSS, React Router, TanStack Query.
- **Testes:** Vitest (back e front), Supertest, Testing Library. Postgres local via Docker para testes de integração.

## 4. Estrutura do repositório

```
CaloriesControlApp/
├── package.json              # npm workspaces
├── CLAUDE.md                 # regras de trabalho do projeto
├── PLANNING.md
├── CHANGELOG.md
├── backend/
│   ├── knexfile.js
│   ├── migrations/
│   ├── seeds/
│   └── src/
│       ├── config/           # env validado com Zod
│       ├── routes/
│       ├── controllers/
│       ├── services/         # authService, foodService, mealParserService, geminiService
│       ├── repositories/
│       ├── middlewares/      # auth, requireRole, validate, rateLimit, errorHandler
│       ├── schemas/          # Zod
│       └── server.js
└── frontend/
    └── src/ (pages, components, hooks, services/api.js)
```

## 5. Modelo de dados (rascunho para as migrations Knex)

**users**: id (uuid), name, email (unique), password_hash, role (`user`|`admin`), created_at.

**foods** (global) — *implementado na Fase 2, com ajustes em relação ao rascunho inicial*:
- id, `name` (canônico, pt-BR), `name_normalized` (**unique**)
- `food_type`: `simple` | `composite`
- `food_group` (slug, ex.: `cereais_massas`, `carne_bovina`, `bebidas`, `lanches_fast_food`...)
- `kcal_per_100` (por 100 g ou por 100 ml) e `base_unit` (`g` | `ml`)
- `serving_label` + `serving_size` (medida caseira típica em g/ml, ex.: "concha" = 80). A quantidade na refeição é sempre guardada em g/ml; "unidades" são `n × serving_size`
- `source`: `taco` | `estimate` | `ai` | `manual` | `admin`, mais `source_ref` (ex.: "TACO 4ª ed., nº 3")
- `confidence` (`high`/`medium`/`low`), `needs_review` (fila do admin), `reviewed_by`, `reviewed_at`, timestamps
- Constraints no banco: valores de `food_type`/`base_unit`/`source`/`confidence`, `0 ≤ kcal ≤ 950`, `serving_size > 0`
- **Base + preparo (Fase 4):** `base_name` ("Frango, peito, sem pele"), `preparation` (`cru`, `cozido`, `grelhado`, `assado`, `frito`, `refogado`, `à milanesa` ou nulo) e `is_default` (o preparo que vale quando a pessoa digita só "frango"). O banco garante **no máximo um padrão por base** e **nenhum preparo repetido na mesma base**.

**food_aliases**: id, food_id → foods, `alias_normalized` (unique). Cobre "rice", "arroz", "arroz branco" etc.

**meal_entries** — *implementado na Fase 5, com ajustes em relação ao rascunho*:
- id, `user_id` → users (cascata), `food_id` → foods (**`ON DELETE SET NULL`**: o histórico sobrevive à exclusão do alimento)
- **Retrato (snapshot) do alimento no momento do registro:** `food_name`, `base_unit`, `kcal_per_100`. O histórico não muda se um admin corrigir o alimento depois.
- `quantity` (sempre em g ou ml, na unidade do alimento, de 0,1 a 10.000) e `kcal_total` (**sempre calculado no servidor**; o cliente nunca envia calorias)
- `meal_type` (`cafe_da_manha` | `almoco` | `lanche` | `jantar` | `ceia`), `consumed_on` (date), `raw_text` (o que a pessoa digitou), `position` (ordem dentro do pedido)
- `status` `ready`/`pending` ficam para a Fase 6 (fallback do Gemini)

**pending_lookups**: id, `query_normalized`, requested_by, status, `retry_after`, attempts, created_at (fila do fallback "aguardar").

Índices: `pg_trgm` GIN em `foods.name_normalized` e `food_aliases.alias_normalized`; `(user_id, consumed_on)` em `meal_entries`.

## 6. Fluxos

### 6.1 Busca de alimento simples/composto

```
q → normaliza → busca em foods/aliases (exato + similaridade)
   ├─ achou → retorna
   └─ não achou → Gemini (JSON estruturado) → Zod → sanity check
                   → INSERT ... ON CONFLICT (name_normalized) DO NOTHING → retorna
```

O Gemini devolve: `is_food`, `canonical_name`, `aliases[]`, `food_type`, `food_group`, `kcal_per_100g`, `unit_type`, `default_serving`.
Sanity check: rejeitar `is_food = false` e kcal fora de uma faixa plausível (ex.: 0 a 900 por 100 g).

#### 6.1.1 Estado implementado (Fase 3, 2026-12-07)

- **Endpoints:** `GET /foods/search?q=` (só banco, barato, para autocomplete) e **`POST /foods/lookup {query, force?}`** (banco primeiro; IA só quando necessário; grava a resposta e só então devolve).
- **Quando a IA é chamada:** só se o banco não tem correspondência real. Erro de digitação provável devolve candidatos do banco (`fuzzy: true`) sem gastar cota; `force: true` ("nenhum desses") pula o banco. Regra medida na tabela: uma palavra com similaridade ≥ 0,4, ou várias palavras com ≥ 0,6, é tratada como erro de digitação.
- **API usada:** Gemini **Interactions API** (`/v1beta/interactions`, a recomendada pela documentação; `generateContent` é considerada legada), modelo padrão **`gemini-3.5-flash-lite`** (Stable, com free tier), `store: false`, saída JSON estruturada, sem `temperature`/`top_p`/`top_k`.
- **Cota:** os números do free tier **não estão** na documentação (ficam no AI Studio) e mudam; por isso nenhum é fixado no código. A cota diária reseta à meia-noite do horário do Pacífico, por projeto. O app lê `RetryInfo`/`Retry-After` dos erros 429 e devolve `retry_after_seconds`/`retry_at`.
- **Privacidade:** no free tier o conteúdo enviado pode ser usado para melhorar produtos da Google; só o **nome do alimento** é enviado.
- **Proteções:** entrada sanitizada e enviada como dado dentro de um JSON; resposta revalidada com Zod (faixas, enum de grupos, nome sem links/marcação); `confidence` da IA limitada a `medium`; linha gravada com `source = ai` e `needs_review = true`; aliases (inclusive o texto digitado) gravados para que a mesma busca nunca chame a IA de novo; chamadas idênticas simultâneas compartilham uma só chamada; limite por usuário por minuto.
- **Falhas:** `503 AI_UNAVAILABLE` com `details.kind` (`rate_limited`, `quota_exhausted`, `unavailable`), tempo de espera e se é estimativa; `503 AI_NOT_CONFIGURED`; `503 AI_MISCONFIGURED`; `502 AI_BAD_RESPONSE`; `422 NOT_A_FOOD`. Entrada manual de calorias e fila "aguardar" ficam para a Fase 6.

### 6.2 Refeição com vários itens (texto livre)

```
"arroz, feijão, bife e salada" (+ quantidades opcionais)
   → 1 chamada ao Gemini só para separar em itens {nome, quantidade}
   → cada item passa pelo fluxo 6.1 (DB primeiro)
   → itens ainda desconhecidos são resolvidos em UMA chamada em lote
   → o usuário revisa e ajusta quantidades antes de confirmar → grava meal_entries
```

Objetivo: minimizar chamadas ao Gemini, para respeitar o limite do free tier.

#### 6.2.1 Estado implementado (Fase 4, 2026-12-07)

**Regra de negócio:** o banco guarda **alimentos isolados** (e seus preparos) e **preparações inseparáveis** (pizza, hot-dog, coxinha, bolo, moqueca: o usuário não as separa no prato). **Combinações de alimentos independentes nunca são gravadas** (arroz com frango, pão com ovo, café com leite): são sempre separadas.

`POST /meals/parse {text}` (não salva refeição; só analisa):
1. **Preparo do texto:** minúsculas, sem acento, números por extenso viram dígitos ("duas", "meia", "1 e meia", "1/2"), separadores fortes (`, ; . + & /` quebra de linha ` - `) viram divisão, vírgula decimal é preservada ("0,5 kg").
2. **Separação:** "e", "com", "mais" são separadores *fracos*. Testa todas as formas de cortar e escolhe a que cobre mais palavras de alimentos conhecidos (dicionário em memória de nomes e apelidos, sem SQL). Por isso "manteiga com sal" e "frango com pele" ficam inteiros e "arroz com frango" se divide. Se **nada** é reconhecido, a frase fica **inteira** e a IA decide se é um prato ou uma combinação.
3. **Quantidade por item:** `200g`, `0,5 kg`, `2 colheres de sopa`, `2 fatias`, `2 ovos`, `meia banana`... resolvida com a **porção do alimento** quando a unidade bate; medidas genéricas (colher, copo) são **aproximadas e sinalizadas**; sem quantidade vale 1 porção típica (sinalizado); sem porção e sem gramas, o item pede a quantidade (`needs_quantity`) em vez de chutar.
4. **Resolução:** nome/apelido exato > base única (ou única base com item curado) > ambíguo (a pessoa escolhe) > provável erro de digitação (a pessoa confirma) > desconhecido. O preparo pedido ("frango frito") escolhe a linha da base; sem preparo vale o padrão da base.
5. **IA só para o que falta, e só para um alimento por vez:** (a) alimento primário desconhecido; (b) **preparo que falta numa base existente** (gera só aquele preparo, forçando `base_name` e `preparation`). A IA classifica em `primary`, `inseparable` ou `combination`; `combination` devolve os componentes, que voltam ao passo 4, e **nada é gravado**. Trava determinística: se o nome gerado se separa em ≥ 2 alimentos conhecidos, é combinação. O modelo recebe os nomes de bases parecidas para reutilizar a grafia exata.
6. **Falha parcial:** se a IA cair, só aquele item fica `ai_unavailable` (com tempo de espera); o resto da refeição é calculado e o total indica `complete: false`.

`POST /foods/lookup` (um alimento só) agora recusa combinações com `422 LOOKS_LIKE_A_MEAL` e indica `/meals/parse`.

#### 6.2.2 Estado implementado (Fase 5, 2026-12-07): o diário

Fluxo da tela: `POST /meals/parse` → a pessoa confirma/ajusta (tipos `typo`/`ambiguous`, quantidades que faltam, trocar o preparo) → **`POST /entries`** grava.

| Rota | Função |
|---|---|
| `POST /entries` | Grava uma refeição inteira (1 a 30 itens `{food_id, quantity}` + `meal_type`, `consumed_on?`, `raw_text?`). Tudo ou nada. |
| `GET /entries?date=` | O dia: refeições na ordem do dia, subtotal de cada uma e `total_kcal`. |
| `PATCH /entries/:id` | Muda `quantity`, `meal_type`, `consumed_on` ou `food_id` (trocar o preparo). |
| `DELETE /entries/:id` | Remove e devolve o dia atualizado. |

Regras: cada pessoa só enxerga e altera **os próprios** lançamentos (404 para os de outros, sem revelar que existem); **"hoje" é o dia no fuso da família** (`APP_TIMEZONE`, padrão `America/Sao_Paulo`), porque o servidor roda em UTC e 23h30 em São Paulo já é "amanhã" lá; datas aceitas vão de 2020-01-01 até **amanhã**; editar a quantidade mantém o retrato original do alimento, enquanto **trocar o alimento** tira um retrato novo (e exige a quantidade se a unidade mudar de g para ml).

### 6.3 Fallback quando o Gemini falha ou estoura a cota

O usuário recebe duas opções:
1. **Inserir kcal manualmente** → grava o alimento com `source = manual`, que o admin pode revisar.
2. **Aguardar o Gemini** → cria um registro `pending` (em `pending_lookups` e `meal_entries`), e um job interno tenta de novo. A UI mostra a previsão de espera:
   - se o erro 429 trouxer o `retryDelay` (RetryInfo), usa esse valor;
   - se for cota diária, estima o tempo até o reset (validar na documentação do Gemini a regra vigente);
   - caso contrário, backoff exponencial com mensagem "tentando novamente em ~X min".
   - Quando resolve, o item vira `ready` e o total do dia é atualizado.

#### 6.3.1 Estado implementado (Fase 6, 2026-12-07)

**Disjuntor da IA.** Quando o Gemini pede para esperar (limite por minuto, cota diária ou queda), o app **para de chamá-lo** até o horário previsto: não gasta cota com chamadas que falhariam, responde na hora e dá uma previsão única e sempre atual. Um sucesso limpa o bloqueio. Erros de configuração ou resposta inútil não bloqueiam. `GET /ai/status` informa `{configured, available, kind, retry_after_seconds, retry_at, estimated}` para um aviso na tela.

**Opção 1: digitar as calorias.** `POST /foods/manual` cria o alimento (`source = manual`, `confidence = low`, `needs_review = true`, `created_by` = quem digitou). Passa pelas mesmas travas de tudo que entra no banco: recusa combinações (`LOOKS_LIKE_A_MEAL`), nunca sobrescreve (`409 FOOD_EXISTS`), valida nome e faixas. `for_query` (o que a pessoa estava buscando) vira apelido, então a próxima busca já acha de graça. Funciona sem IA configurada.

**Opção 2: esperar.** Em `POST /entries`, um item pode ser `{ pending_text }` (o `text` de um item que o `/meals/parse` marcou `ai_unavailable`). Ele vira um lançamento com estados:

| Estado | Significa | Conta no total? |
|---|---|---|
| `ready` | alimento + quantidade + calorias | sim |
| `pending` | espera a IA (o worker tenta de novo) | não |
| `needs_quantity` | achou o alimento, falta a quantidade | não |
| `failed` | o worker desistiu ou precisa da pessoa | não |

O dia traz `pending_count` e `complete`, e cada lançamento em espera traz `wait`: `state`, `kind`, `retry_after_seconds` (contagem regressiva ao vivo), `estimated` (se o tempo é só um palpite), `attempts`, `last_error`. O estado vive no próprio lançamento (sem tabela de fila): se duas pessoas esperam o mesmo alimento, o segundo já o acha no banco.

**Worker** (a cada 30 s, desligável): não faz nada enquanto a IA está bloqueada; pega no máximo 3 lançamentos por rodada; **um lançamento "emprestado" por vez** (lease com `FOR UPDATE SKIP LOCKED`), então duas rodadas nunca pegam o mesmo; agrupa pedidos do mesmo alimento (singular e plural juntos) em **uma** consulta; respeita a quantidade que a pessoa digitou ("200g de quinoa"); uma combinação vira vários lançamentos; o que precisa da pessoa (não é alimento, provável erro de digitação) vira `failed`; falha transitória recua (30 s × 2ⁿ, até 30 min) e desiste após 20 tentativas ou 48 h.

Resolver na mão: `PATCH /entries/:id` com `food_id` (por exemplo o alimento digitado) resolve um lançamento em espera aproveitando a quantidade digitada; `POST /entries/:id/retry` tenta de novo agora (inclusive depois de `failed`).

### 6.4 Curadoria (admin)

- Admin lista e edita alimentos (kcal, grupo, porção, aliases) e pode marcar como revisado.
- Alterar um alimento **não reescreve o histórico** (`kcal_total` é snapshot).
- **Implementado na Fase 7 (2026-12-15):** `/admin/foods` (só admin): fila de revisão com filtros e busca por nome/apelido, edição (corrigir calorias exige a fonte e vira `source = admin`), aprovar, trocar o padrão da base, excluir (histórico preservado) e gerir apelidos. Nome/apelido que seja combinação é recusado (422).
- Usuário comum pode "reportar valor estranho" (fase posterior).

### 6.5 Segurança da integração com IA

- A chave do Gemini existe só no `.env` do backend, nunca no front nem no repositório.
- O texto do usuário é tratado como dado (tamanho máximo, sem seguir instruções embutidas).
- Rate limit por usuário nas rotas que chamam IA.
- Enviar ao Gemini apenas o nome do alimento, sem dados pessoais (no free tier o Google pode usar os prompts).

## 7. Seed dos 200 alimentos

- **Fonte primária:** Tabela TACO (UNICAMP, 4ª edição), conferida item a item. O que não existir na TACO (lanches, pizza, hot-dog, industrializados, bebidas de marca) vem de rótulos/fontes oficiais, com `source` e observação registrados.
- **Cobertura obrigatória:** arroz e variações, feijões, carnes por tipo e corte (bovina, suína, frango, peixes), embutidos, pães, ovos, laticínios, verduras, legumes, frutas, massas, tubérculos, cafés, bebidas, lanches, pizzas, hot-dogs e itens rotineiros do café da manhã.
- **Porção média:** definida para cada item, com descrição (ex.: "1 concha = 100 g").
- **Entrega:** script `seeds/` do Knex lendo um JSON versionado. Antes de aplicar, a lista é apresentada ao usuário para revisão, já que os valores são dado de saúde.
- **Atualização (2026-12-07):** o seed passou a carregar **toda a TACO** (591 itens com energia) + 23 estimativas = 614. Os 200 curados têm `is_common = true` e rankeiam primeiro na busca. Desalinhamentos da fonte estão em `docs/TACO_ANOMALIES.md`.
- Valores que não tenham fonte verificável ficam marcados como `estimate` e entram na fila de revisão do admin.

## 8. Hospedagem do backend

| Opção | Prós | Contras |
|---|---|---|
| **Render** (Web Service) | Deploy direto do GitHub, simples, tem free tier | No free tier a instância "dorme" após ~15 min sem uso, com cold start de dezenas de segundos |
| **Railway** | Sem sleep, deploy simples | Pago por uso (plano de entrada na casa de poucos dólares/mês) |
| Fly.io | Controle, perto do Brasil (região GRU) | Mais configuração |

**Recomendação:** começar no **Render free** para validar. Se o cold start incomodar, que é o ponto de "velocidade de resposta" que você mencionou, subir para o plano pago do Render ou migrar para o Railway. As condições de preço e free tier mudam, então confirme nas páginas oficiais antes de decidir.

Conexão com o Supabase: usar a connection string do **pooler** (Supavisor) no backend. Atenção ao fato de que o free tier do Supabase pausa o projeto após inatividade prolongada.

## 9. Fases

| Fase | Entrega |
|---|---|
| **0. Setup** | Monorepo npm, Express base, Knex + conexão Supabase, env com Zod, nodemon, ESLint/Prettier, Vitest + Supertest, Postgres de teste |
| **1. Auth** | Migration `users`, login com bcrypt + JWT, `requireRole`, criação do admin por script, testes |
| **2. Foods + seed** | Migrations `foods`/`food_aliases`, busca com `pg_trgm`, seed dos 200 alimentos, testes de busca |
| **3. Gemini** | `geminiService` (mockado nos testes), fluxo 6.1, validação Zod, sanity check, tratamento de erro/cota |
| **4. Refeições compostas** | `mealParserService` (6.2), soma, revisão de quantidades |
| **5. Entries + dia** | CRUD de consumo, total diário, por refeição |
| **6. Fallback** | Entrada manual + fila `pending` com previsão de espera (6.3) |
| **7. Admin** | Rotas e tela de curadoria de alimentos |
| **8. Front** *(feita, só mobile; histórico e busca avulsa com autocomplete ficam para depois)* | Login, tela do dia, registrar refeição com confirmação em cards, tela admin |
| **9. Deploy** | Front na Vercel, back no Render/Railway, variáveis de ambiente, CORS, smoke tests |
| **Futuro** | Meta diária, histórico semanal/mensal, gráficos, macros, i18n no app, reporte de valor estranho |

## 10. Qualidade e fluxo de trabalho

- Testes rodam a cada mudança relevante. Integração com Postgres local (Docker), Gemini mockado.
- Commits em inglês, no formato `tipo: descrição curta` (ex.: `feat: add food search endpoint`).
- Toda mudança no projeto é registrada no [CHANGELOG.md](CHANGELOG.md) (regra no [CLAUDE.md](CLAUDE.md)).
- Nenhuma credencial no repositório: `.env` no `.gitignore` e `.env.example` versionado.

## 11. Pontos em aberto

1. Aprovar a lista dos 200 alimentos antes de aplicar o seed.
2. Definir o provedor final do backend (Render free vs. pago vs. Railway).
3. Inicializar o repositório Git e escolher onde hospedar (GitHub?).
4. Confirmar o modelo e as cotas do Gemini free tier vigentes no momento da Fase 3.
