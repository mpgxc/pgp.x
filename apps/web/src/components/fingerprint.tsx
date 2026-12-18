import { formatFingerprint } from '@opensocial/protocol';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { CheckIcon, CopyIcon } from './icons';

/** Fingerprint em blocos de 4, fácil de comparar por um canal externo. */
export function Fingerprint({ value, className }: { value: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const formatted = formatFingerprint(value);

  async function copy() {
    await navigator.clipboard.writeText(value.toUpperCase());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className={cn('flex items-start gap-2 rounded-lg border bg-muted/50 px-3 py-2', className)}>
      <code className="flex-1 font-mono text-sm leading-relaxed tracking-wide break-words">{formatted}</code>
      <button
        type="button"
        onClick={copy}
        className="mt-0.5 rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        aria-label="Copiar fingerprint"
      >
        {copied ? <CheckIcon className="size-4 text-success" /> : <CopyIcon className="size-4" />}
      </button>
    </div>
  );
}
