# Backend

**Stack decidido:** [NestJS](https://nestjs.com/) (Node.js + TypeScript), organizado con **Clean Architecture** (capas *domain*, *application*, *infrastructure*, *presentation*). Base de datos: [Supabase](https://supabase.com/).

Ver el detalle y la justificación en [`docs/03-arquitectura/documento-arquitectura.md`](../docs/03-arquitectura/documento-arquitectura.md).

## Cómo correrlo

```powershell
npm install
copy .env.example .env   # completar las variables de Supabase
npm run start:dev        # http://localhost:3000
npm test                 # unitarias
npm run test:e2e         # endpoints (no tocan Supabase)
```

Proyecto Nest 12 (ESM, Vitest, oxlint). Estructura por módulo en `src/<modulo>/{domain,application,infrastructure,presentation}`; el primero es `src/auth` (HU01).

**Autenticación y roles:** toda ruta exige un JWT de Supabase salvo las marcadas con `@Public()`; `@Roles('admin')` restringe por rol y `@CurrentUser()` entrega `{ id, email, role }`. Detalle, variables y problemas frecuentes en [`specs/HU01-auth/README.md`](../specs/HU01-auth/README.md).
