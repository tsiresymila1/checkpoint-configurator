export function toggleFullScreen(frame: HTMLElement) {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void frame.requestFullscreen?.();
}
