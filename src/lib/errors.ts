/** Errors that API routes turn into clean JSON responses. */

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    public details?: Record<string, unknown>,
  ) {
    super(message ?? code);
  }
}

/** All AI providers are rate limited right now (the shared free quota). */
export class QuotaExhaustedError extends HttpError {
  constructor(public retryAfter: Date) {
    super(429, "quota_exhausted", "The free AI models are busy", { retryAfter: retryAfter.toISOString() });
  }
}

/** The user hit one of their plan limits. */
export class LimitReachedError extends HttpError {
  constructor(
    public key: string,
    public resetsAt: Date | null,
    public limitValue: number,
  ) {
    super(429, "limit_reached", `Limit reached: ${key}`, {
      key,
      limit: limitValue,
      resetsAt: resetsAt?.toISOString() ?? null,
    });
  }
}

export class FeatureDisabledError extends HttpError {
  constructor(feature: string) {
    super(403, "feature_disabled", `Not available on your plan: ${feature}`, { feature });
  }
}
