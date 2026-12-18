import {
  type AccountKeysView,
  type ChallengeView,
  type CreateAccountRequest,
  type CreateAccountResponse,
  type PublicProfileView,
  assertNickname,
  normalizeNickname,
} from '@opensocial/protocol';
import { inspectPublicKey } from '@opensocial/protocol/openpgp';
import type { Clock } from '../../shared/clock';
import { type Database, isUniqueViolation } from '../../shared/database';
import { conflict, notFound } from '../../shared/errors';
import { type KeyRow, keysRepository } from '../identity/repository';
import { toKeyView } from '../identity/views';
import { PENDING_ACCOUNT_TTL_MS } from './policy';
import { type AccountRow, accountsRepository } from './repository';
import { toAccountView, toPublicProfile } from './views';

/**
 * Porta implementada pelo módulo de autenticação. O cadastro precisa emitir o
 * primeiro challenge sem depender diretamente do módulo (evita ciclo).
 */
export interface ChallengeIssuer {
  issueChallenge(db: Database, account: AccountRow, key: KeyRow): Promise<ChallengeView>;
}

interface Deps {
  db: Database;
  clock: Clock;
  challenges: ChallengeIssuer;
}

export class AccountsService {
  constructor(private readonly deps: Deps) {}

  /**
   * Registra nickname + chave pública em estado pendente e devolve o challenge
   * de ativação. A conta só fica ativa quando o cliente provar posse da chave
   * privada assinando esse challenge (POST /v1/auth/verify).
   */
  async register(input: CreateAccountRequest): Promise<CreateAccountResponse> {
    const { db, clock, challenges } = this.deps;
    const nickname = assertNickname(normalizeNickname(input.nickname));
    const now = clock();
    const key = await inspectPublicKey(input.publicKey, now);

    try {
      return await db.begin(async (tx) => {
        await accountsRepository.deleteExpiredPending(tx, {
          nickname,
          fingerprint: key.fingerprint,
          createdBefore: new Date(now.getTime() - PENDING_ACCOUNT_TTL_MS),
        });
        if (await accountsRepository.findByNickname(tx, nickname)) {
          throw conflict('nickname_taken', 'Este nickname já está em uso.');
        }
        if (await keysRepository.findByFingerprint(tx, key.fingerprint)) {
          throw conflict('key_already_registered', 'Esta chave já está registrada em outra conta.');
        }

        const account = await accountsRepository.insertPending(tx, nickname, now);
        const keyRow = await keysRepository.insertPending(tx, account.id, key, now);
        await keysRepository.insertEvent(tx, { keyId: keyRow.id, type: 'registered', now });
        const challenge = await challenges.issueChallenge(tx, account, keyRow);

        return { account: toAccountView(account), key: toKeyView(keyRow), challenge };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('registration_conflict', 'Nickname ou chave registrados por outra requisição.');
      }
      throw error;
    }
  }

  async getPublicProfile(nicknameInput: string): Promise<PublicProfileView> {
    const account = await this.findActiveAccount(nicknameInput);
    const key = await keysRepository.findByAccountAndStatus(this.deps.db, account.id, 'active');
    return toPublicProfile(account, key && toKeyView(key));
  }

  async listKeys(nicknameInput: string): Promise<AccountKeysView> {
    const account = await this.findActiveAccount(nicknameInput);
    const keys = await keysRepository.listPublicByAccount(this.deps.db, account.id);
    return { nickname: account.nickname, keys: keys.map(toKeyView) };
  }

  private async findActiveAccount(nicknameInput: string): Promise<AccountRow> {
    const account = await accountsRepository.findByNickname(this.deps.db, normalizeNickname(nicknameInput));
    if (!account || account.status !== 'active') {
      throw notFound('account_not_found', 'Conta não encontrada.');
    }
    return account;
  }
}
