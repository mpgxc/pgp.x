import { isValidNickname, normalizeNickname } from '@opensocial/protocol';
import type { PrivateKey } from 'openpgp';
import { useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Spinner } from '@/app/layout';
import { useSession } from '@/app/session';
import { Fingerprint } from '@/components/fingerprint';
import { AlertTriangleIcon, CheckIcon, DownloadIcon } from '@/components/icons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { loadCrypto } from '@/crypto';
import { keystore } from '@/crypto/keystore';
import { api } from '@/lib/api';
import { backupFilename, downloadText } from '@/lib/utils';
import { describeError, errorCode } from '../shared/errors';
import { Field } from '../shared/field';
import { Steps } from '../shared/steps';

type Step =
  | { name: 'form' }
  | { name: 'working'; label: string }
  | { name: 'backup'; nickname: string; fingerprint: string; armoredPrivateKey: string; stored: boolean }
  | { name: 'activating'; nickname: string; fingerprint: string; armoredPrivateKey: string; stored: boolean };

const MIN_PASSPHRASE = 12;

export function SignupPage() {
  const [step, setStep] = useState<Step>({ name: 'form' });
  const [nickname, setNickname] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<{ nickname?: string; passphrase?: string; confirmation?: string; form?: string }>({});
  const [downloaded, setDownloaded] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  // Chave desbloqueada mantida só em memória até a ativação.
  const unlockedKey = useRef<PrivateKey | null>(null);
  const { setSession } = useSession();
  const [, navigate] = useLocation();

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeNickname(nickname);
    const next: typeof errors = {};
    if (!isValidNickname(normalized)) next.nickname = 'Use 3 a 20 caracteres: letras minúsculas, números e _, começando por letra.';
    if (passphrase.length < MIN_PASSPHRASE) next.passphrase = `Use pelo menos ${MIN_PASSPHRASE} caracteres.`;
    else if (passphrase !== confirmation) next.confirmation = 'As senhas não conferem.';
    setErrors(next);
    if (Object.keys(next).length) return;

    try {
      setStep({ name: 'working', label: 'Gerando seu par de chaves neste navegador…' });
      const crypto = await loadCrypto();
      const identity = await crypto.generateIdentity(normalized, passphrase);
      unlockedKey.current = await crypto.unlockPrivateKey(identity.armoredPrivateKey, passphrase);

      setStep({ name: 'working', label: 'Registrando sua chave pública…' });
      await api.createAccount({ nickname: normalized, publicKey: identity.armoredPublicKey });
      // A conta já existe no servidor: uma falha do armazenamento local não pode
      // descartar a chave. Seguimos para o backup, que vira a única cópia.
      const stored = await keystore
        .save({ nickname: normalized, ...identity, savedAt: new Date().toISOString() })
        .then(() => true)
        .catch(() => false);

      setPassphrase('');
      setConfirmation('');
      setStep({ name: 'backup', nickname: normalized, ...identity, stored });
    } catch (error) {
      unlockedKey.current = null;
      const code = errorCode(error);
      setErrors(code === 'nickname_taken' || code === 'invalid_nickname' ? { nickname: describeError(error) } : { form: describeError(error) });
      setStep({ name: 'form' });
    }
  }

  async function handleActivate() {
    if (step.name !== 'backup' || !unlockedKey.current) return;
    setStep({ ...step, name: 'activating' });
    try {
      const crypto = await loadCrypto();
      // Sempre um challenge novo: o usuário pode ter demorado no passo do backup.
      const challenge = await api.requestChallenge(step.nickname);
      if (challenge.keyFingerprint !== step.fingerprint) throw new Error('O servidor devolveu um fingerprint diferente da sua chave.');
      const session = await api.verify(await crypto.signAuthChallenge(challenge, unlockedKey.current));
      unlockedKey.current = null;
      setSession(session);
      navigate('/me');
    } catch (error) {
      setErrors({ form: describeError(error) });
      setStep({ ...step, name: 'backup' });
    }
  }

  const stepIndex = step.name === 'form' || step.name === 'working' ? 0 : 1;

  return (
    <div className="mx-auto max-w-md">
      <Steps steps={['Identidade', 'Backup e ativação']} current={stepIndex} />

      {(step.name === 'form' || step.name === 'working') && (
        <Card>
          <CardHeader>
            <CardTitle>Crie sua identidade</CardTitle>
            <CardDescription>
              Suas chaves são geradas aqui, no navegador. A senha protege a chave privada neste dispositivo e nunca é
              enviada ao servidor.
            </CardDescription>
          </CardHeader>
          <form onSubmit={handleCreate} noValidate>
            <CardContent className="grid gap-5">
              <Field
                id="nickname"
                label="Nickname"
                placeholder="mpgxc"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                error={errors.nickname}
                hint="Letras minúsculas, números e _. Ex.: @mpgxc"
                disabled={step.name === 'working'}
              />
              <Field
                id="passphrase"
                label="Senha da chave"
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                error={errors.passphrase}
                hint={`Mínimo de ${MIN_PASSPHRASE} caracteres. Uma frase longa é mais fácil de lembrar.`}
                disabled={step.name === 'working'}
              />
              <Field
                id="confirmation"
                label="Confirme a senha"
                type="password"
                autoComplete="new-password"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                error={errors.confirmation}
                disabled={step.name === 'working'}
              />
              {errors.form && (
                <Alert variant="destructive">
                  <AlertDescription>{errors.form}</AlertDescription>
                </Alert>
              )}
            </CardContent>
            <CardFooter className="mt-6 justify-between">
              {step.name === 'working' ? (
                <Spinner label={step.label} />
              ) : (
                <>
                  <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground">
                    Já tenho uma identidade
                  </Link>
                  <Button type="submit">Gerar identidade</Button>
                </>
              )}
            </CardFooter>
          </form>
        </Card>
      )}

      {(step.name === 'backup' || step.name === 'activating') && (
        <Card>
          <CardHeader>
            <CardTitle>Salve o backup da sua chave</CardTitle>
            <CardDescription>
              Identidade <span className="font-medium text-foreground">@{step.nickname}</span> registrada. Este é o
              fingerprint da sua chave pública:
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <Fingerprint value={step.fingerprint} />

            {!step.stored && (
              <Alert variant="destructive">
                <AlertTriangleIcon />
                <AlertTitle>Não foi possível salvar a chave neste navegador</AlertTitle>
                <AlertDescription>
                  <p>
                    O armazenamento local está indisponível. O backup abaixo é a única cópia da sua chave privada: baixe
                    antes de sair desta página. Para entrar depois, importe-o no login.
                  </p>
                </AlertDescription>
              </Alert>
            )}

            <Alert variant="warning">
              <AlertTriangleIcon />
              <AlertTitle>Não existe recuperação de chave</AlertTitle>
              <AlertDescription>
                <p>
                  O OpenSocial não tem acesso à sua chave privada. Se você perder o backup e os dados deste navegador, ou
                  esquecer a senha, perde esta identidade.
                </p>
              </AlertDescription>
            </Alert>

            <Button
              variant="outline"
              onClick={() => {
                downloadText(backupFilename(step.nickname, step.fingerprint), step.armoredPrivateKey);
                setDownloaded(true);
              }}
            >
              {downloaded ? <CheckIcon className="text-success" /> : <DownloadIcon />}
              {downloaded ? 'Backup baixado' : 'Baixar backup (.asc)'}
            </Button>

            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
              />
              <span className="text-muted-foreground">
                Guardei o backup em um local seguro e sei a senha. Entendo que a chave privada é só minha.
              </span>
            </label>

            {errors.form && (
              <Alert variant="destructive">
                <AlertDescription>{errors.form}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter className="justify-end">
            {step.name === 'activating' ? (
              <Spinner label="Assinando o desafio e ativando…" />
            ) : (
              <Button disabled={!downloaded || !acknowledged} onClick={handleActivate}>
                Ativar identidade
              </Button>
            )}
          </CardFooter>
        </Card>
      )}
    </div>
  );
}
