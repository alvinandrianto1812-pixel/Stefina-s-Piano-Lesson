/** Suspense fallback for lazily loaded portals. */
export default function PageLoader() {
  return (
    <div className="page-loader" role="status">
      <span className="page-loader__note" aria-hidden="true">
        ♪
      </span>
      Loading…
    </div>
  );
}
