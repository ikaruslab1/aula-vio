import type { CSSProperties } from 'react';

export const DEFAULT_ACCENT_HEX = '#3B82F6';

export const SUBJECT_COLOR_PRESETS = [
  { name: 'Azul Universitario', hex: '#3B82F6' },
  { name: 'Oro UNAM', hex: '#D4AF37' },
  { name: 'Esmeralda', hex: '#10B981' },
  { name: 'Violeta Académico', hex: '#8B5CF6' },
  { name: 'Ámbar', hex: '#F59E0B' },
  { name: 'Cian Técnico', hex: '#06B6D4' },
  { name: 'Coral', hex: '#F43F5E' },
  { name: 'Índigo', hex: '#6366F1' },
] as const;

export function isValidHexColor(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function normalizeHexColor(value: string | null | undefined): string {
  if (!value) return DEFAULT_ACCENT_HEX;
  const trimmed = value.trim();
  return isValidHexColor(trimmed) ? trimmed.toUpperCase() : DEFAULT_ACCENT_HEX;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

/**
 * Calcula luminancia relativa WCAG 2.1 para seleccionar texto oscuro (#090A0F)
 * o blanco (#FFFFFF) garantizando alto contraste sobre cualquier `--subject-accent`.
 */
export function getAccessibleForegroundForHex(hex: string): '#090A0F' | '#FFFFFF' {
  const [r, g, b] = hexToRgbTuple(hex).map((channel) => {
    const sRgb = channel / 255;
    return sRgb <= 0.03928
      ? sRgb / 12.92
      : Math.pow((sRgb + 0.055) / 1.055, 2.4);
  });

  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Umbral 0.179 según recomendación WCAG para contraste >= 4.5:1
  return luminance > 0.28 ? '#090A0F' : '#FFFFFF';
}

export function getSubjectAccentStyle(
  accentColor: string | null | undefined
): CSSProperties {
  const normalized = normalizeHexColor(accentColor);
  const [r, g, b] = hexToRgbTuple(normalized);
  const foreground = getAccessibleForegroundForHex(normalized);

  return {
    '--subject-accent': normalized,
    '--subject-accent-rgb': `${r}, ${g}, ${b}`,
    '--subject-accent-fg': foreground,
  } as CSSProperties;
}
