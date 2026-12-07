# Changelog

Registro de todas as mudanças do projeto, da mais recente para a mais antiga.
Formato: título, descrição, data e hora (America/Sao_Paulo).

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
