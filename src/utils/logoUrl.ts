/**
 * Resolves an organization logo URL safely for <img> rendering.
 * Rejects empty values, stray characters (e.g. "e"), or invalid schemes
 * so broken <img> elements never render in headers or printable sheets.
 */
export function resolveSafeLogoUrl(rawLogo?: string | null): string | null {
  if (typeof rawLogo !== 'string') return null;
  const trimmed = rawLogo.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }

  if (trimmed.startsWith('/') && trimmed.length > 1) {
    // Reject single-segment non-asset stubs like "/e" without path depth or extension
    if (/^\/[a-zA-Z0-9_-]$/.test(trimmed)) {
      return null;
    }
    const apiUrl = import.meta.env.VITE_API_URL || '';
    const baseOrigin = apiUrl.replace(/\/api\/?$/, '');
    return `${baseOrigin}${trimmed}`;
  }

  return null;
}
