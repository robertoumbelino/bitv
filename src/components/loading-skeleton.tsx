export function LoadingSkeleton() {
  return (
    <div
      className="loading-skeleton page-container"
      role="status"
      aria-label="Carregando conteúdo"
    >
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-hero" />
      <div className="skeleton-cards">
        {Array.from({ length: 6 }, (_, i) => (
          <div className="skeleton" key={i} />
        ))}
      </div>
    </div>
  );
}
