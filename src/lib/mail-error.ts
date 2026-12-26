export class MailNotSentError extends Error {
  readonly why: string;

  constructor(mail: string, why: string, message = `Mail not sent (${mail}): ${why}`) {
    super(message);
    this.name = "MailNotSentError";
    this.why = why;
  }
}

export function whyRefused(answer?: { statusCode?: unknown } | null): string {
  const status = answer?.statusCode;
  const refused =
    typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599;
  return refused ? `status ${status}` : "no answer";
}

export function whyNotSent(error: unknown): string {
  return error instanceof MailNotSentError ? error.why : "unknown";
}
