# OpenSocial: arquitetura (stack Bun + Elysia)

Este documento atualiza o "Documento-base de engenharia v1.0" (18/12/2026) para a stack Bun + Elysia +
React. Princípios de produto, escopo e modelo de ameaças continuam valendo. Aqui ficam registradas as mudanças
de stack, as decisões tomadas na implementação da Sprint 1 e as lacunas do documento original já resolvidas.

## 1. Princípios obrigatórios (inalterados)

- A chave privada nunca trafega para o backend.
- O backend nunca recebe plaintext de mensagens privadas.
- Toda publicação pública aceita tem assinatura verificável.
- O conteúdo assinado é preservado byte a byte.
- Challenges são imprevisíveis, expiram e são consumidos uma única vez.
- Assinaturas são vinculadas a um domínio/tipo de operação.
- O histórico de chaves é preservado para verificação histórica.
- A interface não confunde assinatura válida com identidade civil.
- O produto comunica claramente o risco de perda da chave privada.
- A interoperabilidade é testada antes de dependermos dela.

## 2. Stack

| Área | Documento v1.0 | Agora | Motivo |
| --- | --- | --- | --- |
| Runtime | Go | **Bun 1.4** | Um runtime e uma linguagem (TypeScript) no monorepo inteiro |
| HTTP | net/http + chi | **Elysia 1.4** | Roteamento enxuto, validação de schema, cookies nativos |
| Cripto no backend | GopenPGP v3 | **OpenPGP.js 6** | Mesma implementação do browser; código de verificação compartilhado |
| Acesso a dados | pgx + sqlc | **`Bun.sql`** | Driver PostgreSQL nativo, sem dependência; SQL explícito mantido |
| Migrations | golang-migrate | **Executor próprio** (`apps/api/src/migrate.ts`) | ~50 linhas, arquivos `.sql` numerados, advisory lock |
| Frontend | React + TS + Vite | React 19 + Vite 8 | Mantido |
| Roteamento SPA | (não definido) | **wouter** | ~2 KB, API mínima |
| UI | Tailwind + shadcn/ui | Tailwind 4 + componentes shadcn **sem Radix** por enquanto | Só os componentes usados; adicionar Radix quando houver dialog, menu etc. |
| Formulários | React Hook Form + Zod | **Formulários nativos** + validação do `packages/protocol` | Menos dependências; a validação de domínio é a mesma da API |
| Testes | Go test + Vitest + Playwright | **`bun test`** + GnuPG nos vetores; Playwright para E2E | Um test runner só |

### Dependências de runtime

- **API:** `elysia`, `openpgp` (via `@opensocial/protocol`).
- **Web:** `react`, `react-dom`, `wouter`, `openpgp`, `clsx`, `tailwind-merge`, `class-variance-authority`.

O OpenPGP.js é carregado sob demanda na SPA (import dinâmico), fora do bundle inicial: cerca de 89 KB gzip
iniciais e 127 KB gzip do chunk criptográfico.

### Trade-off: uma biblioteca OpenPGP só

Com OpenPGP.js nos dois lados, o risco de incompatibilidade entre implementações (seções 2 e 16 do documento
original) praticamente desaparece. Em compensação, perdemos a checagem cruzada: um bug no OpenPGP.js afetaria
cliente e servidor ao mesmo tempo. Mitigação: os vetores de teste em `packages/protocol/test-vectors` também
são verificados pelo **GnuPG** (obrigatório na CI), o que garante a promessa de verificação fora da plataforma.

## 3. Política de chaves

| Item | Valor |
| --- | --- |
| Formato | OpenPGP **v4** |
| Chave primária (assinatura) | EdDSA legado, curva Ed25519 (`eddsaLegacy` / `ed25519Legacy`) |
| Subchave de criptografia | ECDH Curve25519 (`ecdh` / `curve25519Legacy`) |
| Geração no OpenPGP.js | `{ type: 'ecc', curve: 'ed25519Legacy' }` |

