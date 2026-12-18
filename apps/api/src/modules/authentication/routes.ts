import { Elysia, t } from 'elysia';
import { MAX_SIGNATURE_ARMOR_LENGTH } from '@opensocial/protocol';
import { unauthorized } from '../../shared/errors';
import { type AuthService, toSessionView } from './service';
import { readSessionToken, sessionCookieName, writeSessionCookie } from './session-cookie';

export function authenticationRoutes(auth: AuthService, options: { production: boolean }) {
  const cookieName = sessionCookieName(options.production);

  return new Elysia()
    .post('/auth/challenges', ({ body, set }) => {
      set.status = 201;
      return auth.requestChallenge(body.nickname);
    }, {
      body: t.Object({ nickname: t.String({ maxLength: 64 }) }),
    })
    .post(
      '/auth/verify',
      async ({ body, cookie }) => {
        const result = await auth.verify(body);
        writeSessionCookie(cookie[cookieName]!, result.token, result.expiresAt, options.production);
        return result.session;
      },
      {
        body: t.Object({
          payload: t.String({ maxLength: 4096 }),
          signature: t.String({ maxLength: MAX_SIGNATURE_ARMOR_LENGTH }),
        }),
      },
    )
    .get('/auth/session', async ({ cookie }) => {
      const session = await auth.resolveSession(readSessionToken(cookie[cookieName]));
      if (!session) throw unauthorized('unauthenticated', 'Sessão ausente ou expirada.');
      return toSessionView(session);
    })
    .post('/auth/logout', async ({ cookie, set }) => {
      await auth.logout(readSessionToken(cookie[cookieName]));
      cookie[cookieName]!.remove();
      set.status = 204;
    });
}
