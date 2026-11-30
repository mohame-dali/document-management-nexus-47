import { describe, it, expect } from 'vitest';
import { resolveSafeLogoUrl } from './logoUrl';

describe('resolveSafeLogoUrl', () => {
  it('returns null for null, undefined, empty, and whitespace-only strings', () => {
    expect(resolveSafeLogoUrl(null)).toBeNull();
    expect(resolveSafeLogoUrl(undefined)).toBeNull();
    expect(resolveSafeLogoUrl('')).toBeNull();
    expect(resolveSafeLogoUrl('   ')).toBeNull();
  });

  it('rejects stray single characters and single-char relative stubs like "e" or "/e"', () => {
    expect(resolveSafeLogoUrl('e')).toBeNull();
    expect(resolveSafeLogoUrl('/e')).toBeNull();
    expect(resolveSafeLogoUrl('/1')).toBeNull();
    expect(resolveSafeLogoUrl('logo.png')).toBeNull();
    expect(resolveSafeLogoUrl('javascript:alert(1)')).toBeNull();
  });

  it('accepts valid absolute http/https URLs and data:image/ URIs', () => {
    expect(resolveSafeLogoUrl('https://cdn.example.com/logo.png')).toBe('https://cdn.example.com/logo.png');
    expect(resolveSafeLogoUrl('http://localhost:5000/uploads/logo.png')).toBe('http://localhost:5000/uploads/logo.png');
    expect(resolveSafeLogoUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('accepts valid relative asset paths starting with /', () => {
    expect(resolveSafeLogoUrl('/uploads/organization/logo.png')).toContain('/uploads/organization/logo.png');
  });
});
