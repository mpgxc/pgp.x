import { Redirect, Route, Switch } from 'wouter';
import { HomePage } from '@/features/home-page';
import { ProfilePage } from '@/features/accounts/profile-page';
import { LoginPage } from '@/features/authentication/login-page';
import { MyIdentityPage } from '@/features/identity/my-identity-page';
import { SignupPage } from '@/features/onboarding/signup-page';
import { Layout, PageHeader } from './layout';
import { SessionProvider, useSession } from './session';

function RequireSession({ children }: { children: React.ReactNode }) {
  const { state } = useSession();
  if (state.status === 'loading') return null;
  if (state.status === 'anonymous') return <Redirect to="/login" />;
  return children;
}

export function App() {
  return (
    <SessionProvider>
      <Layout>
        <Switch>
          <Route path="/" component={HomePage} />
          <Route path="/signup" component={SignupPage} />
          <Route path="/login" component={LoginPage} />
          <Route path="/me">
            <RequireSession>
              <MyIdentityPage />
            </RequireSession>
          </Route>
          <Route path="/u/:nickname" component={ProfilePage} />
          <Route>
            <PageHeader title="Página não encontrada" description="O endereço acessado não existe." />
          </Route>
        </Switch>
      </Layout>
    </SessionProvider>
  );
}
