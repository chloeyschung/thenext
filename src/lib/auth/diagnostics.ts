// Strict allowlists: never serialize an Error, OAuth body, adapter args or raw message/stack.
const TYPES = new Set(["AuthError", "CallbackRouteError", "AdapterError", "SessionTokenError", "OAuthProfileParseError", "OAuthCallbackError", "OAuthSignInError", "OAuthAccountNotLinked", "AccessDenied", "InvalidCheck", "MissingSecret", "MissingAdapter", "MissingAdapterMethods", "SignOutError", "JWTSessionError", "UntrustedHost", "UnknownAction", "Configuration", "Verification"]);
const NAMES = new Set(["Error", "TypeError", "SyntaxError", "ResponseBodyError", "OperationProcessingError", "AuthorizationResponseError", "UnsupportedOperationError", "WWWAuthenticateChallengeError", "DrizzleQueryError", "DatabaseError"]);
const CODES = new Set(["OAUTH_RESPONSE_BODY_ERROR", "OAUTH_INVALID_RESPONSE", "OAUTH_INVALID_REQUEST", "OAUTH_RESPONSE_IS_NOT_JSON", "OAUTH_RESPONSE_IS_NOT_CONFORM", "OAUTH_PARSE_ERROR", "OAUTH_AUTHORIZATION_RESPONSE_ERROR", "OAUTH_UNSUPPORTED_OPERATION", "OAUTH_WWW_AUTHENTICATE_CHALLENGE", "OAUTH_HTTP_REQUEST_FORBIDDEN", "OAUTH_REQUEST_PROTOCOL_FORBIDDEN", "OAUTH_JWT_TIMESTAMP_CHECK_FAILED", "OAUTH_JWT_CLAIM_COMPARISON_FAILED", "OAUTH_JSON_ATTRIBUTE_COMPARISON_FAILED", "OAUTH_KEY_SELECTION_FAILED", "OAUTH_MISSING_SERVER_METADATA", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "23502", "23503", "23505", "42P01", "42703", "28P01", "08006"]);
const OAUTH_ERRORS = new Set(["invalid_request", "invalid_client", "invalid_grant", "unauthorized_client", "unsupported_grant_type", "invalid_scope", "access_denied", "server_error", "temporarily_unavailable"]);
function record(value: unknown): Record<string, unknown> { return value && typeof value === "object" ? value as Record<string, unknown> : {}; }
function allowed(value: unknown, values: Set<string>) { return typeof value === "string" && values.has(value) ? value : undefined; }
export function safeAuthDiagnostic(error: unknown) {
  const outer = record(error);
  const inner = record(record(outer.cause).err);
  const nested = record(inner.cause);
  const locations: string[] = [];
  if (typeof inner.stack === "string") {
    const patterns: [RegExp, string][] = [
      [/@auth\/core\/lib\/actions\/callback\/oauth\/callback\.js:(\d{1,6}):(\d{1,6})/g, "auth-oauth-callback"],
      [/oauth4webapi\/build\/index\.js:(\d{1,6}):(\d{1,6})/g, "oauth4webapi"],
      [/\.next\/server\/chunks\/[^\s?():]{1,160}\.js:(\d{1,6}):(\d{1,6})/g, "server-chunk"],
    ];
    for (const [pattern, label] of patterns) for (const match of inner.stack.slice(0, 8192).matchAll(pattern)) locations.push(`${label}:${match[1]}:${match[2]}`);
  }
  // Known message categories only; no substring of the original message is returned.
  let message;
  if (typeof inner.message === "string") {
    if (inner.message.includes("unexpected HTTP status code")) message = "unexpected-http-status";
    else if (inner.message.includes("fetch failed")) message = "fetch-failed";
    else if (inner.message.includes("state cookie")) message = "state-cookie-check";
    else if (inner.message.includes("JSON")) message = "json-processing";
  }
  return {
    type: allowed(outer.type, TYPES) ?? "AuthError",
    causeName: allowed(inner.name, NAMES),
    code: allowed(inner.code, CODES) ?? allowed(nested.code, CODES),
    oauthError: allowed(inner.error, OAUTH_ERRORS),
    status: Number.isInteger(inner.status) && Number(inner.status) >= 100 && Number(inner.status) <= 599 ? inner.status : undefined,
    message,
    locations: [...new Set(locations)].slice(0, 4),
  };
}
