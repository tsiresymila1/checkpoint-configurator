const KEPT_FOR = 120_000;

/** Opens the print window of the browser for a file, without leaving the page. */
export function printFile(src: string) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.src = src;
  frame.onload = () => {
    try {
      frame.contentWindow!.focus();
      frame.contentWindow!.print();
    } catch {
      window.open(src, "_blank"); // some browsers do not print a frame
    }
    setTimeout(() => frame.remove(), KEPT_FOR);
  };
  document.body.append(frame);
}
