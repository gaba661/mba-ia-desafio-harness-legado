// Erro de regra de negócio. Os serviços lançam DomainError; a borda HTTP (api/src/http/errors.ts)
// traduz o código para o status: validation_error 422, forbidden 403, not_found 404,
// invalid_transition 409, file_too_large 413, unsupported_type 415.
export type DomainErrorCode =
  | 'validation_error'
  | 'forbidden'
  | 'not_found'
  | 'invalid_transition'
  | 'file_too_large'
  | 'unsupported_type'

export class DomainError extends Error {
  constructor(
    public code: DomainErrorCode,
    message: string,
  ) {
    super(message)
  }
}
