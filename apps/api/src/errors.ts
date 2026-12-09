export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly titulo: string,
    public readonly detalhe?: string,
    public readonly tipo = 'about:blank',
  ) {
    super(detalhe ?? titulo);
    this.name = 'HttpError';
  }
}

export class ErroValidacao extends HttpError {
  constructor(detalhe: string) {
    super(422, 'Dados inválidos', detalhe, 'urn:maria-clara:validacao');
  }
}
