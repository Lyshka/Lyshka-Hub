import WebApp from '@twa-dev/sdk';

type Rgb = [number, number, number];

function parseColor(input?: string): Rgb | null {
  if (!input) {
    return null;
  }
  const value = input.trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) {
    return [
      Number.parseInt(value.slice(1, 3), 16),
      Number.parseInt(value.slice(3, 5), 16),
      Number.parseInt(value.slice(5, 7), 16),
    ];
  }
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return [
      Number.parseInt(value[1] + value[1], 16),
      Number.parseInt(value[2] + value[2], 16),
      Number.parseInt(value[3] + value[3], 16),
    ];
  }
  return null;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isDarkTheme(bg?: string): boolean {
  const rgb = parseColor(bg);
  if (!rgb) {
    return false;
  }
  return luminance(rgb) < 0.45;
}

const BG = {
  light: '#eef2f7',
  dark: '#080b11',
} as const;

function prefersDark(): boolean {
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  } catch {
    return false;
  }
}

export function applyAppTheme(params: { bg_color?: string } = {}) {
  const dark = params.bg_color ? isDarkTheme(params.bg_color) : prefersDark();
  const root = document.documentElement;
  const bg = dark ? BG.dark : BG.light;

  root.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', bg);

  try {
    WebApp.setBackgroundColor?.(bg as `#${string}`);
    WebApp.setHeaderColor?.(bg as `#${string}`);
    WebApp.setBottomBarColor?.(bg as `#${string}`);
  } catch {
    //
  }
}

export function bindThemeChanges() {
  const handler = () => {
    applyAppTheme(WebApp.themeParams);
  };
  WebApp.onEvent?.('themeChanged', handler);
  return () => {
    WebApp.offEvent?.('themeChanged', handler);
  };
}
