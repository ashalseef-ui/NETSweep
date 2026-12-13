import React from 'react';

interface MetricCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  badge?: string;
  highlight?: 'default' | 'online' | 'offline' | 'new' | 'accent';
  onClick?: () => void;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  subtext,
  badge,
  highlight = 'default',
  onClick
}) => {
  const accentColor =
    highlight === 'online'
      ? 'text-emerald-600 dark:text-emerald-400'
      : highlight === 'new'
      ? 'text-amber-600 dark:text-amber-400'
      : highlight === 'accent'
      ? 'nw-accent-text'
      : 'text-neutral-900 dark:text-neutral-100';

  return (
    <div
      onClick={onClick}
      className={`nw-surface nw-metric-card border p-3.5 transition-colors ${
        onClick ? 'cursor-pointer hover:bg-neutral-50/80 dark:hover:bg-white/[0.03]' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[11px] font-semibold tracking-wide text-neutral-500 dark:text-neutral-400">
          {label}
        </span>
        {badge && (
          <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
            {badge}
          </span>
        )}
      </div>
      <div className="flex items-baseline gap-2">
        <span className={`text-2xl font-bold tracking-tight font-mono tabular-nums ${accentColor}`}>
          {value}
        </span>
        {subtext && (
          <span className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
            {subtext}
          </span>
        )}
      </div>
    </div>
  );
};
