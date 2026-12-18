import type { SessionView } from '@opensocial/protocol';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, api } from '@/lib/api';

type SessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; session: SessionView };

interface SessionContextValue {
  state: SessionState;
  setSession: (session: SessionView) => void;
  /** Revoga a sessão no servidor. Lança erro se o servidor não confirmar. */
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  useEffect(() => {
    api
      .session()
      .then((session) => setState({ status: 'authenticated', session }))
      .catch(() => setState({ status: 'anonymous' }));
  }, []);

  const setSession = useCallback((session: SessionView) => setState({ status: 'authenticated', session }), []);
  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch (error) {
      // 401: a sessão já não vale no servidor. Qualquer outra falha mantém o
      // estado, porque o cookie HttpOnly pode continuar válido.
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    setState({ status: 'anonymous' });
  }, []);

  const value = useMemo(() => ({ state, setSession, logout }), [state, setSession, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession fora de SessionProvider');
  return context;
}
