import { cn } from '@/lib/utils';

export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
      {steps.map((step, i) => (
        <li key={step} className="flex items-center gap-2">
          <span
            className={cn(
              'flex size-5 items-center justify-center rounded-full border text-[10px] font-medium',
              i < current && 'border-transparent bg-success/15 text-success',
              i === current && 'border-transparent bg-primary text-primary-foreground',
            )}
          >
            {i + 1}
          </span>
          <span className={cn(i === current && 'font-medium text-foreground')}>{step}</span>
          {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-border" />}
        </li>
      ))}
    </ol>
  );
}