**Por que não o padrão do OpenPGP.js 6?** O tipo `curve25519` gera chaves com os algoritmos Ed25519/X25519 do
RFC 9580 (IDs 27/25). Testado com GnuPG 2.4.4: `Can't check signature: Invalid public key algorithm`. Já a
chave EdDSA legada é verificada normalmente (`Good signature`). Como a verificação fora da plataforma é requisito
do produto, a POC usa v4 com EdDSA legado. Migrar para chaves v6 é possível no futuro, via rotação.

A API valida toda chave recebida (`inspectPublicKey`):

- exatamente uma chave, sem material privado;
- versão e algoritmos da política;
- autoassinaturas válidas, chave não expirada nem revogada;
- subchave de criptografia válida;
- até 16 KB em armor; armazenada reexportada (apenas a chave validada).

O relógio do cliente pode estar adiantado: há uma tolerância de 5 minutos na validação de chave e assinatura.

## 4. Organização do monorepo

```
apps/
  api/
    migrations/                  0001_identity.sql, ...
    src/
      app.ts                     raiz de composição (injeção de dependências)
      config.ts, index.ts, migrate.ts
      modules/
        accounts/                routes · service · repository · views · policy
        identity/                repository · views (chaves e eventos)
        authentication/          routes · service · repository · session-cookie
      shared/                    database, errors, http (segurança), static (SPA), clock, crypto
    test/                        integração com Postgres real
  web/
    src/
      app/                       App, layout, sessão
      components/ui/             componentes shadcn
      crypto/                    keystore (IndexedDB) e operações OpenPGP (lazy)
      features/                  onboarding, authentication, identity, accounts
      lib/                       cliente da API, utilitários
packages/
  protocol/
    src/                         envelopes, canonical, encoding, key-policy, nickname, api (contratos)
    src/openpgp.ts               export './openpgp': inspectPublicKey, verifyDetachedSignature
    test-vectors/                chaves e assinaturas exclusivas de teste
docs/
```

### Backend: monólito modular

- **routes**: adaptação HTTP (Elysia), validação de schema e tradução de respostas.
- **service**: casos de uso; orquestra repositórios, regras e transações.
- **repository**: SQL explícito com `Bun.sql`. Aceita a conexão ou uma transação.
- **views**: mapeamento de linhas do banco para os contratos de `packages/protocol`.

Dependências entre módulos são explícitas. Para evitar ciclos, `accounts` define a porta `ChallengeIssuer`
e `authentication` a implementa; a ligação acontece em `app.ts`. O relógio (`Clock`) é injetado, o que torna
expiração e replay testáveis sem `sleep`.

## 5. Protocolo

### 5.1 Serialização canônica v1 (`packages/protocol/src/canonical.ts`)

Resolve a decisão pendente "formato canônico dos envelopes":

- JSON sem espaços, UTF-8 sem BOM;
- chaves de objeto ordenadas por unidade de código UTF-16;
- strings escapadas como `JSON.stringify` (equivalente ao RFC 8785);
- números: **apenas inteiros seguros** (ponto flutuante é proibido);
- tipos aceitos: null, boolean, string, inteiro, array e objeto simples.

O cliente assina `encodeCanonical(envelope)`. O servidor **não normaliza**: decodifica, re-serializa e rejeita
se os bytes não forem idênticos (`payload_not_canonical`). Isso rejeita espaços, chaves fora de ordem, chaves
duplicadas, BOM e escapes desnecessários. Os bytes originais são os que ficam armazenados.

### 5.2 Domínios de assinatura

Todo envelope tem `type` com prefixo `opensocial.`: `opensocial.auth` (implementado), e nas próximas sprints
`opensocial.post`, `opensocial.message` e `opensocial.key-rotation`. O documento original usava
`"type": "post"`; foi padronizado para evitar reaproveitar uma assinatura em outro contexto.

### 5.3 Envelope de autenticação

```json
{"challenge_id":"…","issued_at":"2026-12-18T00:00:00.000Z","key_fingerprint":"…","nickname":"mpgxc","nonce":"…","type":"opensocial.auth","version":1}
```

Campos obrigatórios e exatos (nenhum campo extra): `challenge_id` UUID, `nonce` de 256 bits em base64url,
`key_fingerprint` com 40 hex minúsculos, `issued_at` ISO 8601 UTC com milissegundos. Todos os valores vêm do
challenge emitido pelo servidor. Os envelopes assinados usam snake_case; o JSON da API usa camelCase.

