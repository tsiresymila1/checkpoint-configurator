import { useCallback, useEffect, useRef, useState } from "react";
import {
  AmbientLight,
  Box3,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { Minus, Plus, Ruler, Scissors, Move3d, RotateCcw, ListTree, Maximize2, Focus } from "lucide-react";
import { formatLength, modelFormat, UNIT, VIEWS, viewDirection, type ModelFormat, type ViewName } from "./model-format";

/** The most the viewer reads: a larger file is offered for download instead of freezing the page. */
const MAX_BYTES = 80 * 1024 * 1024;
const MAX_TREE_ROWS = 400;

type Stats = { triangles: number; megabytes: number; readMs: number; parseMs: number; format: ModelFormat; parts: number };
type PartRow = { id: number; name: string; depth: number; parent: number };
type Measure = { distance: number; delta: [number, number, number] } | null;
type Engine = {
  setVisible: (ids: number[], visible: boolean) => void;
  view: (name: ViewName | "Fit") => void;
  zoom: (factor: number) => void;
  explode: (amount: number) => void;
  section: (on: boolean, axis: 0 | 1 | 2, at: number, flip: boolean) => void;
  measuring: (on: boolean) => void;
  clearMeasure: () => void;
  canExplode: boolean;
};

const hasMesh = (o: Object3D): boolean => {
  let found = false;
  o.traverse((c) => {
    if ((c as Mesh).isMesh) found = true;
  });
  return found;
};

/** A 3D model the visitor can turn, zoom, take apart and measure: the assembly tree with a box for each part, a cutting
 *  plane, an exploded view, a two-point measure and the standard views. A glTF (.glb) keeps its parts; an STL is one shape.
 *  The figures of what the file cost are shown, as the model is the heaviest thing on a page. */
export default function ModelViewer({ src, compact = false, onExpand }: { src: string; compact?: boolean; onExpand?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [state, setState] = useState<{ status: "loading" | "ready" | "failed"; message: string; stats?: Stats }>({ status: "loading", message: "Reading the model…" });
  const [rows, setRows] = useState<PartRow[]>([]);
  const [shown, setShown] = useState<boolean[]>([]);
  const [treeOpen, setTreeOpen] = useState(() => (typeof window === "undefined" || compact ? false : window.innerWidth > 700));
  const [tool, setTool] = useState<"" | "section" | "explode" | "measure">("");
  const [explode, setExplode] = useState(0);
  const [axis, setAxis] = useState<0 | 1 | 2>(0);
  const [at, setAt] = useState(0.5);
  const [flip, setFlip] = useState(false);
  const [measure, setMeasure] = useState<Measure>(null);
  const [viewsOpen, setViewsOpen] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let live = true;
    let renderer: WebGLRenderer | undefined;
    let controls: OrbitControls | undefined;
    let watcher: ResizeObserver | undefined;
    let root: Object3D | undefined;
    const disposables: { dispose: () => void }[] = [];
    engine.current = null;
    setState({ status: "loading", message: "Reading the model…" });
    setRows([]);
    setShown([]);
    setTool("");
    setExplode(0);
    setMeasure(null);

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
      const format = modelFormat(new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)));
      const zUp = format === "stl";
      const steel = new MeshStandardMaterial({ color: 0x8fa9b8, metalness: 0.25, roughness: 0.55 });
      disposables.push(steel);
      try {
        if (format === "glb") {
          const gltf = await new GLTFLoader().parseAsync(buffer, "");
          root = gltf.scene;
        } else {
          const geometry = new STLLoader().parse(buffer);
          if (!geometry.getAttribute("position")?.count) throw new Error("empty");
          geometry.center();
          // Some exporters write no usable normals (all zero): the shading is worked out from the faces instead.
          geometry.computeVertexNormals();
          disposables.push(geometry);
          const holder = new Group();
          const mesh = new Mesh(geometry, steel);
          mesh.name = "Model";
          holder.add(mesh);
          root = holder;
        }
      } catch {
        throw new Error("This file is not a model the viewer can read (STL or GLB): open the original file.");
      }
      const meshes: Mesh[] = [];
      let triangles = 0;
      root.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        meshes.push(m);
        const g = m.geometry as BufferGeometry;
        triangles += Math.floor((g.index ? g.index.count : g.getAttribute("position").count) / 3);
        if (format === "glb") {
          disposables.push(g);
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((x: Material) => disposables.push(x));
        }
      });
      if (!meshes.length || !triangles) throw new Error("This file has no shape in it.");

      // The model turns about its own centre.
      root.updateMatrixWorld(true);
      if (format === "glb") {
        const c = new Box3().setFromObject(root).getCenter(new Vector3());
        root.position.sub(c);
      }
      root.updateMatrixWorld(true);
      const box = new Box3().setFromObject(root);
      const size = box.getSize(new Vector3());
      const radius = Math.max(size.x, size.y, size.z) / 2 || 1;

      // The assembly tree: every node that holds a shape, with its depth.
      const list: PartRow[] = [];
      const objects: Object3D[] = [];
      const walk = (o: Object3D, depth: number, parent: number) => {
        if (!hasMesh(o)) return;
        const id = objects.length;
        objects.push(o);
        list.push({ id, name: (o.name || `Part ${id + 1}`).replace(/_/g, " "), depth, parent });
        o.children.forEach((c) => walk(c, depth + 1, id));
      };
      (format === "glb" ? root.children : [root.children[0]]).forEach((c) => walk(c, 0, -1));

      // The exploded view: each shape moves away from the centre along its own direction (in its parent's space).
      const movable = meshes.map((m) => {
        const centre = new Box3().setFromObject(m).getCenter(new Vector3());
        const away = centre.clone().normalize();
        if (away.lengthSq() < 1e-12) away.set(0, 0, 1);
        const parent = m.parent ?? root!;
        const from = parent.worldToLocal(centre.clone());
        const to = parent.worldToLocal(centre.clone().add(away));
        return { mesh: m, home: m.position.clone(), direction: to.sub(from).normalize() };
      });

      const scene = new Scene();
      scene.add(new AmbientLight(0xffffff, 0.55), new HemisphereLight(0xffffff, 0x445566, 0.9));
      const sun = new DirectionalLight(0xffffff, 1.5);
      sun.position.set(radius * 2, radius * 3, radius * 4);
      scene.add(sun, root);

      const camera = new PerspectiveCamera(40, 1, radius / 200, radius * 80);
      camera.up.set(0, zUp ? 0 : 1, zUp ? 1 : 0);
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      el.appendChild(renderer.domElement);
      renderer.domElement.setAttribute("aria-label", "3D model: drag to turn, scroll to zoom");
      renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";

      // Drawn when something changes, not 60 times a second.
      const draw = () => renderer && renderer.render(scene, camera);
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = false;
      controls.addEventListener("change", draw);
      const place = (direction: [number, number, number], distance = 3.1) => {
        const d = new Vector3(...direction).normalize().multiplyScalar(radius * distance);
        camera.position.copy(d);
        controls!.target.set(0, 0, 0);
        camera.lookAt(0, 0, 0);
        controls!.update();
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

      // Section: a plane that cuts the model along an axis of its box.
      const plane = new Plane(new Vector3(1, 0, 0), 0);
      const doubled: { m: Material; side: number }[] = [];
      // Measure: two points picked on the surface, a line and the distance.
      const marks = new Group();
      const markMaterial = new MeshBasicMaterial({ color: 0xff4d3d, depthTest: false });
      const lineMaterial = new LineBasicMaterial({ color: 0xff4d3d, depthTest: false });
      disposables.push(markMaterial, lineMaterial);
      marks.renderOrder = 10;
      scene.add(marks);
      const points: Vector3[] = [];
      let measuring = false;
      const raycaster = new Raycaster();
      const visible = (o: Object3D | null) => {
        for (let n = o; n; n = n.parent) if (!n.visible) return false;
        return true;
      };
      const refreshMarks = () => {
        marks.children.slice().forEach((c) => {
          marks.remove(c);
          (c as Mesh).geometry?.dispose();
        });
        for (const p of points) {
          const dot = new Mesh(new SphereGeometry(radius * 0.014, 12, 8), markMaterial);
          dot.position.copy(p);
          dot.renderOrder = 10;
          marks.add(dot);
        }
        if (points.length === 2) {
          const line = new Line(new BufferGeometry().setFromPoints(points), lineMaterial);
          line.renderOrder = 10;
          marks.add(line);
          const delta = points[1].clone().sub(points[0]);
          setMeasure({ distance: delta.length(), delta: [Math.abs(delta.x), Math.abs(delta.y), Math.abs(delta.z)] });
        } else setMeasure(null);
        draw();
      };
      let down: Vector2 | null = null;
      renderer.domElement.addEventListener("pointerdown", (e) => {
        down = new Vector2(e.clientX, e.clientY);
      });
      renderer.domElement.addEventListener("pointerup", (e) => {
        if (!measuring || !down || down.distanceTo(new Vector2(e.clientX, e.clientY)) > 5) return;
        const rect = renderer!.domElement.getBoundingClientRect();
        raycaster.setFromCamera(new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
        const hit = raycaster.intersectObjects(meshes, false).find((h) => visible(h.object) && (!renderer!.clippingPlanes.length || plane.distanceToPoint(h.point) >= 0));
        if (!hit) return;
        if (points.length >= 2) points.length = 0;
        points.push(hit.point.clone());
        refreshMarks();
      });

      engine.current = {
        canExplode: movable.length > 1,
        setVisible: (ids, on) => {
          ids.forEach((id) => {
            if (objects[id]) objects[id].visible = on;
          });
          draw();
        },
        view: (name) => place(name === "Fit" ? viewDirection("Isometric", zUp) : viewDirection(name, zUp), name === "Fit" ? 3.1 : 3.1),
        zoom: (factor) => {
          camera.position.sub(controls!.target).multiplyScalar(factor).add(controls!.target);
          controls!.update();
          draw();
        },
        explode: (amount) => {
          for (const m of movable) m.mesh.position.copy(m.home).addScaledVector(m.direction, amount * radius * 0.8);
          root!.updateMatrixWorld(true);
          draw();
        },
        section: (on, a, t, flipped) => {
          const normal = new Vector3(a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0);
          // The box of the model as it is now (parts may be apart).
          const b = new Box3().setFromObject(root!);
          const from = [b.min.x, b.min.y, b.min.z][a];
          const to = [b.max.x, b.max.y, b.max.z][a];
          plane.normal.copy(normal).multiplyScalar(flipped ? 1 : -1);
          plane.constant = (flipped ? -1 : 1) * (from + (to - from) * t);
          renderer!.clippingPlanes = on ? [plane] : [];
          // Cut parts are seen from inside: both sides are drawn while the plane is on.
          if (on && !doubled.length)
            for (const m of meshes) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) doubled.push({ m: mat, side: mat.side });
          for (const d of doubled) {
            d.m.side = on ? DoubleSide : (d.side as typeof DoubleSide);
            d.m.needsUpdate = true;
          }
          if (!on) doubled.length = 0;
          draw();
        },
        measuring: (on) => {
          measuring = on;
          renderer!.domElement.style.cursor = on ? "crosshair" : "";
        },
        clearMeasure: () => {
          points.length = 0;
          refreshMarks();
        },
      };

      place(viewDirection("Isometric", zUp));
      fit();
      if (!live) return;
      setRows(list.slice(0, MAX_TREE_ROWS));
      setShown(list.map(() => true));
      setState({
        status: "ready",
        message: "",
        stats: { triangles, megabytes: buffer.byteLength / 1048576, readMs, parseMs: performance.now() - startedParse, format, parts: list.length },
      });
    })().catch((e) => live && setState({ status: "failed", message: (e as Error).message || "The model could not be shown." }));

    return () => {
      live = false;
      engine.current = null;
      watcher?.disconnect();
      controls?.dispose();
      disposables.forEach((d) => d.dispose());
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
      }
    };
  }, [src]);

  const ready = state.status === "ready";
  useEffect(() => {
    if (ready) engine.current?.explode(tool === "explode" || explode > 0 ? explode : 0);
  }, [ready, explode, tool]);
  useEffect(() => {
    if (ready) engine.current?.section(tool === "section", axis, at, flip);
  }, [ready, tool, axis, at, flip]);
  useEffect(() => {
    if (!ready) return;
    engine.current?.measuring(tool === "measure");
    if (tool !== "measure") engine.current?.clearMeasure();
  }, [ready, tool]);

  const descendants = useCallback(
    (id: number) => {
      const out = [id];
      for (const r of rows) if (out.includes(r.parent) && !out.includes(r.id)) out.push(r.id);
      return out;
    },
    [rows],
  );
  const toggle = (id: number, on: boolean) => {
    const ids = descendants(id);
    engine.current?.setVisible(ids, on);
    setShown((now) => now.map((v, i) => (ids.includes(i) ? on : v)));
  };
  const pick = (next: typeof tool) => setTool((now) => (now === next ? "" : next));
  const { status, message, stats } = state;
  const unit = stats ? UNIT[stats.format] : "mm";
  return (
    <div className={`catalog-stl ${compact ? "is-compact" : ""}`}>
      <div className="catalog-stl-stage" ref={host}>
        {status !== "ready" && (
          <p className={`catalog-stl-message ${status === "failed" ? "is-failed" : ""}`} role={status === "failed" ? "alert" : "status"}>
            {message}
          </p>
        )}
        {ready && (
          <>
            <div className="catalog-3d-tree">
              <button type="button" className="catalog-3d-tab" aria-expanded={treeOpen} onClick={() => setTreeOpen((v) => !v)}>
                <ListTree size={14} /> Assembly tree
              </button>
              {treeOpen && (
                <ul className="catalog-3d-parts" aria-label="Parts of the model">
                  {rows.map((r) => (
                    <li key={r.id} style={{ paddingLeft: 6 + r.depth * 14 }}>
                      <label>
                        <input type="checkbox" checked={shown[r.id] ?? true} onChange={(e) => toggle(r.id, e.target.checked)} />
                        <span title={r.name}>{r.name}</span>
                      </label>
                    </li>
                  ))}
                  {stats && stats.parts > rows.length && <li className="is-more">+ {stats.parts - rows.length} more parts</li>}
                </ul>
              )}
            </div>
            <div className="catalog-3d-tools" role="toolbar" aria-label="3D tools">
              <button type="button" aria-pressed={tool === "section"} onClick={() => pick("section")}>
                <Scissors size={14} /> Section
              </button>
              {engine.current?.canExplode && (
                <button type="button" aria-pressed={tool === "explode"} onClick={() => pick("explode")}>
                  <Move3d size={14} /> Explode
                </button>
              )}
              <button type="button" aria-pressed={tool === "measure"} onClick={() => pick("measure")}>
                <Ruler size={14} /> Measure
              </button>
            </div>
            {tool === "section" && (
              <div className="catalog-3d-panel" role="group" aria-label="Section">
                <div className="catalog-3d-axes">
                  {(["X", "Y", "Z"] as const).map((n, i) => (
                    <button key={n} type="button" aria-pressed={axis === i} onClick={() => setAxis(i as 0 | 1 | 2)}>
                      {n}
                    </button>
                  ))}
                  <button type="button" aria-pressed={flip} onClick={() => setFlip((v) => !v)} title="Keep the other side">
                    Flip
                  </button>
                </div>
                <input type="range" min={0} max={1000} aria-label="Position of the cut" value={Math.round(at * 1000)} onChange={(e) => setAt(Number(e.target.value) / 1000)} />
              </div>
            )}
            {tool === "explode" && (
              <div className="catalog-3d-panel" role="group" aria-label="Explode">
                <input type="range" min={0} max={1000} aria-label="How far the parts are apart" value={Math.round(explode * 1000)} onChange={(e) => setExplode(Number(e.target.value) / 1000)} />
              </div>
            )}
            {tool === "measure" && (
              <div className="catalog-3d-panel" role="status">
                {measure ? (
                  <>
                    <strong>{formatLength(measure.distance, unit)}</strong>
                    <small>
                      ΔX {formatLength(measure.delta[0], unit)} · ΔY {formatLength(measure.delta[1], unit)} · ΔZ {formatLength(measure.delta[2], unit)}
                    </small>
                    <button type="button" className="catalog-link-button" onClick={() => engine.current?.clearMeasure()}>
                      Clear
                    </button>
                  </>
                ) : (
                  <small>Click two points on the model.</small>
                )}
              </div>
            )}
            <div className="catalog-3d-nav">
              <button type="button" aria-label="Zoom in" onClick={() => engine.current?.zoom(0.8)}>
                <Plus size={15} />
              </button>
              <button type="button" aria-label="Zoom out" onClick={() => engine.current?.zoom(1.25)}>
                <Minus size={15} />
              </button>
              <button type="button" aria-label="Fit the model" title="Fit the model in the view" onClick={() => engine.current?.view("Fit")}>
                <Focus size={14} />
              </button>
              {onExpand && (
                <button type="button" aria-label="Open in a large window" title="Open in a large window" onClick={onExpand}>
                  <Maximize2 size={14} />
                </button>
              )}
              <button type="button" className="is-views" aria-expanded={viewsOpen} onClick={() => setViewsOpen((v) => !v)}>
                Views
              </button>
              {viewsOpen && (
                <ul className="catalog-3d-views">
                  {VIEWS.map((v) => (
                    <li key={v}>
                      <button type="button" onClick={() => { engine.current?.view(v); setViewsOpen(false); }}>
                        {v}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
      <div className="catalog-stl-bar" hidden={compact}>
        <span>
          {stats
            ? `${stats.format.toUpperCase()} · ${stats.parts > 1 ? `${stats.parts} parts · ` : ""}${stats.triangles.toLocaleString("en-CA")} triangles · ${stats.megabytes.toFixed(1)} MB · read in ${(stats.readMs / 1000).toFixed(1)} s, prepared in ${(stats.parseMs / 1000).toFixed(2)} s`
            : "Drag to turn, scroll to zoom, right-drag to move."}
        </span>
        {ready && (
          <button type="button" className="catalog-link-button" onClick={() => engine.current?.view("Fit")}>
            <RotateCcw size={12} /> Reset view
          </button>
        )}
      </div>
    </div>
  );
}
