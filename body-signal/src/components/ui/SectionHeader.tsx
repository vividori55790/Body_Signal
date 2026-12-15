import React from 'react';

export interface SectionHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  count?: number;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Predictable section heading bar used inside PageShell across Hub, Detail, and Form screens.
 */
export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  count,
  icon,
  action,
  className = '',
}) => {
  return (
    <div className={`flex items-center justify-between gap-2 flex-wrap ${className}`}>
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {icon && <span className="shrink-0 text-semantic-accent">{icon}</span>}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h2 className="text-fluid-section font-extrabold tracking-tight text-slate-800 dark:text-slate-100">
              {title}
            </h2>
            {typeof count === 'number' && (
              <span className="ui-badge bg-semantic-accent-soft">{count}</span>
            )}
          </div>
          {subtitle && (
            <p className="text-fluid-meta text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0 max-w-full">{action}</div>}
    </div>
  );
};

export default SectionHeader;
