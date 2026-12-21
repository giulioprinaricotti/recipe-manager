/**
 * Client-safe validation for relative callbackUrl query parameters
 * (e.g. `/login?callbackUrl=/oauth/authorize?...`) to prevent open redirects.
 */
export function getSafeCallbackUrl(
  callbackUrl: string | null | undefined,
  fallback = "/recipes"
): string {
  if (!callbackUrl) return fallback;
  const trimmed = callbackUrl.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback;
  }
  return trimmed;
}
