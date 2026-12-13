export type UiThemeId =
  | 'studio-obsidian'
  | 'tactical-amber'
  | 'nordic-daylight'
  | 'spatial-atlas'
  | 'prism-pulse';

export type LayoutShellMode =
  | 'sidebar'
  | 'rail-dock'
  | 'top-ribbon'
  | 'floating-dock';

export type AccentPresetId =
  | 'theme-default'
  | 'emerald'
  | 'amber'
  | 'cobalt'
  | 'teal'
  | 'violet'
  | 'coral'
  | 'crimson';

export type DensityMode = 'compact' | 'balanced' | 'spacious';
export type RadiusMode = 'sharp' | 'crisp' | 'soft';

export interface ThemePresetDefinition {
  id: UiThemeId;
  name: string;
  tagline: string;
  description: string;
  colorMode: 'dark' | 'light';
  defaultLayout: LayoutShellMode;
  defaultDensity: DensityMode;
  defaultRadius: RadiusMode;
  defaultAccentHex: string;
  swatches: {
    canvas: string;
    surface: string;
    accent: string;
    secondary: string;
    ink: string;
  };
  signatureHighlights: string[];
}

export const THEME_CATALOG: ThemePresetDefinition[] = [
  {
    id: 'studio-obsidian',
    name: 'Obsidian Classic',
    tagline: 'Balanced persistent sidebar workbench',
    description:
      'High-contrast dark graphite surfaces paired with precision emerald status highlights and a full 224px navigation rail.',
    colorMode: 'dark',
    defaultLayout: 'sidebar',
    defaultDensity: 'balanced',
    defaultRadius: 'crisp',
    defaultAccentHex: '#10b981',
    swatches: {
      canvas: '#09090b',
      surface: '#141417',
      accent: '#10b981',
      secondary: '#38bdf8',
      ink: '#f4f4f5',
    },
    signatureHighlights: [
      'Persistent 224px sidebar with live counts',
      'Balanced 5-card telemetry strip',
      'Classic neutral dark surfaces',
    ],
  },
  {
    id: 'tactical-amber',
    name: 'Tactical NOC',
    tagline: 'Aerospace grid with slim icon dock',
    description:
      'Matte carbon canvas with fine architectural grid hairlines, warm amber & ice-cyan highlights, sharp 2px edges, and a live IPv4 utilization matrix.',
    colorMode: 'dark',
    defaultLayout: 'rail-dock',
    defaultDensity: 'compact',
    defaultRadius: 'sharp',
    defaultAccentHex: '#f59e0b',
    swatches: {
      canvas: '#0d0f12',
      surface: '#15181e',
      accent: '#f59e0b',
      secondary: '#38bdf8',
      ink: '#f8fafc',
    },
    signatureHighlights: [
      '64px icon-only rail maximizes table width',
      'Interactive live IPv4 host heatmap on Overview',
      'High-density telemetry & sharp 2px geometry',
    ],
  },
  {
    id: 'nordic-daylight',
    name: 'Nordic Daylight',
    tagline: 'Swiss editorial light-mode top ribbon',
    description:
      'Alabaster studio paper with pure white hairline cards, Cobalt Blue & Mint Emerald accents, horizontal top navigation ribbon, and spacious reading rhythm.',
    colorMode: 'light',
    defaultLayout: 'top-ribbon',
    defaultDensity: 'spacious',
    defaultRadius: 'soft',
    defaultAccentHex: '#2563eb',
    swatches: {
      canvas: '#f6f7f9',
      surface: '#ffffff',
      accent: '#2563eb',
      secondary: '#059669',
      ink: '#0f172a',
    },
    signatureHighlights: [
      'Zero sidebar — horizontal top ribbon navigation',
      'Crisp alabaster & white daylight legibility',
      'VLAN capacity & trust breakdown bar on Overview',
    ],
  },
  {
    id: 'spatial-atlas',
    name: 'Spatial Midnight',
    tagline: 'Translucent glass & floating bottom dock',
    description:
      'Deep midnight indigo atmosphere with frosted glass panels, bioluminescent teal highlights, a centered floating navigation dock, and live radial topology preview.',
    colorMode: 'dark',
    defaultLayout: 'floating-dock',
    defaultDensity: 'balanced',
    defaultRadius: 'soft',
    defaultAccentHex: '#14f1d9',
    swatches: {
      canvas: '#060918',
      surface: '#101733',
      accent: '#14f1d9',
      secondary: '#818cf8',
      ink: '#f1f5f9',
    },
    signatureHighlights: [
      'Centered floating glass navigation dock',
      'Interactive radial LAN constellation on Overview',
      'Translucent frosted surfaces & luminous borders',
    ],
  },
  {
    id: 'prism-pulse',
    name: 'Prism Pulse',
    tagline: 'Bright chromatic daylight & breathing gauges',
    description:
      'Energized luminous canvas with crisp daylight white cards, vivid violet-cyan-coral accents, live breathing radial gauges, and an interactive host spectrum.',
    colorMode: 'light',
    defaultLayout: 'top-ribbon',
    defaultDensity: 'balanced',
    defaultRadius: 'soft',
    defaultAccentHex: '#7c3aed',
    swatches: {
      canvas: '#f4f7ff',
      surface: '#ffffff',
      accent: '#7c3aed',
      secondary: '#06b6d4',
      ink: '#0f172a',
    },
    signatureHighlights: [
      'Interactive breathing radial gauges on Overview',
      'Vivid chromatic spectrum host filter cards',
      'Bright luminous daylight with WCAG contrast',
    ],
  },
];

export const LAYOUT_OPTIONS: Array<{
  id: LayoutShellMode;
  name: string;
  description: string;
}> = [
  {
    id: 'sidebar',
    name: 'Full Sidebar',
    description: '224px vertical rail with live counters',
  },
  {
    id: 'rail-dock',
    name: 'Slim Icon Rail',
    description: '64px compact dock for wide tables',
  },
  {
    id: 'top-ribbon',
    name: 'Top Ribbon',
    description: 'Single-row horizontal navigation bar',
  },
  {
    id: 'floating-dock',
    name: 'Floating Dock',
    description: 'Bottom centered frosted app dock',
  },
];

export const ACCENT_OPTIONS: Array<{
  id: AccentPresetId;
  label: string;
  hex: string | null;
}> = [
  { id: 'theme-default', label: 'Theme Native', hex: null },
  { id: 'emerald', label: 'Emerald', hex: '#10b981' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'cobalt', label: 'Cobalt', hex: '#2563eb' },
  { id: 'teal', label: 'Bioluminescent', hex: '#14f1d9' },
  { id: 'violet', label: 'Electric Violet', hex: '#7c3aed' },
  { id: 'coral', label: 'Prism Coral', hex: '#f43f5e' },
  { id: 'crimson', label: 'Signal Red', hex: '#ef4444' },
];

export function getThemeDefinition(id: UiThemeId): ThemePresetDefinition {
  return THEME_CATALOG.find(t => t.id === id) || THEME_CATALOG[0];
}
