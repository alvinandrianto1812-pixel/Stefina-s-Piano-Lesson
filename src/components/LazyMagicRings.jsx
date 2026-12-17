import { lazy, Suspense } from "react";

// Purely decorative: if the chunk cannot load, show nothing instead of letting
// the error reach ErrorBoundary.
const MagicRings = lazy(() =>
  import("./MagicRings").catch(() => ({ default: () => null })),
);

/** MagicRings without three.js in the first load. Same props. */
export default function LazyMagicRings(props) {
  return (
    <Suspense fallback={null}>
      <MagicRings {...props} />
    </Suspense>
  );
}
