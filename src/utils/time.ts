export function nowIso(): string {
  return new Date().toISOString();
}

// Clamped at 0, so a clock that jumped backwards doesn't report a negative age.
export function ageMs(iso: string): number {
  return Math.max(0, Date.now() - new Date(iso).getTime());
}

// Precision drops as the number grows. Nobody needs milliseconds on a three-hour figure.
export function formatDuration(milliseconds: number): string {
  if (milliseconds < 1_000) return `${Math.max(1, Math.round(milliseconds))} ms`;
  // One decimal below 10s, none above. "8.4 s" is useful, "43.2 s" is noise.
  if (milliseconds < 60_000) return `${(milliseconds / 1_000).toFixed(milliseconds < 10_000 ? 1 : 0)} s`;
  const minutes = Math.floor(milliseconds / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h`;
}
