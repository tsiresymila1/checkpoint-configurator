const smooth = (t: number) => {
  const p = Math.max(0, Math.min(1, t));
  return p * p * (3 - 2 * p);
};
export function createMheMotion(
  start: number,
  end: number,
  random = Math.random,
) {
  const motion = {
    start,
    end: Math.max(start, end),
    position: start + Math.max(0, end - start) * random(),
    target: start,
    speed: 0,
    wait: 0,
    direction: -1,
  };
  nextMheTrip(motion, random);
  return motion;
}
type MheMotion = ReturnType<typeof createMheMotion>;
function nextMheTrip(motion: MheMotion, random: () => number) {
  const span = motion.end - motion.start;
  let target = motion.start + span * random();
  if (Math.abs(target - motion.position) < span * 0.2)
    target =
      motion.position < (motion.start + motion.end) / 2
        ? motion.end
        : motion.start;
  motion.target = target;
  motion.direction = target >= motion.position ? 1 : -1;
  motion.speed = 2 + random() * 4;
  motion.wait = 1.2 + random() * 2.3;
}
export function advanceMheMotion(
  motion: MheMotion,
  delta: number,
  random = Math.random,
) {
  if (motion.end <= motion.start || delta <= 0) return;
  const wait = Math.min(delta, motion.wait);
  motion.wait -= wait;
  const travel = (delta - wait) * motion.speed;
  const distance = Math.abs(motion.target - motion.position);
  motion.position += motion.direction * Math.min(travel, distance);
  if (travel > 0 && travel >= distance) {
    motion.position = motion.target;
    nextMheTrip(motion, random);
  }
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
