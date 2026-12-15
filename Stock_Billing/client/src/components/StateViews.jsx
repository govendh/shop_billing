export function LoadingState({ rows = 4, variant = 'table' }) {
  if (variant === 'cards') {
    return (
      <div className="skeleton-cards" role="status" aria-label="Loading content">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="skeleton-card">
            <div className="skeleton skeleton-line skeleton-sm" />
            <div className="skeleton skeleton-line skeleton-lg" />
            <div className="skeleton skeleton-line skeleton-md" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="skeleton-list" role="status" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton-row">
          <div className="skeleton skeleton-line skeleton-md" />
          <div className="skeleton skeleton-line skeleton-sm" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="state-box empty-state">
      <p className="state-title">{title}</p>
      {description && <p className="state-text">{description}</p>}
      {action && <div className="state-action">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="state-box error-state" role="alert">
      <p className="state-title">Something went wrong</p>
      <p className="state-text">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