## 6. Autenticação

### 6.1 Cadastro e ativação

1. O browser gera o par de chaves e o protege com a senha do usuário (mínimo de 12 caracteres).
2. `POST /v1/accounts` com nickname e chave pública. A conta e a chave ficam `pending` e o evento `registered` é gravado.
3. O browser salva a chave privada criptografada no IndexedDB e **exige o download do backup** (`.asc`) e a
   confirmação do usuário antes de ativar.
4. A ativação pede um challenge novo (o usuário pode demorar no passo do backup), assina e chama
   `POST /v1/auth/verify`. A conta e a chave passam a `active`; o envelope assinado e a assinatura são gravados
   no evento `activated` como prova de posse. A sessão é criada.

Cadastros pendentes expiram em **15 minutos** e liberam nickname e fingerprint (resolve o problema de reserva
indefinida de nickname).

### 6.2 Login

`POST /v1/auth/challenges` → o cliente confere se o fingerprint do challenge é o da chave local → desbloqueia
a chave com a senha → assina → `POST /v1/auth/verify`. Sem a chave no navegador, ou se a chave salva não for
mais a chave ativa da conta, o usuário importa o backup; ele é lido localmente, a senha é conferida e a chave só
é salva (substituindo a antiga) após um login bem-sucedido. Se o IndexedDB falhar no cadastro, a ativação
continua e o backup baixado passa a ser a única cópia.

### 6.3 Regras do challenge

- Nonce de 256 bits; o banco guarda só o SHA-256. TTL de **2 minutos**.
- **Consumo atômico antes de qualquer outra checagem** (`UPDATE … WHERE consumed_at IS NULL RETURNING`):
  cada challenge vale para uma única tentativa, válida ou não. Isso impede replay, inclusive concorrente (há
  teste), e força bruta sobre o mesmo challenge.
- Conferências: nickname, fingerprint, `issued_at` e hash do nonce (comparação em tempo constante), estado da
  conta e da chave, assinatura sobre os bytes exatos e emitida pela chave primária registrada.

### 6.4 Limites contra abuso

- Por IP: `POST /v1/accounts`, `POST /v1/auth/challenges` e `POST /v1/auth/verify` aceitam
  `RATE_LIMIT_PER_MINUTE` requisições por minuto (padrão 20; 0 desliga). Acima disso: 429
  `too_many_requests` com `Retry-After`. Janela fixa em memória, com no máximo 10 mil IPs (os mais antigos
  saem primeiro). O IP vem do socket; `TRUST_PROXY=true` passa a usar o primeiro `X-Forwarded-For`.
- Por conta: no máximo **5 challenges não expirados**; acima disso, 429 `too_many_challenges`. Os challenges
  expirados da conta são apagados a cada emissão, então a tabela não cresce sem limite.
- Sessões expiradas ou revogadas da conta são apagadas a cada login.
- O limitador em memória vale por instância; com várias instâncias, ele passa para o Postgres ou um proxy.

### 6.5 Sessão e CSRF

- Token aleatório de 256 bits em cookie `HttpOnly`, `SameSite=Strict`, `Path=/`; em produção `Secure` com
  prefixo `__Host-`. O banco guarda só o SHA-256. Validade de 7 dias.
- A sessão só é válida enquanto a conta e a **chave usada no login** estiverem ativas (rotação ou revogação
  derrubam as sessões daquela chave).
- CSRF: além do `SameSite=Strict`, requisições que alteram estado são rejeitadas se `Sec-Fetch-Site` indicar
  outra origem ou se `Origin` não estiver em `APP_ORIGIN`.
- Nada em `localStorage`: o IndexedDB guarda apenas a chave privada **já criptografada**.
- O logout só limpa o estado do cliente quando o servidor confirma (204 ou 401); numa falha de rede o cookie
  pode continuar válido, então a sessão é mantida e o usuário tenta de novo.

## 7. Frontend

- SPA servida pela própria API em produção: **mesma origem**, sem CORS e com cookie `SameSite=Strict`.
- CSP: `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none';
  base-uri 'none'; frame-ancestors 'none'`, sem nada inline. Validado com Playwright: nenhuma violação nos fluxos.
