import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface FieldProps extends React.ComponentProps<typeof Input> {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
}

export function Field({ id, label, hint, error, ...props }: FieldProps) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...props} />
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
