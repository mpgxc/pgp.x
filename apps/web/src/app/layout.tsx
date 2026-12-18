import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Button, buttonVariants } from '@/components/ui/button';
import { useSession } from './session';

export function Layout({ children }: { children: React.ReactNode }) {
  const { state, logout } = useSession();
  const [, navigate] = useLocation();
  const [logoutFailed, setLogoutFailed] = useState(false);

  return (
    <div className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" className="size-6" />
            OpenSocial
          </Link>
          <nav className="flex items-center gap-1">
            {state.status === 'authenticated' ? (
              <>
                <Link href="/me" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                  @{state.session.account.nickname}
                </Link>
                {logoutFailed && (
                  <span role="alert" className="text-xs text-destructive">
                    Não foi possível sair. Tente de novo.
                  </span>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      await logout();
                      setLogoutFailed(false);
                      navigate('/');
                    } catch {
                      setLogoutFailed(true);
                    }
                  }}
                >
                  Sair
                </Button>
              </>
            ) : state.status === 'anonymous' ? (
              <>
                <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                  Entrar
                </Link>
                <Link href="/signup" className={buttonVariants({ size: 'sm' })}>
                  Criar identidade
                </Link>
              </>
            ) : null}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">{children}</main>
      <footer className="border-t">
        <div className="mx-auto max-w-3xl px-4 py-6 text-xs text-muted-foreground">
          OpenSocial · POC open source · suas chaves privadas nunca saem deste navegador.
        </div>
      </footer>
    </div>
  );
}

export function PageHeader({ title, description }: { title: string; description?: React.ReactNode }) {
  return (
    <div className="mb-8 space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="text-muted-foreground">{description}</p>}
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status">
      <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      {label}
    </div>
  );
}
