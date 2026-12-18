/**
 * Erro de protocolo: payload, envelope, chave ou assinatura fora das regras.
 * `code` é estável e pode ser exposto ao cliente; `message` é para humanos.
 */
export class ProtocolError extends Error {
  override readonly name = 'ProtocolError';

  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
