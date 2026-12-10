import React from 'react';

export type SurfaceCardVariant = 'default' | 'elevated' | 'muted' | 'glass';
export type SurfaceCardPadding = 'none' | 'sm' | 'md' | 'lg';
export type SurfaceCardElement = 'div' | 'section' | 'article' | 'aside';

export interface SurfaceCardProps extends React.HTMLAttributes<HTMLElement> {
  variant?: SurfaceCardVariant;
  padding?: SurfaceCardPadding;
  interactive?: boolean;
  accentBorder?: boolean;
  as?: SurfaceCardElement;
  children: React.ReactNode;
}

const VARIANT_CLASS: Record<SurfaceCardVariant, string> = {
  default: 'surface-card-default',
  elevated: 'surface-card-elevated',
  muted: 'surface-card-muted',
  glass: 'surface-card-glass',
};

const PADDING_CLASS: Record<SurfaceCardPadding, string> = {
  none: 'p-0',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5',
};

/**
 * Adaptive Soft-Tactile / Glass Morphism container bound to CSS semantic tokens.
 * Automatically adapts contrast across Light, Dark, and custom `data-accent` themes
 * without per-card heavy GPU blur overhead.
 */
export const SurfaceCard: React.FC<SurfaceCardProps> = ({
  variant = 'default',
  padding = 'md',
  interactive = false,
  accentBorder = false,
  as: Component = 'div',
  className = '',
  children,
  ...rest
}) => {
  const classes = [
    'rounded-2xl',
    VARIANT_CLASS[variant],
    PADDING_CLASS[padding],
    accentBorder ? 'surface-card-accent-border' : '',
    interactive
      ? 'surface-card-interactive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Component className={classes} data-surface-variant={variant} {...rest}>
      {children}
    </Component>
  );
};

export default SurfaceCard;
