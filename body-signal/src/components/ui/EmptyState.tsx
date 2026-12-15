import React from 'react';
import { SurfaceCard } from './SurfaceCard';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Unified empty-state presentation built on standard Layer-1 glass SurfaceCard
 * (auto-downgrades to Layer-2 flush translucent via CSS if ever nested inside another glass card).
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <SurfaceCard
      variant="default"
      padding="lg"
      className={`text-center flex flex-col items-center justify-center gap-2.5 ${className}`}
    >
      {icon && (
        <div className="w-11 h-11 rounded-2xl bg-semantic-accent-soft flex items-center justify-center">
          {icon}
        </div>
      )}
      <div className="space-y-1 max-w-xs w-full">
        <p className="text-fluid-body font-bold text-slate-800 dark:text-slate-100">{title}</p>
        {description && (
          <p className="text-fluid-meta text-[var(--on-surface-muted)] leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </SurfaceCard>
  );
};

export default EmptyState;
