/**
 * LoadError - short "could not load" block with a Retry button, so a failed
 * request never looks like an empty list.
 *
 * Props:
 *   onRetry  () => void
 *   message  string
 *   compact  boolean - inline banner instead of a centred block
 */
export default function LoadError({
  onRetry,
  message = "Could not load this. Please try again.",
  compact = false,
}) {
  return (
    <div
      role="alert"
      className={`load-error${compact ? " load-error--compact" : ""}`}
    >
      <p>{message}</p>
      <button type="button" onClick={onRetry} className="btn btn--primary">
        Retry
      </button>
    </div>
  );
}
