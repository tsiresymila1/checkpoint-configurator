import { useEffect, useRef } from "react";

type Props = {
  onReady?: () => void;
  onMessage?: (data: any) => void;
};

/** Renders the System Configurator (former standalone embed) inside the application, so it inherits the app's theme
 *  and CSS variables instead of running in an isolated iframe. */
export default function SystemConfiguratorEmbed({ onReady, onMessage }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  const onMessageRef = useRef(onMessage);
  onReadyRef.current = onReady;
  onMessageRef.current = onMessage;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;

    fetch("/configurator-embed/index.html")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then((raw) => {
        if (cancelled || !container) return;

        let html = raw;
        // Run as if embedded, but read the host page's (the app's) theme and variables.
        html = html.replace(/const EMBED=window\.parent!==window;/, "const EMBED=true;");
        html = html.replace(
          /window\.parent!==window&&window\.parent\.document\.documentElement\.dataset\.theme/g,
          "document.documentElement.dataset.theme",
        );
        html = html.replace(/getComputedStyle\(window\.parent\.document\.documentElement\)/g, "getComputedStyle(document.documentElement)");
        html = html.replace(
          /if\(window\.parent!==window\)document\.body\.classList\.add\("embedded"\)/,
          'document.querySelector(".system-configurator-embed")?.classList.add("embedded")',
        );
        html = html.replace(/document\.body\.classList/g, 'document.querySelector(".system-configurator-embed").classList');
        html = html.replace(/document\.documentElement\.dataset\.theme/g, 'document.querySelector(".system-configurator-embed").dataset.theme');
        html = html.replace(/const r=document\.documentElement;/, 'const r=document.querySelector(".system-configurator-embed");');
        html = html.replace(/if\(window\.parent!==window\)window\.parent\.postMessage/g, "window.postMessage");

        // Scope the stylesheet to this container instead of :root / body.
        const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/i);
        let css = styleMatch ? styleMatch[1] : "";
        css = css.replace(/:root/g, ".system-configurator-embed");
        css = css.replace(/body\.embedded/g, ".system-configurator-embed");
        css = css.replace(/\bbody\b/g, ".system-configurator-embed");
        html = html.replace(/<style>[\s\S]*?<\/style>/i, "");

        const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
        const content = bodyMatch ? bodyMatch[1] : html;

        container.innerHTML = "";
        const styleEl = document.createElement("style");
        styleEl.textContent = css;
        container.appendChild(styleEl);

        const contentDiv = document.createElement("div");
        contentDiv.innerHTML = content;
        container.appendChild(contentDiv);

        contentDiv.querySelectorAll("script").forEach((oldScript) => {
          const newScript = document.createElement("script");
          if (oldScript.src) newScript.src = oldScript.src;
          else newScript.textContent = oldScript.textContent;
          container.appendChild(newScript);
          oldScript.remove();
        });

        onReadyRef.current?.();
      })
      .catch((err) => {
        if (!cancelled && container) container.textContent = `Failed to load the System Configurator: ${err}`;
      });

    // Forward messages from the embedded script to the host (it posts to window now).
    const listener = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (!e.data || typeof e.data !== "object") return;
      onMessageRef.current?.(e.data);
    };
    window.addEventListener("message", listener);

    return () => {
      cancelled = true;
      window.removeEventListener("message", listener);
      container.innerHTML = "";
    };
  }, []);

  return <div className="system-configurator-embed" ref={containerRef} />;
}
