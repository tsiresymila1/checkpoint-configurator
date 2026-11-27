import { useEffect, useRef, useState } from "react";
import {
  AmbientLight,
  Box3,
  BufferGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { RotateCcw } from "lucide-react";

/** The most the viewer reads: a larger file is offered for download instead of freezing the page. */
const MAX_BYTES = 80 * 1024 * 1024;

type Stats = { triangles: number; megabytes: number; readMs: number; parseMs: number };

/** An STL model the visitor can turn, zoom and move. The file is read here (from the catalog's WorkDrive route or
 *  from a link that allows it); the figures of what it cost are shown, as the model is the heaviest thing on a page. */
export default function StlViewer({ src }: { src: string }) {
  const host = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>(() => undefined);
  const [state, setState] = useState<{ status: "loading" | "ready" | "failed"; message: string; stats?: Stats }>({
    status: "loading",
    message: "Reading the model…",
  });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let live = true;
    let renderer: WebGLRenderer | undefined;
    let geometry: BufferGeometry | undefined;
    let material: MeshStandardMaterial | undefined;
    let controls: OrbitControls | undefined;
    let watcher: ResizeObserver | undefined;
    setState({ status: "loading", message: "Reading the model…" });

    (async () => {
      const startedRead = performance.now();
      const response = await fetch(src, { credentials: "same-origin" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.detail === "string" ? body.detail : `The model could not be read (${response.status}).`);
      }
      const length = Number(response.headers.get("content-length")) || 0;
      if (length > MAX_BYTES) throw new Error("This model is too large to show here: open the original file.");
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > MAX_BYTES) throw new Error("This model is too large to show here: open the original file.");
      const readMs = performance.now() - startedRead;
      if (!live) return;
      setState({ status: "loading", message: "Preparing the model…" });
      await new Promise((resolve) => setTimeout(resolve, 30)); // let the message show before the heavy work (a timer: a hidden tab draws no frames)

      const startedParse = performance.now();
      try {
        geometry = new STLLoader().parse(buffer);
      } catch {
        throw new Error("This file is not an STL model the viewer can read: open the original file.");
      }
      const triangles = Math.floor(geometry.getAttribute("position").count / 3);
      if (!triangles) throw new Error("This file has no shape in it.");
      geometry.center();
      // Some exporters write no usable normals (all zero): the shading is worked out from the faces instead.
      geometry.computeVertexNormals();
      const parseMs = performance.now() - startedParse;

      const box = new Box3().setFromBufferAttribute(geometry.getAttribute("position") as never);
      const size = box.getSize(new Vector3());
      const radius = Math.max(size.x, size.y, size.z) / 2 || 1;

      const scene = new Scene();
      scene.add(new AmbientLight(0xffffff, 0.5), new HemisphereLight(0xffffff, 0x445566, 0.9));
      const sun = new DirectionalLight(0xffffff, 1.4);
      sun.position.set(radius * 2, -radius * 3, radius * 4);
      scene.add(sun);
      material = new MeshStandardMaterial({ color: 0x8fa9b8, metalness: 0.25, roughness: 0.55 });
      scene.add(new Mesh(geometry, material));

      const camera = new PerspectiveCamera(40, 1, radius / 100, radius * 60);
      camera.up.set(0, 0, 1); // CAD models stand on Z
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      el.appendChild(renderer.domElement);
      renderer.domElement.setAttribute("aria-label", "3D model: drag to turn, scroll to zoom");
      renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";

      const home = () => {
        camera.position.set(radius * 2.6, -radius * 3.2, radius * 1.8);
        controls?.target.set(0, 0, 0);
        camera.lookAt(0, 0, 0);
        controls?.update();
      };
      // Drawn when something changes, not 60 times a second: a heavy model does not keep the GPU busy at rest.
      const draw = () => renderer && renderer.render(scene, camera);
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = false;
      controls.addEventListener("change", draw);
      reset.current = () => {
        home();
        draw();
      };
      const fit = () => {
        const width = el.clientWidth || 1;
        const height = el.clientHeight || 1;
        renderer?.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        draw();
      };
      watcher = new ResizeObserver(fit);
      watcher.observe(el);
      home();
      fit();
      if (live) setState({ status: "ready", message: "", stats: { triangles, megabytes: buffer.byteLength / 1048576, readMs, parseMs } });
    })().catch((e) => live && setState({ status: "failed", message: (e as Error).message || "The model could not be shown." }));

    return () => {
      live = false;
      watcher?.disconnect();
      controls?.dispose();
      geometry?.dispose();
      material?.dispose();
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
      }
    };
  }, [src]);

  const { status, message, stats } = state;
  return (
    <div className="catalog-stl">
      <div className="catalog-stl-stage" ref={host}>
        {status !== "ready" && (
          <p className={`catalog-stl-message ${status === "failed" ? "is-failed" : ""}`} role={status === "failed" ? "alert" : "status"}>
            {message}
          </p>
        )}
      </div>
      <div className="catalog-stl-bar">
        <span>
          {stats
            ? `${stats.triangles.toLocaleString("en-CA")} triangles · ${stats.megabytes.toFixed(1)} MB · read in ${(stats.readMs / 1000).toFixed(1)} s, prepared in ${(stats.parseMs / 1000).toFixed(2)} s`
            : "Drag to turn, scroll to zoom, right-drag to move."}
        </span>
        {status === "ready" && (
          <button type="button" className="catalog-link-button" onClick={() => reset.current()}>
            <RotateCcw size={12} /> Reset view
          </button>
        )}
      </div>
    </div>
  );
}
