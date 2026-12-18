import { Link, Redirect } from 'wouter';
import { useSession } from '@/app/session';
import { KeyIcon, ShieldCheckIcon } from '@/components/icons';
import { buttonVariants } from '@/components/ui/button';

const principles = [
  {
    icon: KeyIcon,
    title: 'Sua chave, seu controle',
    text: 'O par de chaves OpenPGP é gerado no seu navegador. A chave privada nunca é enviada ao servidor.',
  },
  {
    icon: ShieldCheckIcon,
    title: 'Autoria verificável',
    text: 'Cada publicação é assinada por você e pode ser verificada por qualquer pessoa, inclusive fora da plataforma.',
  },
];

export function HomePage() {
  const { state } = useSession();
  if (state.status === 'authenticated') return <Redirect to="/me" />;

  return (
    <div className="space-y-14 py-8">
      <section className="space-y-6">
        <h1 className="max-w-xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Uma rede social onde você é dono da sua identidade.
        </h1>
        <p className="max-w-lg text-lg text-muted-foreground">
          Escolha um nickname, gere sua identidade criptográfica e entre provando a posse da sua chave, sem senha
          trafegando pelo servidor.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/signup" className={buttonVariants({ size: 'lg' })}>
            Criar identidade
          </Link>
          <Link href="/login" className={buttonVariants({ size: 'lg', variant: 'outline' })}>
            Já tenho uma
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {principles.map(({ icon: Icon, title, text }) => (
          <div key={title} className="space-y-2 rounded-xl border p-5">
            <Icon className="size-5 text-muted-foreground" />
            <h2 className="font-medium">{title}</h2>
            <p className="text-sm text-muted-foreground">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
