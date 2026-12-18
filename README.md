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

### Visão geral

O navegador é o único lugar onde a chave privada existe. A API só conhece chaves públicas, verifica assinaturas
e guarda hashes de nonces e de tokens de sessão.

```mermaid
flowchart LR
  subgraph Browser["Navegador (SPA React)"]
    direction TB
    UI["Páginas<br/>onboarding · authentication<br/>identity · accounts"]
    CRYPTO["Chunk de criptografia<br/>(carregado sob demanda)<br/>OpenPGP.js"]
    KS[("IndexedDB<br/>chave privada<br/>criptografada")]
    UI -->|"import() dinâmico"| CRYPTO
    CRYPTO <--> KS
  end

  subgraph API["API Elysia (monólito modular)"]
    direction TB
    GUARD["onRequest<br/>CSRF · rate limit por IP<br/>cabeçalhos de segurança"]
    ACC["accounts<br/>cadastro · perfil público"]
    AUTH["authentication<br/>challenge · verify · sessão"]
    IDN["identity<br/>chaves · eventos"]
    STATIC["static<br/>serve o build da SPA (produção)"]
    GUARD --> ACC & AUTH
    ACC --> IDN
    AUTH --> IDN
  end

  PG[("PostgreSQL 16")]
  PROTO["packages/protocol<br/>JSON canônico · envelopes<br/>política de chaves · DTOs"]

  Browser -- "HTTPS /v1 (mesma origem)<br/>cookie HttpOnly" --> GUARD
  STATIC -. "index.html + assets" .-> Browser
  ACC & AUTH & IDN --> PG
  PROTO -. "importado pelos dois lados" .-> Browser
  PROTO -.-> API
```

### Módulos e dependências

```mermaid
flowchart TB
  subgraph web["apps/web"]
    W_FEAT["features/*<br/>uma pasta por jornada"]
    W_APP["app/<br/>session · layout · rotas"]
    W_CRYPTO["crypto/<br/>identity · keystore"]
    W_LIB["lib/api.ts<br/>cliente HTTP tipado"]
    W_FEAT --> W_APP & W_CRYPTO & W_LIB
  end

  subgraph api["apps/api"]
    A_APP["app.ts<br/>composição + hooks globais"]
    A_ACC["modules/accounts<br/>routes · service · repository · policy"]
    A_AUTH["modules/authentication<br/>routes · service · repository · session-cookie"]
    A_IDN["modules/identity<br/>repository · views"]
    A_SH["shared/<br/>database · http · errors · crypto<br/>clock · rate-limit · static"]
    A_APP --> A_ACC & A_AUTH
    A_AUTH -->|"implementa a porta ChallengeIssuer"| A_ACC
    A_ACC & A_AUTH --> A_IDN
    A_ACC & A_AUTH & A_IDN --> A_SH
  end

  subgraph protocol["packages/protocol"]
    P_PURE["@opensocial/protocol<br/>puro: canonical · envelopes · nickname<br/>key-policy · api (DTOs)"]
    P_PGP["@opensocial/protocol/openpgp<br/>gerar · inspecionar · verificar"]
    P_PGP --> P_PURE
  end

  W_LIB --> P_PURE
  W_CRYPTO --> P_PGP
  A_ACC & A_AUTH --> P_PURE & P_PGP
```

Regras: `accounts` declara a porta `ChallengeIssuer` e nunca importa `authentication`, que a implementa;
o pacote `protocol` não depende de nenhum app; o bundle principal do web não inclui OpenPGP.js.

### Jornada 1: cadastro e ativação

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuário
  participant W as SPA
  participant C as crypto (navegador)
  participant K as IndexedDB
  participant A as API
  participant D as Postgres

  U->>W: nickname + senha (mín. 12)
  W->>C: gerar par de chaves (EdDSA + ECDH, v4)
  C-->>W: chave pública + privada protegida pela senha
  W->>A: POST /v1/accounts {nickname, publicKey}
  A->>A: valida nickname e política da chave
  A->>D: conta e chave "pending" + evento registered
  A-->>W: 201 + challenge
  W->>K: salva chave privada criptografada
  alt IndexedDB indisponível
    W-->>U: alerta: o backup é a única cópia
  end
  W-->>U: baixar backup .asc (obrigatório) e confirmar
  W->>A: POST /v1/auth/challenges {nickname}
  A->>D: grava hash do nonce (TTL 2 min)
  A-->>W: challenge
  W->>C: desbloqueia com a senha e assina o envelope canônico
  W->>A: POST /v1/auth/verify {payload, signature}
  A->>D: consome o challenge (atômico)
  A->>A: confere envelope, fingerprint e assinatura
  A->>D: conta e chave "active" + evento activated (prova de posse)
  A->>D: cria sessão (hash do token)
  A-->>W: 200 + cookie HttpOnly
```

### Jornada 2: login (inclusive em outro navegador)

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuário
  participant W as SPA
  participant K as IndexedDB
  participant A as API

  U->>W: nickname + senha (+ backup .asc, se preciso)
  alt backup escolhido
    W->>W: lê o backup localmente e confere a senha
  else chave salva neste navegador
    W->>K: carrega a chave criptografada
  else sem chave local
    W-->>U: pede o backup .asc
  end
  W->>A: POST /v1/auth/challenges
  A-->>W: challenge + fingerprint da chave ativa
  alt fingerprint diferente da chave local
    W-->>U: pede o backup da chave ativa
  else igual
    W->>W: desbloqueia e assina
    W->>A: POST /v1/auth/verify
    A-->>W: 200 + cookie de sessão
    opt veio de backup
      W->>K: salva a chave (substitui a antiga)
    end
  end
```

### Jornada 3: sessão, logout e perfil público

```mermaid
sequenceDiagram
  autonumber
  participant W as SPA
  participant A as API

  W->>A: GET /v1/auth/session (ao abrir o app)
  A-->>W: 200 conta + chave, ou 401 anônimo
  W->>A: POST /v1/auth/logout
  alt 204 ou 401
    W->>W: limpa o estado e volta para a home
  else falha de rede ou 5xx
    W-->>W: mantém a sessão e mostra "tente de novo"
  end
  W->>A: GET /v1/accounts/{nickname} e /keys
  A-->>W: perfil público e histórico de chaves (só contas ativas)
```

### Ciclo de vida da conta e da chave

```mermaid
stateDiagram-v2
  [*] --> pending: POST /v1/accounts
  pending --> active: verify com assinatura válida
  pending --> [*]: 15 min sem ativar (nickname liberado)
  active --> suspended: moderação (futuro)
  state "chave" as key {
    [*] --> k_pending
    k_pending --> k_active
    k_active --> rotated: troca de chave (futuro)
    k_active --> revoked: revogação (futuro)
  }
```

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

Antes do primeiro deploy:

1. Crie um Postgres gerenciado (por exemplo, Neon pelo Marketplace da Vercel) e defina `DATABASE_URL` nas
   variáveis do projeto.
2. Rode as migrations contra esse banco a partir da sua máquina:

```bash
DATABASE_URL='postgres://...' bun run db:migrate
```

3. `APP_ORIGIN` é opcional: as URLs do deploy (preview, branch e produção) já são aceitas. Use-o só para um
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
