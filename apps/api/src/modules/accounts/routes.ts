import { Elysia, t } from 'elysia';
import { MAX_PUBLIC_KEY_ARMOR_LENGTH } from '@opensocial/protocol';
import type { AccountsService } from './service';

const nicknameParam = t.Object({ nickname: t.String({ maxLength: 64 }) });

export function accountsRoutes(accounts: AccountsService) {
  return new Elysia()
    .post(
      '/accounts',
      async ({ body, set }) => {
        set.status = 201;
        return accounts.register(body);
      },
      {
        body: t.Object({
          nickname: t.String({ maxLength: 64 }),
          publicKey: t.String({ maxLength: MAX_PUBLIC_KEY_ARMOR_LENGTH }),
        }),
      },
    )
    .get('/accounts/:nickname', ({ params }) => accounts.getPublicProfile(params.nickname), { params: nicknameParam })
    .get('/accounts/:nickname/keys', ({ params }) => accounts.listKeys(params.nickname), { params: nicknameParam });
}
