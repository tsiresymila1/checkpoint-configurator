const smooth = (t: number) => {
  const p = Math.max(0, Math.min(1, t));
  return p * p * (3 - 2 * p);
};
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
