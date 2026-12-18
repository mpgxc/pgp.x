import type { Cookie } from 'elysia';

/**
 * Em produção usamos o prefixo `__Host-`, que obriga Secure, Path=/ e proíbe
 * Domain: o cookie não pode ser definido por subdomínios.
 */
export function sessionCookieName(production: boolean): string {
  return production ? '__Host-os_session' : 'os_session';
}

export function writeSessionCookie(cookie: Cookie<unknown>, token: string, expires: Date, production: boolean) {
  cookie.set({
    value: token,
    httpOnly: true,
    secure: production,
    sameSite: 'strict',
    path: '/',
    expires,
  });
}

export function readSessionToken(cookie: Cookie<unknown> | undefined): string | undefined {
  const value = cookie?.value;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
