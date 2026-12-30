/** An error whose message is written for the person using the product. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}
export const notFound = (what: string) => new AppError(404, "not_found", `${what} was not found.`);
export const badRequest = (message: string, detail?: unknown) => new AppError(400, "invalid_request", message, detail);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
export const notConfigured = (name: string, missing: string[]) =>
  new AppError(503, "provider_not_configured", `${name} isn't connected yet. An administrator needs to set ${missing.join(" and ")}.`, { missing });

/** Raised by provider adapters. `retryable` drives the background queue. */
export class ProviderError extends Error {
  constructor(readonly provider: string, message: string, readonly retryable: boolean, readonly status?: number) {
    super(message);
    this.name = "ProviderError";
  }
}
/** The person behind the data has asked not to be processed. */
export class OptedOutError extends ProviderError {
  constructor(provider: string) {
    super(provider, "This person has asked not to have their contact details processed.", false, 451);
    this.name = "OptedOutError";
  }
}
