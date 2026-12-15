import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export interface PageShellProps {
  /** Primary page title displayed in the standard top header slot. */
  title?: React.ReactNode;
  /** Optional secondary subtitle under the title. */
  subtitle?: React.ReactNode;
  /** Route path or callback for the standard top-left back button. */
  backTo?: string | (() => void);
  /** Accessible label for the back button. */
  backLabel?: string;
  /** Optional 1-2 secondary actions aligned to the top-right of the header. */
  headerActions?: React.ReactNode;
  /** Optional custom header slot replacing the standard title bar. */
  header?: React.ReactNode;
  /** Optional sticky sub-header slot (tabs, filter chips, segmented controls). */
  subHeader?: React.ReactNode;
  /** Optional sticky bottom CTA bar positioned cleanly above the bottom navigation. */
  stickyFooter?: React.ReactNode;
  /** Additional classes for the main content container. */
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * Predictable 4-slot mobile page frame (`header` / `subHeader` / `children` / `stickyFooter`).
 * Enforces consistent horizontal rhythm, safe-area spacing, bottom-nav clearance,
 * and 200%+ font-scale wrapping across all Bignal v3 screens.
 */
export const PageShell: React.FC<PageShellProps> = ({
  title,
  subtitle,
  backTo,
  backLabel = 'Back',
  headerActions,
  header,
  subHeader,
  stickyFooter,
  contentClassName = '',
  children,
}) => {
  const navigate = useNavigate();

  const handleBack = () => {
    if (!backTo) return;
    if (typeof backTo === 'function') {
      backTo();
      return;
    }
    navigate(backTo);
  };

  const hasHeader = Boolean(header || title || backTo || headerActions);
  const hasStickyTop = hasHeader || Boolean(subHeader);

  return (
    <div className="min-h-full w-full flex flex-col">
      {hasStickyTop && (
        <div className="sticky top-0 z-30 surface-card-glass border-x-0 border-t-0 rounded-none">
          {hasHeader && (
            <header className="px-4 py-3">
              {header ?? (
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 min-h-[2.25rem]">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {backTo && (
                      <button
                        type="button"
                        onClick={handleBack}
                        aria-label={backLabel}
                        className="shrink-0 -ml-1.5 min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
                      >
                        <ArrowLeft size={20} />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      {title && (
                        <h1 className="text-fluid-title font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
                          {title}
                        </h1>
                      )}
                      {subtitle && (
                        <p className="text-fluid-meta text-slate-500 dark:text-slate-400 mt-0.5">
                          {subtitle}
                        </p>
                      )}
                    </div>
                  </div>
                  {headerActions && (
                    <div className="shrink-0 flex items-center gap-1.5 flex-wrap justify-end max-w-full">
                      {headerActions}
                    </div>
                  )}
                </div>
              )}
            </header>
          )}

          {subHeader && (
            <div className="px-4 pb-2.5 pt-0.5 border-t border-slate-200/50 dark:border-slate-800/60">
              {subHeader}
            </div>
          )}
        </div>
      )}

      <div
        className={`flex-1 w-full px-4 pt-4 space-y-4 ${
          stickyFooter ? 'pb-40' : 'pb-28'
        } ${contentClassName}`}
      >
        {children}
      </div>

      {stickyFooter && (
        <div
          data-testid="page-shell-sticky-footer"
          className="fixed bottom-16 left-0 right-0 z-30 pointer-events-none"
        >
          <div className="max-w-md mx-auto px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pointer-events-auto">
            <div className="surface-card-glass rounded-2xl p-2.5">{stickyFooter}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PageShell;
