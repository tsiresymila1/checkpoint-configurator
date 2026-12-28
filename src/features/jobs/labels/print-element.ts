/** Prints one element alone, from a hidden page. */
export function printElement(element: HTMLElement) {
  const frame = document.createElement("iframe");
  frame.title = "Print";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  frame.srcdoc = `<!doctype html><title>Label</title>${element.outerHTML}`;
  frame.onload = () => {
    const page = frame.contentWindow!;
    page.onafterprint = () => frame.remove();
    page.print();
  };
  document.body.append(frame);
}
