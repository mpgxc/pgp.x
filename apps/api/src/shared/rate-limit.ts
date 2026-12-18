export interface RateLimitRule {
  windowMs: number;
  max: number;
}

/**
 * Limite por janela fixa, em memória (por processo). Suficiente para a POC;
 * com várias instâncias, trocar por um armazenamento compartilhado.
 * O mapa tem tamanho máximo para não virar ele próprio um vetor de DoS.
 */
export class FixedWindowRateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly rule: RateLimitRule,
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 10_000,
  ) {}

  /** Registra uma requisição. Retorna 0 se permitida, ou os segundos até liberar. */
  consume(key: string): number {
    const now = this.now();
    let entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.delete(key);
      if (this.hits.size >= this.maxKeys) this.evict(now);
      entry = { count: 0, resetAt: now + this.rule.windowMs };
      this.hits.set(key, entry);
    }
    entry.count++;
    return entry.count > this.rule.max ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : 0;
  }

  get size() {
    return this.hits.size;
  }

  private evict(now: number) {
    for (const [key, entry] of this.hits) {
      if (entry.resetAt <= now) this.hits.delete(key);
    }
    // Ainda cheio: descarta as entradas mais antigas (ordem de inserção do Map).
    for (const key of this.hits.keys()) {
      if (this.hits.size < this.maxKeys) break;
      this.hits.delete(key);
    }
  }
}
