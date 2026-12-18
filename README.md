# OpenSocial

POC de rede social com identidade criptográfica controlada pelo usuário: chaves OpenPGP geradas no navegador,
login por challenge-response assinado, publicações assinadas e mensagens privadas criptografadas no cliente.

A chave privada nunca sai do navegador. O backend registra chaves públicas, autentica por prova de posse e
verifica assinaturas.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Runtime e monorepo | Bun 1.4 (workspaces) |
| API | Elysia, `Bun.sql` (PostgreSQL), SQL explícito, migrations em `.sql` |
| Frontend | React 19 + Vite, SPA com wouter, Tailwind CSS 4 + componentes shadcn/ui |
| Criptografia | OpenPGP.js 6 nos dois lados, código compartilhado em `packages/protocol` |
| Banco | PostgreSQL 16 |
| Testes | `bun test` (unidade e integração com Postgres real) + GnuPG nos vetores de interoperabilidade |

Detalhes e decisões: [docs/architecture.md](docs/architecture.md).

## Estrutura

```
apps/
  api/        API Elysia (monólito modular)
  web/        SPA React
packages/
  protocol/   envelopes, serialização canônica, política de chaves e contratos HTTP compartilhados
docs/         arquitetura e protocolo
```

## Rodando localmente

Pré-requisitos: Bun 1.4+ e PostgreSQL 16 (ou Docker).

```bash
bun install
```

Crie o `.env` na raiz e defina `POSTGRES_PASSWORD` (ele nunca é versionado; API, testes e Docker Compose leem dele):

```bash
cp .env.example .env
```

```bash
perl -pi -e "s/^POSTGRES_PASSWORD=\$/POSTGRES_PASSWORD=$(openssl rand -hex 16)/" .env
```

```bash
docker compose up -d postgres
```

```bash
bun run db:migrate
```

Em dois terminais:

```bash
bun run dev:api
```

```bash
bun run dev:web
```

Abra http://localhost:5173. Em desenvolvimento o Vite faz proxy de `/v1` para a API, mantendo tudo na mesma origem.

### Produção (uma origem só)

```bash
bun run build
```

```bash
DATABASE_URL=postgres://... APP_ORIGIN=https://seu-dominio bun run start
```

A API serve o build da SPA com CSP rígida e o cookie de sessão `__Host-os_session` (Secure, HttpOnly, SameSite=Strict).

## Testes

```bash
bun run test
```

```bash
bun run typecheck
```

Os testes da API usam o banco de `TEST_DATABASE_URL` (`opensocial_test`) e recriam o schema a cada execução.
Na CI, o Postgres descartável usa autenticação `trust`, sem senha versionada.
O teste de interoperabilidade verifica os vetores com `gpg` quando disponível (obrigatório na CI).
