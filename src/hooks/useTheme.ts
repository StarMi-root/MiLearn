import { useEffect, useState } from 'react';
import type { ThemeMode, VisualTheme } from '../types';

const THEME_COLORS: Record<VisualTheme, { light: string; dark: string }> = {
  default: { light: '#F8F9FF', dark: '#121317' },
  cyberpunk: { light: '#f4f1ff', dark: '#08060f' },
  steampunk: { light: '#f2e8d5', dark: '#17110b' },
};

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

export function useTheme(
  mode: ThemeMode,
  visualTheme: VisualTheme = 'default',
  enabled = true,
) {
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => resolveTheme(mode));

  useEffect(() => {
    if (!enabled) return;
    const apply = () => {
      const next = resolveTheme(mode);
      const root = document.documentElement;
      setResolved(next);
      root.dataset.theme = next;
      root.dataset.visualTheme = visualTheme;
      root.style.colorScheme = next;
      try {
        localStorage.setItem('mileen-theme', mode);
        localStorage.setItem('mileen-visual-theme', visualTheme);
      } catch {
        // Storage may be unavailable in some private browsing modes.
      }
      const palette = THEME_COLORS[visualTheme] ?? THEME_COLORS.default;
      const lightColor = palette.light;
      const darkColor = palette.dark;
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
        const media = meta.getAttribute('media');
        if (media?.includes('dark')) meta.setAttribute('content', darkColor);
        else if (media?.includes('light')) meta.setAttribute('content', lightColor);
        else meta.setAttribute('content', next === 'dark' ? darkColor : lightColor);
      });
    };
    apply();

    if (mode !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [enabled, mode, visualTheme]);

  return resolved;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    onChange();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
