import React from 'react';

interface ResourceGaugeProps {
  label: string;
  used: number;
  total: number;
  unit?: string;
  color?: string;
}

export const RadialGauge: React.FC<ResourceGaugeProps> = ({ label, used, total, unit = 'IPs', color = '#10b981' }) => {
  const percentage = Math.min(100, Math.max(0, Math.round((used / Math.max(1, total)) * 100)));
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  return (
    <div className="nw-surface border border-neutral-200 dark:border-neutral-800 rounded-md p-4 flex items-center justify-between gap-4">
      <div>
        <div className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">{label}</div>
        <div className="text-lg font-bold font-mono text-neutral-900 dark:text-neutral-100 mt-1 tabular-nums">
          {used} / {total} <span className="text-xs font-sans font-normal text-neutral-400">{unit}</span>
        </div>
        <div className="text-[11px] text-neutral-400 mt-0.5">{percentage}% allocation saturation</div>
      </div>

      <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
        <svg className="w-20 h-20 transform -rotate-90">
          <circle
            cx="40"
            cy="40"
            r={radius}
            stroke="currentColor"
            strokeWidth="6"
            className="text-neutral-200 dark:text-neutral-800"
            fill="transparent"
          />
          <circle
            cx="40"
            cy="40"
            r={radius}
            stroke={color}
            strokeWidth="6"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            fill="transparent"
            style={{ transition: 'stroke-dashoffset 0.6s ease-in-out' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-mono text-xs font-bold text-neutral-800 dark:text-neutral-200 tabular-nums">
          {percentage}%
        </div>
      </div>
    </div>
  );
};

export const LinearGauge: React.FC<ResourceGaugeProps> = ({ label, used, total, unit = 'hosts' }) => {
  const percentage = Math.min(100, Math.max(0, Math.round((used / Math.max(1, total)) * 100)));

  return (
    <div className="nw-surface border border-neutral-200 dark:border-neutral-800 rounded-md p-4 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider text-[11px]">
          {label}
        </span>
        <span className="font-mono font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
          {used} / {total} {unit} ({percentage}%)
        </span>
      </div>
      <div className="w-full h-2.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full nw-accent-bg transition-all duration-500"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};
