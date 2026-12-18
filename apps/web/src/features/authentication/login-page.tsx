import { normalizeNickname } from '@opensocial/protocol';
import { useEffect, useState } from 'react';
import { Link, Redirect, useLocation } from 'wouter';
import { Spinner } from '@/app/layout';
import { useSession } from '@/app/session';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { loadCrypto } from '@/crypto';
import { type StoredIdentity, keystore } from '@/crypto/keystore';
import { api } from '@/lib/api';
import { describeError } from '../shared/errors';
import { Field } from '../shared/field';

export function LoginPage() {
  const { state, setSession } = useSession();
  const [, navigate] = useLocation();
  const [nickname, setNickname] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [needsBackup, setNeedsBackup] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [localIdentities, setLocalIdentities] = useState<StoredIdentity[]>([]);

  useEffect(() => {
    keystore.list().then(setLocalIdentities).catch(() => setLocalIdentities([]));
  }, []);

  if (state.status === 'authenticated') return <Redirect to="/me" />;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const normalized = normalizeNickname(nickname);
    if (!normalized || !passphrase) {
      setError('Informe nickname e senha.');
      return;
    }

    try {
      setBusy('Carregando sua chave…');
      const crypto = await loadCrypto();

      // 1. Chave privada: um backup escolhido agora tem prioridade sobre a deste navegador.
      const local = await keystore.get(normalized);
      let identity: Omit<StoredIdentity, 'savedAt'>;
      const importing = !!backupFile;
      if (backupFile) {
        identity = { nickname: normalized, ...(await crypto.readBackup(await backupFile.text(), passphrase)) };
      } else if (local) {
        identity = local;
      } else {
        setNeedsBackup(true);
        setBusy(null);
        return;
      }

      // 2. Challenge do servidor, vinculado à chave ativa da conta.
      setBusy('Solicitando desafio…');
      const challenge = await api.requestChallenge(normalized);
      if (challenge.keyFingerprint !== identity.fingerprint) {
        if (!importing) {
          // A chave salva aqui ficou desatualizada (conta recriada ou chave trocada):
          // oferece importar o backup da chave ativa, que substituirá a local.
          setNeedsBackup(true);
          throw new Error(`A chave salva neste navegador não é a chave ativa de @${normalized}. Importe o backup da chave ativa.`);
        }
        throw new Error(`O backup escolhido não é a chave ativa de @${normalized}.`);
      }

      // 3. Desbloqueio local e assinatura do envelope opensocial.auth.
      setBusy('Assinando o desafio…');
      const privateKey = await crypto.unlockPrivateKey(identity.armoredPrivateKey, passphrase);
      const session = await api.verify(await crypto.signAuthChallenge(challenge, privateKey));

      if (importing) await keystore.save({ ...identity, savedAt: new Date().toISOString() });
      setPassphrase('');
      setSession(session);
      navigate('/me');
    } catch (err) {
      setError(describeError(err));
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle>Entrar</CardTitle>
          <CardDescription>
            Você prova a posse da sua chave assinando um desafio. Sua senha só desbloqueia a chave neste navegador.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="grid gap-5">
            {localIdentities.length > 0 && (
              <div className="grid gap-2">
                <span className="text-xs text-muted-foreground">Identidades neste navegador</span>
                <div className="flex flex-wrap gap-2">
                  {localIdentities.map((identity) => (
                    <Button
                      key={identity.nickname}
                      variant={normalizeNickname(nickname) === identity.nickname ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => {
                        setNickname(identity.nickname);
                        setNeedsBackup(false);
                        setBackupFile(null);
                      }}
                    >
                      @{identity.nickname}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <Field
              id="nickname"
              label="Nickname"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                setNeedsBackup(false);
                setBackupFile(null);
              }}
              disabled={!!busy}
            />
            <Field
              id="passphrase"
              label="Senha da chave"
              type="password"
              autoComplete="current-password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              disabled={!!busy}
            />

            {needsBackup && (
              <Alert>
                <AlertTitle>Importe o backup da sua chave</AlertTitle>
                <AlertDescription>
                  <p>Selecione o backup (.asc) da sua chave privada. Ele é lido localmente e nunca é enviado.</p>
                  <div className="mt-2 grid w-full gap-2">
                    <Label htmlFor="backup" className="sr-only">
                      Arquivo de backup
                    </Label>
                    <Input
                      id="backup"
                      type="file"
                      accept=".asc,.txt,application/pgp-keys"
                      onChange={(e) => setBackupFile(e.target.files?.[0] ?? null)}
                    />
                  </div>
                </AlertDescription>
              </Alert>
            )}

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter className="mt-6 justify-between">
            {busy ? (
              <Spinner label={busy} />
            ) : (
              <>
                <Link href="/signup" className="text-sm text-muted-foreground hover:text-foreground">
                  Criar identidade
                </Link>
                <Button type="submit" disabled={needsBackup && !backupFile}>
                  {needsBackup ? 'Importar e entrar' : 'Entrar'}
                </Button>
              </>
            )}
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
