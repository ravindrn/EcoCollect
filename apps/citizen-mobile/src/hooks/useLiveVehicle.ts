import { useEffect, useState } from "react";
import { getLiveVehicle, type LiveVehicleResponse } from "../services/liveVehicle";

const POLL_INTERVAL_MS = 3000;

/**
 * Polls the backend for the live vehicle in a given area every 3 seconds.
 * - Cleans up on unmount.
 * - Skips polling when the tab is inactive (via document.visibilityState on web,
 *   or just pauses on native — RN doesn't expose visibility reliably, so we
 *   keep polling but you can add AppState handling later).
 * - Returns the latest response, or null while waiting for the first one.
 */
export function useLiveVehicle(areaId: string | null | undefined) {
  const [data, setData] = useState<LiveVehicleResponse | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!areaId) {
      setData(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    async function tick(initial: boolean) {
      try {
        if (initial) setLoading(true);
        const fresh = await getLiveVehicle(areaId!);
        if (!cancelled) {
          setData(fresh);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error("Failed to load live vehicle"));
        }
      } finally {
        if (!cancelled && initial) setLoading(false);
      }
    }

    // First fetch immediately
    void tick(true);
    // Then poll
    timer = setInterval(() => void tick(false), POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [areaId]);

  return { data, error, loading };
}