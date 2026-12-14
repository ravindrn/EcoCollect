import { useEffect, useState } from "react";
import {
  getDrivingRoute,
  type RouteGeometry,
  type RoutePoint,
} from "../services/directions";

export function useCollectionRoute(points: RoutePoint[]) {
  const [geometry, setGeometry] = useState<RouteGeometry | null>(null);
  const [error, setError] = useState<string | null>(null);

  const routeKey = points
    .map((point) => `${point.longitude},${point.latitude}`)
    .join(";");

  useEffect(() => {
    const controller = new AbortController();

    if (points.length < 2) {
      setGeometry(null);
      setError(null);
      return () => controller.abort();
    }

    setError(null);

    getDrivingRoute(points, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setGeometry(result);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setGeometry(null);
          setError(
            err instanceof Error ? err.message : "Could not load route.",
          );
        }
      });

    return () => controller.abort();
    // routeKey represents the actual route coordinates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  return { geometry, error };
}
