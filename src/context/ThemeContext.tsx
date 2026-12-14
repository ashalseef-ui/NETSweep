import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  ACCENT_OPTIONS,
  AccentPresetId,
  DensityMode,
  LayoutShellMode,
  RadiusMode,
  THEME_CATALOG,
  ThemePresetDefinition,
  UiThemeId,
  getThemeDefinition,
} from '../themes/themeCatalog';

type ThemeColorMode = 'dark' | 'light';

interface ThemeContextType {
  theme: ThemeColorMode;
  setTheme: (theme: ThemeColorMode) => void;
  toggleTheme: () => void;

  themeId: UiThemeId;
  activeTheme: ThemePresetDefinition;
  setThemeId: (id: UiThemeId, applyDefaults?: boolean) => void;

  layoutMode: LayoutShellMode;
  setLayoutMode: (mode: LayoutShellMode) => void;

  accentId: AccentPresetId;
  setAccentId: (accent: AccentPresetId) => void;

  density: DensityMode;
  setDensity: (density: DensityMode) => void;

  radiusMode: RadiusMode;
  setRadiusMode: (radius: RadiusMode) => void;

  resetThemeDefaults: (id?: UiThemeId) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const VALID_THEMES = new Set<UiThemeId>(THEME_CATALOG.map(t => t.id));

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themeId, setThemeIdState] = useState<UiThemeId>(() => {
    const saved = (localStorage.getItem('seefscan-theme-preset') || localStorage.getItem('netwatch-theme-preset')) as UiThemeId | null;
    if (saved && VALID_THEMES.has(saved)) return saved;
    const legacy = localStorage.getItem('seefscan-theme') || localStorage.getItem('netwatch-theme');
    if (legacy === 'light') return 'nordic-daylight';
    return 'studio-obsidian';
  });

  const [colorMode, setColorMode] = useState<ThemeColorMode>(() => {
    const savedPreset = (localStorage.getItem('seefscan-theme-preset') || localStorage.getItem('netwatch-theme-preset')) as UiThemeId | null;
    if (savedPreset && VALID_THEMES.has(savedPreset)) {
      const savedMode = localStorage.getItem('seefscan-theme') || localStorage.getItem('netwatch-theme');
      if (savedMode === 'light' || savedMode === 'dark') return savedMode;
      return getThemeDefinition(savedPreset).colorMode;
    }
    const legacy = localStorage.getItem('seefscan-theme') || localStorage.getItem('netwatch-theme');
    if (legacy === 'light' || legacy === 'dark') return legacy;
    return 'dark';
  });

  const [layoutMode, setLayoutModeState] = useState<LayoutShellMode>(() => {
    const saved = (localStorage.getItem('seefscan-layout-mode') || localStorage.getItem('netwatch-layout-mode')) as LayoutShellMode | null;
    if (saved && ['sidebar', 'rail-dock', 'top-ribbon', 'floating-dock'].includes(saved)) {
      return saved;
    }
    return getThemeDefinition(themeId).defaultLayout;
  });

  const [accentId, setAccentIdState] = useState<AccentPresetId>(() => {
    const saved = (localStorage.getItem('seefscan-accent') || localStorage.getItem('netwatch-accent')) as AccentPresetId | null;
    if (saved && ACCENT_OPTIONS.some(a => a.id === saved)) return saved;
    return 'theme-default';
  });

  const [density, setDensityState] = useState<DensityMode>(() => {
    const saved = (localStorage.getItem('seefscan-density') || localStorage.getItem('netwatch-density')) as DensityMode | null;
    if (saved && ['compact', 'balanced', 'spacious'].includes(saved)) return saved;
    return getThemeDefinition(themeId).defaultDensity;
  });

  const [radiusMode, setRadiusModeState] = useState<RadiusMode>(() => {
    const saved = (localStorage.getItem('seefscan-radius') || localStorage.getItem('netwatch-radius')) as RadiusMode | null;
    if (saved && ['sharp', 'crisp', 'soft'].includes(saved)) return saved;
    return getThemeDefinition(themeId).defaultRadius;
  });

  const activeTheme = getThemeDefinition(themeId);

  useEffect(() => {
    const root = document.documentElement;
    if (colorMode === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }

    root.setAttribute('data-ui-theme', themeId);
    root.setAttribute('data-layout', layoutMode);
    root.setAttribute('data-density', density);
    root.setAttribute('data-radius', radiusMode);

    const accentOverride = ACCENT_OPTIONS.find(a => a.id === accentId)?.hex;
    const resolvedAccent = accentOverride || activeTheme.defaultAccentHex;
    root.style.setProperty('--nw-accent', resolvedAccent);

    localStorage.setItem('seefscan-theme', colorMode);
    localStorage.setItem('seefscan-theme-preset', themeId);
    localStorage.setItem('seefscan-layout-mode', layoutMode);
    localStorage.setItem('seefscan-accent', accentId);
    localStorage.setItem('seefscan-density', density);
    localStorage.setItem('seefscan-radius', radiusMode);
  }, [colorMode, themeId, layoutMode, accentId, density, radiusMode, activeTheme.defaultAccentHex]);

  const setTheme = (next: ThemeColorMode) => {
    setColorMode(next);
    const currentDef = getThemeDefinition(themeId);
    if (next === 'light' && currentDef.colorMode !== 'light') {
      setThemeIdState('prism-pulse');
    } else if (next === 'dark' && currentDef.colorMode !== 'dark') {
      setThemeIdState('studio-obsidian');
    }
  };

  const toggleTheme = () => {
    setTheme(colorMode === 'dark' ? 'light' : 'dark');
  };

  const setThemeId = (id: UiThemeId, applyDefaults = true) => {
    const def = getThemeDefinition(id);
    setThemeIdState(id);
    setColorMode(def.colorMode);
    if (applyDefaults) {
      setLayoutModeState(def.defaultLayout);
      setDensityState(def.defaultDensity);
      setRadiusModeState(def.defaultRadius);
      setAccentIdState('theme-default');
    }
  };

  const resetThemeDefaults = (id?: UiThemeId) => {
    const def = getThemeDefinition(id || themeId);
    setThemeIdState(def.id);
    setColorMode(def.colorMode);
    setLayoutModeState(def.defaultLayout);
    setDensityState(def.defaultDensity);
    setRadiusModeState(def.defaultRadius);
    setAccentIdState('theme-default');
  };

  return (
    <ThemeContext.Provider
      value={{
        theme: colorMode,
        setTheme,
        toggleTheme,
        themeId,
        activeTheme,
        setThemeId,
        layoutMode,
        setLayoutMode: setLayoutModeState,
        accentId,
        setAccentId: setAccentIdState,
        density,
        setDensity: setDensityState,
        radiusMode,
        setRadiusMode: setRadiusModeState,
        resetThemeDefaults,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
