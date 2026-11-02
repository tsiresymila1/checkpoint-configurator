const smooth = (t: number) => {
  const p = Math.max(0, Math.min(1, t));
  return p * p * (3 - 2 * p);
};
export function mhePosition(
  time: number,
  start: number,
  end: number,
  phase = 0,
) {
  const span = Math.max(0, end - start);
  if (!span) return start;
  const leg = span / 6,
    period = 2 * (leg + 1);
  const cycle = (((time + phase) % period) + period) % period;
  const progress = Math.max(0, Math.min(1, ((cycle % (leg + 1)) - 0.5) / leg));
  return start + span * (cycle >= leg + 1 ? 1 - progress : progress);
}
export function shuttlePosition(time: number, width: number) {
  const cycle = ((time % 20) + 20) % 20,
    returning = cycle >= 10;
  const progress = smooth(((cycle % 10) - 1) / 8);
  return ((returning ? 1 - progress : progress) * 2 - 1) * (width / 2 - 0.7);
}
export function liftPosition(time: number, levels: number) {
  if (levels < 2) return 0.24;
  const cycle = 2 * (levels - 1),
    step = Math.floor(time / 3),
    phase = (time % 3) / 3;
  const floor = (n: number) => {
    const k = n % cycle;
    return k < levels ? k : cycle - k;
  };
  return (
    0.24 +
    2 *
      (floor(step) +
        (floor(step + 1) - floor(step)) * smooth((phase - 0.2) / 0.6))
  );
}
