import React from 'react';
import { ArrowUpRight, ArrowDownRight, Activity } from 'lucide-react';

interface MetricCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  delta?: string;
  deltaType?: 'positive' | 'negative' | 'neutral';
  status?: 'normal' | 'warning' | 'critical';
  sparklinePoints?: number[];
  icon?: React.ReactNode;
  onClick?: () => void;
  highlight?: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  subtext,
  delta,
  deltaType = 'neutral',
  status = 'normal',
  sparklinePoints = [30, 45, 38, 55, 48, 65, 59, 75, 70, 85],
  icon,
  onClick,
}) => {
  const getBorderGlow = () => {
    if (status === 'critical') return 'border-red-500/80 shadow-lg shadow-red-500/20 animate-pulse';
    if (status === 'warning') return 'border-amber-500/80 shadow-lg shadow-amber-500/20 animate-pulse';
    return 'border-neutral-200 dark:border-neutral-800';
  };

  const min = Math.min(...sparklinePoints);
  const max = Math.max(...sparklinePoints);
  const range = max - min || 1;
  const width = 120;
  const height = 32;

  const points = sparklinePoints
    .map((p, i) => {
      const x = (i / (sparklinePoints.length - 1)) * width;
      const y = height - ((p - min) / range) * (height - 6) - 3;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div
      onClick={onClick}
      className={`nw-surface border rounded-md p-4 transition-all duration-300 relative overflow-hidden ${
        onClick ? 'cursor-pointer hover:border-emerald-500/50 hover:shadow-md' : ''
      } ${getBorderGlow()}`}
    >
      {status !== 'normal' && (
        <div className={`absolute top-0 left-0 right-0 h-1 ${status === 'critical' ? 'bg-red-500' : 'bg-amber-500'}`} />
      )}
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">{label}</span>
        {icon && <div className="text-neutral-400">{icon}</div>}
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <div>
          <div className="text-2xl font-bold font-mono text-neutral-900 dark:text-neutral-100 tabular-nums">
            {value}
          </div>
          {subtext && <div className="text-[11px] text-neutral-400 mt-0.5">{subtext}</div>}
        </div>

        {/* Sparkline & Delta */}
        <div className="flex flex-col items-end shrink-0">
          {delta && (
            <div className={`flex items-center gap-0.5 text-[11px] font-mono font-medium ${
              deltaType === 'positive' ? 'text-emerald-600 dark:text-emerald-400' :
              deltaType === 'negative' ? 'text-red-600 dark:text-red-400' : 'text-neutral-500'
            }`}>
              {deltaType === 'positive' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
              <span>{delta}</span>
            </div>
          )}
          <svg width={width} height={height} className="overflow-visible mt-1 opacity-80">
            <polyline
              fill="none"
              stroke={status === 'critical' ? '#ef4444' : status === 'warning' ? '#f59e0b' : 'var(--nw-accent, #10b981)'}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={points}
            />
          </svg>
        </div>
      </div>
    </div>
  );
};
