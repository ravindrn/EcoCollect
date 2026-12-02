const SRI_LANKA_OFFSET_MINUTES = 330;

// Get today's midnight in Sri Lanka as a UTC Date.
export function getSriLankaMidnight(now = new Date()): Date {
  const sriLankaTime = new Date(
    now.getTime() + SRI_LANKA_OFFSET_MINUTES * 60 * 1000,
  );

  return new Date(
    Date.UTC(
      sriLankaTime.getUTCFullYear(),
      sriLankaTime.getUTCMonth(),
      sriLankaTime.getUTCDate(),
    ) -
      SRI_LANKA_OFFSET_MINUTES * 60 * 1000,
  );
}