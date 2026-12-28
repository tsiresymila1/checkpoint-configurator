import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { loadModel } from "@/features/client-area/viewers/model/load-model";

/** Where the camera stands, from the center, in sizes of the model. */
export const VIEWS = { "3D": [1.1, 0.8, 1.4], Top: [0, 1.9, 0.001], Front: [0, 0.15, 1.9], Side: [1.9, 0.15, 0] } as const;
export type View = keyof typeof VIEWS;

/** Shows the model in `host`. `ready` settles once it is loaded; `close` frees the graphics card. */
export function showModel(host: HTMLElement, src: string, name: string, onPercent: (percent: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true }); // fails on a device without 3D
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.setAttribute("aria-label", name);
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  const light = lightUp(scene, renderer);
  const camera = new THREE.PerspectiveCamera(45);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotateSpeed = 1.2;

  const center = new THREE.Vector3();
  let size = 1;
  let closed = false;
  function look(view: View) {
    camera.position.fromArray(VIEWS[view]).multiplyScalar(size).add(center);
    controls.target.copy(center);
    controls.update();
  }

  const progress = ({ loaded, total }: ProgressEvent) => total && !closed && onPercent(Math.round((100 * loaded) / total));
  const ready = loadModel(src, name, progress).then((model) => {
    if (closed) return;
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    size = Math.max(...box.getSize(new THREE.Vector3()).toArray()) || 1;
    box.getCenter(center);
    camera.near = size / 100;
    camera.far = size * 100;
    camera.updateProjectionMatrix();
    const grid = new THREE.GridHelper(size * 3, 30, 0x9fb0c0, 0xcfd8e0);
    grid.position.set(center.x, box.min.y - size * 0.002, center.z);
    scene.add(grid);
    look("3D");
  });

  const resize = new ResizeObserver(() => {
    if (!host.clientWidth) return;
    renderer.setSize(host.clientWidth, host.clientHeight);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
  });
  resize.observe(host);
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });

  function close() {
    closed = true;
    renderer.setAnimationLoop(null);
    resize.disconnect();
    controls.dispose();
    light.dispose();
    scene.traverse(free);
    renderer.dispose();
    renderer.domElement.remove();
  }
  return { ready, look, spin: (on: boolean) => void (controls.autoRotate = on), close };
}

export type Shown = ReturnType<typeof showModel>;

function lightUp(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const generator = new THREE.PMREMGenerator(renderer);
  const room = generator.fromScene(new RoomEnvironment(), 0.04);
  generator.dispose();
  scene.background = new THREE.Color(0xe9eef3);
  scene.environment = room.texture;
  scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(5, 10, 7);
  scene.add(sun);
  return room;
}

function free(object: THREE.Object3D) {
  const { geometry, material } = object as Partial<THREE.Mesh>;
  geometry?.dispose();
  for (const one of [material ?? []].flat()) one.dispose();
}