- A chave desbloqueada existe só em memória durante a operação (assinatura) e é descartada em seguida.
- `navigator.storage.persist()` é solicitado para reduzir o risco de o navegador apagar o IndexedDB.
- A UI diferencia "chave ativa" de identidade civil e orienta a conferência de fingerprint por outro canal.

## 8. Modelo de dados

Implementado em `0001_identity.sql`: `accounts`, `cryptographic_keys`, `key_events`, `auth_challenges`,
`sessions`.

- Nickname em minúsculas e com `CHECK` de formato; índices únicos para nickname, fingerprint e token.
- Índice único parcial: **uma chave ativa por conta**.
- `key_events.signed_event` (bytea) e `signature` guardam a prova criptográfica de cada evento.
- Todos os timestamps vêm do relógio da aplicação (injetável nos testes).

Ajustes previstos para a Sprint 2 (lacunas do documento original):

- `payload_bytes` fica **só em `post_versions`**; `posts` guarda os metadados. Isso elimina a duplicação.
- `posts.current_version_id` em FK `DEFERRABLE INITIALLY DEFERRED`, para resolver a referência circular com
  `post_versions.post_id`.
- Rotas de follow usarão `{nickname}`, como as demais (o documento original misturava `{id}` e `{nickname}`).

## 9. API v1 (Sprint 1)

| Método e rota | Objetivo | Autenticação |
| --- | --- | --- |
| `POST /v1/accounts` | Cria conta pendente, registra chave pública e devolve challenge | Não |
| `GET /v1/accounts/{nickname}` | Perfil público (só contas ativas) | Não |
| `GET /v1/accounts/{nickname}/keys` | Histórico público de chaves | Não |
| `POST /v1/auth/challenges` | Emite challenge | Não |
| `POST /v1/auth/verify` | Verifica a assinatura, ativa a conta se pendente e cria a sessão | Não |
| `GET /v1/auth/session` | Sessão atual | Cookie |
| `POST /v1/auth/logout` | Revoga a sessão | Cookie |
| `GET /health` | Saúde (inclui o banco) | Não |

Os erros seguem `{ "error": { "code", "message" } }` com códigos estáveis (`nickname_taken`,
`key_private_material`, `challenge_invalid`, `challenge_expired`, `signature_invalid`,
`payload_not_canonical`, `envelope_invalid`, `cross_site_request`, `too_many_requests`,
`too_many_challenges`…). Corpo limitado a 64 KB.

## 10. Testes

- `packages/protocol`: canonicalização (casos negativos), envelopes, política de chaves (privada, RFC 9580,
  revogada, múltiplas chaves), assinatura (adulterada, outra chave, truncada, relógio adiantado) e vetores
  verificados por OpenPGP.js **e GnuPG**.
- `apps/api`: integração com Postgres real (cadastro, ativação, login, replay sequencial e concorrente,
  expiração, assinatura de outra chave, envelope adulterado, assinatura de outro domínio, payload não canônico,
  expiração de cadastro pendente, logout, hash do token, CSRF, cabeçalhos de segurança).
- E2E: o fluxo completo (cadastro, backup, ativação, logout, senha errada, login, importação de backup em outro
  navegador e perfil público) foi validado com Playwright contra o build de produção. Próximo passo: versionar
  esse cenário como suíte Playwright na CI.

## 11. Decisões pendentes

- Renovação deslizante da sessão (hoje a validade é fixa em 7 dias).
- Rate limiting distribuído (hoje é em memória, por instância).
- Uma chave por conta na POC (o índice parcial garante isso); múltiplos dispositivos ficam para depois.
- Quais ações sociais são assinadas (likes, follows) e quais são só autenticadas por sessão.
- Tabelas e rotas de curtidas, comentários e reposts (citadas na Sprint 3, ausentes no modelo).
- DMs: o conteúdo assinado precisa incluir remetente e destinatário (evita reencaminhamento surreptício).
  O servidor não consegue verificar a assinatura interna; quem verifica é o destinatário.
- Retenção e exclusão de mensagens, posts e metadados; limites de tamanho e moderação.
