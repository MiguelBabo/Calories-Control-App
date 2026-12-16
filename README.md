# Calories-Control-App

App familiar de controle de calorias. Contexto completo em [PLANNING.md](PLANNING.md), histórico em [CHANGELOG.md](CHANGELOG.md).

## Rodar localmente

```bash
npm install
npm run dev:back     # API em http://localhost:3333 (usa backend/.env)
npm run dev:front    # app em http://localhost:5173 (só mobile; abra no celular ou no modo responsivo)
```

- Front: copie `frontend/.env.example` para `frontend/.env` se a API estiver em outro endereço.
- Testes: `npm test` (backend, precisa do Docker: `npm run db:up`) e `npm run test:front`.
