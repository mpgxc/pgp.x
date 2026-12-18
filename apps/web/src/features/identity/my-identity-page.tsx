import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { PageHeader } from '@/app/layout';
import { useSession } from '@/app/session';
import { Fingerprint } from '@/components/fingerprint';
import { AlertTriangleIcon, DownloadIcon, KeyIcon, ShieldCheckIcon } from '@/components/icons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { type StoredIdentity, keystore } from '@/crypto/keystore';
import { backupFilename, describeAlgorithm, downloadText, formatDate, publicKeyFilename } from '@/lib/utils';

export function MyIdentityPage() {
  const { state } = useSession();
  const [local, setLocal] = useState<StoredIdentity | null | undefined>(undefined);
  const session = state.status === 'authenticated' ? state.session : null;

  useEffect(() => {
    if (!session) return;
    keystore
      .get(session.account.nickname)
      .then((identity) => setLocal(identity?.fingerprint === session.key.fingerprint ? identity : null))
      .catch(() => setLocal(null));
  }, [session]);

  if (!session) return null;
  const { account, key } = session;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`@${account.nickname}`}
        description={`Identidade criada em ${formatDate(account.createdAt)}`}
      />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <CardTitle className="flex items-center gap-2">
              <KeyIcon className="size-4 text-muted-foreground" />
              Sua chave
            </CardTitle>
            <Badge variant="success">
              <ShieldCheckIcon />
              Chave ativa
            </Badge>
          </div>
          <CardDescription>
            {describeAlgorithm(key.algorithm)} · gerada em {formatDate(key.createdAt)}
            {key.expiresAt ? ` · expira em ${formatDate(key.expiresAt)}` : ' · sem expiração'}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Fingerprint value={key.fingerprint} />
          {local === null && (
            <Alert variant="warning">
              <AlertTriangleIcon />
              <AlertTitle>Chave privada não está neste navegador</AlertTitle>
              <AlertDescription>
                <p>Você poderá assinar publicações aqui depois de importar o backup no login.</p>
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
        <CardFooter className="flex-wrap">
          <Button variant="outline" size="sm" onClick={() => downloadText(publicKeyFilename(account.nickname, key.fingerprint), key.publicKey)}>
            <DownloadIcon />
            Chave pública
          </Button>
          {local && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => downloadText(backupFilename(account.nickname, key.fingerprint), local.armoredPrivateKey)}
            >
              <DownloadIcon />
              Backup da chave privada
            </Button>
          )}
          <Link href={`/u/${account.nickname}`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Ver perfil público
          </Link>
        </CardFooter>
      </Card>

      <p className="text-sm text-muted-foreground">
        Uma assinatura válida prova o controle desta chave, não a identidade civil de quem a usa. Quem quiser mais
        confiança pode conferir o fingerprint com você por outro canal.
      </p>
    </div>
  );
}
