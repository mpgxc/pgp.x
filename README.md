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

## Arquitetura

O navegador é o único lugar onde a chave privada existe. A API só conhece chaves públicas, verifica assinaturas
e guarda hashes de nonces e de tokens de sessão.

![Visão geral: navegador, API Elysia, PostgreSQL e o pacote protocol](docs/diagrams/visao-geral.svg)

### Módulos e dependências

![Módulos de apps/web, apps/api e packages/protocol](docs/diagrams/modulos.svg)

Regras: `accounts` declara a porta `ChallengeIssuer` e nunca importa `authentication`, que a implementa;
o pacote `protocol` não depende de nenhum app; o bundle principal do web não inclui OpenPGP.js.

### Jornadas

Lilás roda no navegador, verde é uma checagem da API e azul é o estado final.

![Jornada de cadastro e ativação](docs/diagrams/jornada-cadastro.svg)

![Jornada de login, inclusive importando o backup](docs/diagrams/jornada-login.svg)

![Jornada de sessão e logout](docs/diagrams/jornada-sessao.svg)

### Ciclo de vida da conta e da chave

![Estados da conta e da chave](docs/diagrams/ciclo-de-vida.svg)

### Defesas contra abuso

| Camada | Regra |
| --- | --- |
| Por IP | `POST /v1/accounts`, `/v1/auth/challenges` e `/v1/auth/verify`: 20 req/min (`RATE_LIMIT_PER_MINUTE`), 429 com `Retry-After` |
| Por conta | No máximo 5 challenges não expirados; os expirados são apagados a cada emissão |
| Sessões | Sessões expiradas ou revogadas da conta são apagadas a cada login |
| Cadastro | Contas pendentes expiram em 15 min |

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

### Deploy na Vercel (serviços)

O `vercel.json` publica o monorepo como **um projeto com dois serviços** no mesmo domínio:

| Serviço | Pasta | Público em | O que é |
| --- | --- | --- | --- |
| `api` | `apps/api` | `/v1/*` e `/health` | Elysia como função Bun (`src/vercel.ts`, sem `listen`) |
| `web` | `apps/web` | todo o resto | build do Vite na CDN, fallback para `index.html` e CSP rígida |

Como os dois serviços ficam na mesma origem, o cookie `SameSite=Strict` e a checagem CSRF continuam valendo.
Não há bindings: a SPA chama `/v1` pelo navegador, e a API não chama o web.

Antes do primeiro deploy, crie um Postgres gerenciado (por exemplo, Neon pelo Marketplace da Vercel) e defina
`DATABASE_URL` nas variáveis do projeto.

**Migrations no deploy.** O build do serviço `api` roda `bun run db:migrate:deploy` antes de publicar a função,
em **todo deploy, produção e preview**. Se uma migration falhar, ou se faltar `DATABASE_URL`, o build falha e a
versão anterior continua no ar.

Se o preview usar o mesmo banco da produção, a migration de um PR ainda não aprovado já chega à produção ao
abrir o PR. Para isolar, configure no ambiente Preview uma `DATABASE_URL` própria (por exemplo, a integração
do Neon cria um branch do banco por preview).

O executor é idempotente e usa um advisory lock, então deploys simultâneos não aplicam a mesma migration duas
vezes. As migrations precisam ser compatíveis com a versão anterior do código, que segue atendendo até o novo
deploy entrar no ar.

`APP_ORIGIN` é opcional: as URLs do deploy (preview, branch e produção) já são aceitas. Use-o só para um
domínio próprio. `TRUST_PROXY` é automático na Vercel.

O limite por IP é em memória, por instância da função: na Vercel ele é mais fraco que num servidor único.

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
