import type { AccountKeysView, KeyStatus, PublicProfileView } from '@opensocial/protocol';
import { formatFingerprint } from '@opensocial/protocol';
import { useEffect, useState } from 'react';
import { useParams } from 'wouter';
import { PageHeader, Spinner } from '@/app/layout';
import { Fingerprint } from '@/components/fingerprint';
import { DownloadIcon } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { describeAlgorithm, downloadText, formatDate, publicKeyFilename } from '@/lib/utils';
import { describeError } from '../shared/errors';

const STATUS: Record<KeyStatus, { label: string; variant: 'success' | 'secondary' | 'destructive' | 'warning' }> = {
  active: { label: 'Ativa', variant: 'success' },
  rotated: { label: 'Substituída', variant: 'secondary' },
  revoked: { label: 'Revogada', variant: 'destructive' },
  pending: { label: 'Pendente', variant: 'warning' },
};

type Data = { profile: PublicProfileView; keys: AccountKeysView };

export function ProfilePage() {
  const { nickname = '' } = useParams<{ nickname: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    Promise.all([api.profile(nickname), api.keys(nickname)])
      .then(([profile, keys]) => setData({ profile, keys }))
      .catch((err) => setError(describeError(err)));
  }, [nickname]);

  if (error) return <PageHeader title={`@${nickname}`} description={error} />;
  if (!data) return <Spinner label="Carregando perfil…" />;

  const { profile, keys } = data;
  const active = keys.keys.find((key) => key.status === 'active');

  return (
    <div className="space-y-6">
      <PageHeader title={`@${profile.nickname}`} description={`Na rede desde ${formatDate(profile.createdAt)}`} />

      {active && (
        <Card>
          <CardHeader>
            <CardTitle>Chave pública ativa</CardTitle>
            <CardDescription>
              {describeAlgorithm(active.algorithm)}. Para mais confiança, confira este fingerprint diretamente com
              @{profile.nickname} por outro canal.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Fingerprint value={active.fingerprint} />
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadText(publicKeyFilename(profile.nickname, active.fingerprint), active.publicKey)}
              >
                <DownloadIcon />
                Baixar chave pública
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Histórico de chaves</CardTitle>
          <CardDescription>Chaves antigas continuam publicadas para verificar conteúdo assinado no passado.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {keys.keys.map((key) => (
              <li key={key.fingerprint} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <code className="block truncate font-mono text-xs">{formatFingerprint(key.fingerprint)}</code>
                  <span className="text-xs text-muted-foreground">desde {formatDate(key.createdAt)}</span>
                </div>
                <Badge variant={STATUS[key.status].variant}>{STATUS[key.status].label}</Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
