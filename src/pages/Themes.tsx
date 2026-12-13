import React, { useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { useNetwork } from '../context/NetworkContext';
import {
  ACCENT_OPTIONS,
  DensityMode,
  LAYOUT_OPTIONS,
  LayoutShellMode,
  RadiusMode,
  THEME_CATALOG,
  ThemePresetDefinition,
} from '../themes/themeCatalog';
import {
  ArrowRight,
  Check,
  Columns,
  Command,
  Layout,
  Monitor,
  Moon,
  Palette,
  PanelBottom,
  PanelLeft,
  PanelTop,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';

const LayoutSchematic: React.FC<{
  layout: LayoutShellMode;
  preset: ThemePresetDefinition;
  accentOverride?: string | null;
}> = ({ layout, preset, accentOverride }) => {
  const accent = accentOverride || preset.swatches.accent;
  const { canvas, surface, secondary, ink } = preset.swatches;
  const isLight = preset.colorMode === 'light';
  const borderCol = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.1)';
  const subtleBg = isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.06)';
  const radiusClass =
    preset.defaultRadius === 'sharp'
      ? 'rounded-[2px]'
      : preset.defaultRadius === 'soft'
      ? 'rounded-lg'
      : 'rounded';

  return (
    <div
      className="relative w-full h-28 overflow-hidden border p-2 flex flex-col gap-1.5 select-none transition-colors"
      style={{
        backgroundColor: canvas,
        borderColor: borderCol,
        borderRadius:
          preset.defaultRadius === 'sharp' ? 4 : preset.defaultRadius === 'soft' ? 12 : 8,
        backgroundImage:
          preset.id === 'tactical-amber'
            ? 'linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)'
            : preset.id === 'spatial-atlas'
            ? `radial-gradient(circle at 20% 20%, ${accent}22, transparent 55%), radial-gradient(circle at 80% 10%, ${secondary}28, transparent 55%)`
            : preset.id === 'prism-pulse'
            ? `radial-gradient(circle at 12% 15%, ${secondary}2a, transparent 48%), radial-gradient(circle at 85% 20%, ${accent}24, transparent 48%), radial-gradient(circle at 50% 90%, rgba(244,63,94,0.18), transparent 50%)`
            : undefined,
        backgroundSize: preset.id === 'tactical-amber' ? '14px 14px' : undefined,
      }}
    >
      {/* Top Ribbon Shell */}
      {layout === 'top-ribbon' ? (
        <>
          <div
            className={`h-5 w-full px-2 flex items-center justify-between border ${radiusClass}`}
            style={{ backgroundColor: surface, borderColor: borderCol }}
          >
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accent }} />
              <span className="w-8 h-1.5 rounded-xs" style={{ backgroundColor: ink, opacity: 0.7 }} />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-1.5 rounded-xs" style={{ backgroundColor: accent }} />
              <span className="w-5 h-1.5 rounded-xs" style={{ backgroundColor: subtleBg }} />
              <span className="w-5 h-1.5 rounded-xs" style={{ backgroundColor: subtleBg }} />
            </div>
            <span className="w-6 h-2.5 rounded-xs" style={{ backgroundColor: accent }} />
          </div>
          {preset.id === 'prism-pulse' ? (
            <div className="flex-1 grid grid-cols-3 gap-1.5">
              {[
                { col: '#10b981', col2: '#06b6d4' },
                { col: accent, col2: '#f43f5e' },
                { col: '#f59e0b', col2: '#ec4899' },
              ].map((dial, idx) => (
                <div
                  key={idx}
                  className={`border p-1.5 flex items-center justify-center relative ${radiusClass}`}
                  style={{ backgroundColor: surface, borderColor: borderCol }}
                >
                  <span
                    className="nw-aura-breathe absolute w-8 h-8 rounded-full"
                    style={{ backgroundColor: `${dial.col}24` }}
                  />
                  <span
                    className="nw-gauge-breathe w-7 h-7 rounded-full border-2 flex items-center justify-center"
                    style={{ borderColor: dial.col, borderTopColor: dial.col2 }}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dial.col2 }} />
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-3 gap-1.5">
              {[accent, secondary, ink].map((bar, idx) => (
                <div
                  key={idx}
                  className={`border p-1.5 flex flex-col justify-between ${radiusClass}`}
                  style={{ backgroundColor: surface, borderColor: borderCol }}
                >
                  <span className="w-8 h-1 rounded-xs" style={{ backgroundColor: ink, opacity: 0.35 }} />
                  <div className="flex items-end gap-0.5 h-6">
                    <span className="flex-1 h-3 rounded-xs" style={{ backgroundColor: bar, opacity: 0.45 }} />
                    <span className="flex-1 h-5 rounded-xs" style={{ backgroundColor: bar, opacity: 0.75 }} />
                    <span className="flex-1 h-4 rounded-xs" style={{ backgroundColor: bar, opacity: 0.9 }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="flex-1 flex gap-1.5 min-h-0">
          {/* Sidebar or Compact Rail */}
          {(layout === 'sidebar' || layout === 'rail-dock') && (
            <div
              className={`h-full border p-1.5 flex flex-col justify-between shrink-0 ${radiusClass} ${
                layout === 'rail-dock' ? 'w-6 items-center' : 'w-16'
              }`}
              style={{ backgroundColor: surface, borderColor: borderCol }}
            >
              <div className="space-y-1 w-full flex flex-col items-center">
                <div className="w-full flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: accent }} />
                  {layout === 'sidebar' && (
                    <span className="h-1.5 flex-1 rounded-xs" style={{ backgroundColor: ink, opacity: 0.7 }} />
                  )}
                </div>
                <div className="w-full h-px my-1" style={{ backgroundColor: borderCol }} />
                {[0, 1, 2, 3].map(i => (
                  <div
                    key={i}
                    className="w-full h-2 rounded-xs"
                    style={{
                      backgroundColor: i === 0 ? accent : subtleBg,
                      opacity: i === 0 ? 0.85 : 1,
                    }}
                  />
                ))}
              </div>
              <div className="w-full h-2 rounded-xs" style={{ backgroundColor: subtleBg }} />
            </div>
          )}

          {/* Main Workspace Area */}
          <div className="flex-1 flex flex-col gap-1.5 min-w-0">
            <div
              className={`h-4 px-2 border flex items-center justify-between ${radiusClass}`}
              style={{ backgroundColor: surface, borderColor: borderCol }}
            >
              <span className="w-12 h-1.5 rounded-xs" style={{ backgroundColor: ink, opacity: 0.5 }} />
              <span className="w-6 h-2 rounded-xs" style={{ backgroundColor: accent }} />
            </div>

            <div className="grid grid-cols-4 gap-1">
              {[0, 1, 2, 3].map(i => (
                <div
                  key={i}
                  className={`h-7 border p-1 flex flex-col justify-between ${radiusClass}`}
                  style={{ backgroundColor: surface, borderColor: borderCol }}
                >
                  <span className="w-4 h-1 rounded-xs" style={{ backgroundColor: ink, opacity: 0.35 }} />
                  <span
                    className="w-6 h-1.5 rounded-xs"
                    style={{ backgroundColor: i === 1 ? accent : secondary, opacity: 0.85 }}
                  />
                </div>
              ))}
            </div>

            <div
              className={`flex-1 border p-1.5 flex flex-col justify-between ${radiusClass}`}
              style={{ backgroundColor: surface, borderColor: borderCol }}
            >
              {preset.id === 'tactical-amber' ? (
                <div className="grid grid-cols-8 gap-0.5 flex-1 items-center">
                  {Array.from({ length: 16 }).map((_, idx) => (
                    <span
                      key={idx}
                      className="h-2.5 rounded-[1px]"
                      style={{
                        backgroundColor:
                          idx % 5 === 0 ? accent : idx % 3 === 0 ? secondary : subtleBg,
                        opacity: idx % 5 === 0 ? 0.9 : 0.75,
                      }}
                    />
                  ))}
                </div>
              ) : preset.id === 'spatial-atlas' ? (
                <div className="relative flex-1 flex items-center justify-center">
                  <span
                    className="w-4 h-4 rounded-full border"
                    style={{ borderColor: accent, backgroundColor: `${accent}25` }}
                  />
                  <span
                    className="absolute left-5 top-2 w-2 h-2 rounded-full"
                    style={{ backgroundColor: secondary }}
                  />
                  <span
                    className="absolute right-6 bottom-2 w-2 h-2 rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                  <span
                    className="absolute right-8 top-2 w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: ink, opacity: 0.6 }}
                  />
                </div>
              ) : preset.id === 'prism-pulse' ? (
                <div className="flex items-center justify-around flex-1">
                  {['#10b981', accent, '#f43f5e'].map((col, idx) => (
                    <span
                      key={idx}
                      className="nw-gauge-breathe w-5 h-5 rounded-full border-2"
                      style={{ borderColor: col, backgroundColor: `${col}18` }}
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-1 my-auto">
                  <div className="h-1.5 w-3/4 rounded-xs" style={{ backgroundColor: subtleBg }} />
                  <div className="h-1.5 w-1/2 rounded-xs" style={{ backgroundColor: subtleBg }} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom Dock Overlay */}
      {layout === 'floating-dock' && (
        <div
          className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-1 border flex items-center gap-1.5 shadow-lg"
          style={{
            backgroundColor: surface,
            borderColor: borderCol,
            borderRadius: 10,
            backdropFilter: 'blur(8px)',
          }}
        >
          {[accent, ink, secondary, ink, ink].map((dot, idx) => (
            <span
              key={idx}
              className="w-2.5 h-2.5 rounded-xs"
              style={{ backgroundColor: dot, opacity: idx === 0 ? 1 : 0.45 }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const Themes: React.FC = () => {
  const {
    themeId,
    activeTheme,
    setThemeId,
    layoutMode,
    setLayoutMode,
    accentId,
    setAccentId,
    density,
    setDensity,
    radiusMode,
    setRadiusMode,
    resetThemeDefaults,
  } = useTheme();
  const { devices, networkInfo, navigateTo } = useNetwork();
  const [appliedFlash, setAppliedFlash] = useState<string | null>(null);

  const onlineDevices = devices.filter(d => d.status === 'online');
  const activeAccentHex =
    ACCENT_OPTIONS.find(a => a.id === accentId)?.hex || activeTheme.defaultAccentHex;

  const isCustomized =
    layoutMode !== activeTheme.defaultLayout ||
    density !== activeTheme.defaultDensity ||
    radiusMode !== activeTheme.defaultRadius ||
    accentId !== 'theme-default';

  const handleSelectTheme = (preset: ThemePresetDefinition) => {
    setThemeId(preset.id, true);
    setAppliedFlash(preset.name);
    setTimeout(() => setAppliedFlash(null), 1800);
  };

  const layoutIcon = (id: LayoutShellMode) => {
    switch (id) {
      case 'sidebar':
        return <PanelLeft className="w-4 h-4" />;
      case 'rail-dock':
        return <Columns className="w-4 h-4" />;
      case 'top-ribbon':
        return <PanelTop className="w-4 h-4" />;
      case 'floating-dock':
        return <PanelBottom className="w-4 h-4" />;
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto space-y-4" style={{ padding: 'var(--nw-shell-pad)' }}>
      {/* Studio Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5 nw-accent-text" />
            <h2 className="text-xl font-bold tracking-tight font-[family-name:var(--font-display)] text-neutral-900 dark:text-neutral-100">
              Themes &amp; Workspace Architecture
            </h2>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Switch between {THEME_CATALOG.length} complete visual aesthetics and layout shells, or mix navigation docks, accent highlights, corner geometry, and density live.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {appliedFlash && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5 px-2.5 py-1.5 nw-surface border">
              <Check className="w-3.5 h-3.5" />
              <span>Activated {appliedFlash}</span>
            </span>
          )}

          {isCustomized && (
            <button
              onClick={() => resetThemeDefaults()}
              className="px-3 py-1.5 text-xs font-medium nw-surface border text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to {activeTheme.name} Defaults</span>
            </button>
          )}

          <button
            onClick={() => navigateTo('dashboard')}
            className="px-3.5 py-1.5 text-xs font-semibold text-white nw-accent-bg rounded-[var(--nw-radius)] hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
          >
            <span>Preview on Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Curated Theme Showcase Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            {THEME_CATALOG.length} Curated Command Center Themes
          </h3>
          <span className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
            Active: <strong className="text-neutral-900 dark:text-neutral-100">{activeTheme.name}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {THEME_CATALOG.map(preset => {
            const isSelected = themeId === preset.id;
            const effectiveLayout = isSelected ? layoutMode : preset.defaultLayout;
            const effectiveAccent = isSelected ? activeAccentHex : preset.defaultAccentHex;

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectTheme(preset)}
                className={`text-left nw-surface border p-4 transition-all duration-150 flex flex-col gap-3.5 group hover:shadow-md ${
                  isSelected ? 'ring-1' : 'hover:border-neutral-400 dark:hover:border-neutral-600'
                }`}
                style={
                  isSelected
                    ? {
                        borderColor: effectiveAccent,
                        boxShadow: `0 0 0 1px ${effectiveAccent}40`,
                      }
                    : undefined
                }
              >
                {/* Live Architectural Wireframe Preview */}
                <LayoutSchematic
                  layout={effectiveLayout}
                  preset={preset}
                  accentOverride={isSelected ? activeAccentHex : undefined}
                />

                {/* Theme Header + Mode */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold font-[family-name:var(--font-display)] text-neutral-900 dark:text-neutral-100">
                        {preset.name}
                      </span>
                      <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-1">
                        {preset.colorMode === 'light' ? (
                          <Sun className="w-3 h-3 text-amber-500" />
                        ) : (
                          <Moon className="w-3 h-3 text-sky-400" />
                        )}
                        {preset.colorMode === 'light' ? 'Daylight' : 'Dark'}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300 mt-0.5">
                      {preset.tagline}
                    </p>
                  </div>

                  <span
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-[var(--nw-radius)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 border ${
                      isSelected
                        ? 'text-white border-transparent'
                        : 'text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/70 group-hover:bg-neutral-200/70 dark:group-hover:bg-neutral-700/70'
                    }`}
                    style={isSelected ? { backgroundColor: effectiveAccent } : undefined}
                  >
                    {isSelected ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Active</span>
                      </>
                    ) : (
                      <span>Apply Theme</span>
                    )}
                  </span>
                </div>

                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  {preset.description}
                </p>

                {/* Signature Highlights & Palette Swatches */}
                <div className="pt-3 border-t border-neutral-200/70 dark:border-neutral-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-auto">
                  <ul className="space-y-1 text-[11px] text-neutral-600 dark:text-neutral-400">
                    {preset.signatureHighlights.map((item, idx) => (
                      <li key={idx} className="flex items-center gap-1.5">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: effectiveAccent }}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Swatch Strip */}
                  <div className="flex items-center gap-1.5 shrink-0" title="Theme Color Palette">
                    {[
                      { label: 'Canvas', hex: preset.swatches.canvas },
                      { label: 'Surface', hex: preset.swatches.surface },
                      { label: 'Accent', hex: effectiveAccent },
                      { label: 'Secondary', hex: preset.swatches.secondary },
                    ].map(sw => (
                      <span
                        key={sw.label}
                        className="w-5 h-5 rounded-full border border-neutral-300/60 dark:border-neutral-600/70 shadow-xs"
                        style={{ backgroundColor: sw.hex }}
                        title={`${sw.label}: ${sw.hex}`}
                      />
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive Layout & Token Studio */}
      <section className="nw-surface border p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-200/70 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 nw-accent-text" />
            <h3 className="text-sm font-bold font-[family-name:var(--font-display)] text-neutral-900 dark:text-neutral-100">
              Interactive Layout &amp; Token Mixer
            </h3>
          </div>
          <span className="text-xs text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-1.5">
            <Command className="w-3.5 h-3.5" />
            <span>Press Ctrl+K / ⌘K anytime to switch themes or jump pages</span>
          </span>
        </div>

        {/* 1. Navigation Shell Selector */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
            <Layout className="w-3.5 h-3.5 nw-accent-text" />
            <span>Navigation Shell Structure</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {LAYOUT_OPTIONS.map(opt => {
              const active = layoutMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayoutMode(opt.id)}
                  className={`p-3 border text-left rounded-[var(--nw-radius)] transition-all flex items-start gap-2.5 ${
                    active
                      ? 'bg-neutral-100/90 dark:bg-neutral-800/90 text-neutral-900 dark:text-white'
                      : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 text-neutral-600 dark:text-neutral-400'
                  }`}
                  style={active ? { borderColor: 'var(--nw-accent)' } : undefined}
                >
                  <span
                    className="p-1.5 rounded-[var(--nw-radius)] bg-neutral-200/60 dark:bg-neutral-900/80 shrink-0"
                    style={active ? { color: 'var(--nw-accent)' } : undefined}
                  >
                    {layoutIcon(opt.id)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                      <span>{opt.name}</span>
                      {active && <Check className="w-3 h-3 nw-accent-text shrink-0" />}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 leading-snug">
                      {opt.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Accent, Density & Corner Geometry Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 pt-2">
          {/* Accent Swatch Picker */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block">
              Accent Highlight Override
            </label>
            <div className="grid grid-cols-2 gap-2">
              {ACCENT_OPTIONS.map(opt => {
                const isActive = accentId === opt.id;
                const swatchColor = opt.hex || activeTheme.defaultAccentHex;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAccentId(opt.id)}
                    className={`px-2.5 py-2 border rounded-[var(--nw-radius)] text-xs flex items-center gap-2 transition-colors ${
                      isActive
                        ? 'bg-neutral-100 dark:bg-neutral-800 font-semibold text-neutral-900 dark:text-neutral-100'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                    }`}
                    style={isActive ? { borderColor: swatchColor } : undefined}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15 dark:border-white/20"
                      style={{ backgroundColor: swatchColor }}
                    />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interface Density */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block">
              Telemetry Density
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-[var(--nw-radius)]">
              {(
                [
                  { id: 'compact', label: 'Compact', sub: '16px pad' },
                  { id: 'balanced', label: 'Balanced', sub: '24px pad' },
                  { id: 'spacious', label: 'Spacious', sub: '32px pad' },
                ] as Array<{ id: DensityMode; label: string; sub: string }>
              ).map(item => {
                const active = density === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDensity(item.id)}
                    className={`px-2 py-2 rounded-[var(--nw-radius)] text-center transition-colors ${
                      active
                        ? 'nw-surface border shadow-xs font-semibold text-neutral-900 dark:text-white'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200'
                    }`}
                  >
                    <div className="text-xs">{item.label}</div>
                    <div className="text-[10px] font-mono opacity-70">{item.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Corner Geometry */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 block">
              Surface Corner Geometry
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-[var(--nw-radius)]">
              {(
                [
                  { id: 'sharp', label: 'Sharp', sub: '3px radius' },
                  { id: 'crisp', label: 'Crisp', sub: '8px radius' },
                  { id: 'soft', label: 'Soft', sub: '14px radius' },
                ] as Array<{ id: RadiusMode; label: string; sub: string }>
              ).map(item => {
                const active = radiusMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRadiusMode(item.id)}
                    className={`px-2 py-2 rounded-[var(--nw-radius)] text-center transition-colors ${
                      active
                        ? 'nw-surface border shadow-xs font-semibold text-neutral-900 dark:text-white'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200'
                    }`}
                  >
                    <div className="text-xs">{item.label}</div>
                    <div className="text-[10px] font-mono opacity-70">{item.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Live Telemetry Sandbox Preview (uses real discovered hosts) */}
      <section className="nw-surface border p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 nw-accent-text" />
            <h3 className="text-sm font-bold font-[family-name:var(--font-display)] text-neutral-900 dark:text-neutral-100">
              Live Engine Token Preview
            </h3>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono text-neutral-500 dark:text-neutral-400">
            <span>Theme: {activeTheme.id}</span>
            <span>·</span>
            <span>Shell: {layoutMode}</span>
            <span>·</span>
            <span>Accent: {activeAccentHex}</span>
          </div>
        </div>

        <div className="nw-canvas border border-neutral-200/80 dark:border-neutral-800 rounded-[var(--nw-radius)] p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="nw-surface border p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Active Subnet
              </div>
              <div className="text-base font-bold font-mono mt-1 text-neutral-900 dark:text-neutral-100">
                {networkInfo?.subnet || '192.168.1.0/24'}
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                {networkInfo?.interfaceName || 'Primary LAN'}
              </div>
            </div>

            <div className="nw-surface border p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Online Hosts
              </div>
              <div
                className="text-base font-bold font-mono mt-1 tabular-nums"
                style={{ color: 'var(--nw-accent)' }}
              >
                {onlineDevices.length} / {devices.length}
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                Live host count
              </div>
            </div>

            <div className="nw-surface border p-3.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Adaptive Dashboard
                </div>
                <div className="text-xs font-medium text-neutral-800 dark:text-neutral-200 mt-1">
                  {themeId === 'prism-pulse'
                    ? 'Breathing Gauges & Host Spectrum'
                    : themeId === 'tactical-amber'
                    ? 'IPv4 Matrix Heatmap'
                    : themeId === 'nordic-daylight'
                    ? 'Subnet & Trust Utilization'
                    : themeId === 'spatial-atlas'
                    ? 'Radial LAN Constellation'
                    : 'Balanced Telemetry Grid'}
                </div>
              </div>
              <Monitor className="w-5 h-5 nw-accent-text shrink-0" />
            </div>
          </div>

          {devices.length > 0 && (
            <div className="nw-surface border overflow-hidden">
              <div className="px-3.5 py-2 border-b border-neutral-200/70 dark:border-neutral-800 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center justify-between">
                <span>Live Sample Rows</span>
                <span className="font-mono">Showing {Math.min(3, devices.length)} hosts</span>
              </div>
              <div className="divide-y divide-neutral-200/60 dark:divide-neutral-800/70">
                {devices.slice(0, 3).map(dev => (
                  <div
                    key={dev.id}
                    className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            dev.status === 'online' ? 'var(--nw-accent)' : '#737373',
                        }}
                      />
                      <span className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                        {dev.customAlias || dev.name}
                      </span>
                      <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                        {dev.ip}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0 tabular-nums">
                      {dev.isLocalHost
                        ? 'local'
                        : dev.latencyMs != null
                        ? `${dev.latencyMs} ms`
                        : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
