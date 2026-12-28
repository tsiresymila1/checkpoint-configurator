import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { decoderPath } from "@/decoders";

type Progress = (event: ProgressEvent) => void;

/** Reads what CPG Studio and the usual 3D tools export. Each reader is downloaded only when a file needs it. */
export async function loadModel(src: string, name: string, onProgress: Progress): Promise<Object3D> {
  const extension = name.split(".").pop()!.toLowerCase();
  if (extension === "obj") {
    const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
    return new OBJLoader().loadAsync(src, onProgress);
  }
  if (extension === "fbx") {
    const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
    return new FBXLoader().loadAsync(src, onProgress);
  }
  if (extension === "stl") {
    const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
    const geometry = await new STLLoader().loadAsync(src, onProgress);
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: 0x8fa3b8, roughness: 0.6, metalness: 0.1 }));
    mesh.rotation.x = -Math.PI / 2; // CAD tools have Z up
    return mesh;
  }
  return loadGltf(src, onProgress);
}

async function loadGltf(src: string, onProgress: Progress) {
  const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/loaders/DRACOLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  const draco = new DRACOLoader().setDecoderPath(decoderPath("draco"));
  try {
    const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
    return (await loader.loadAsync(src, onProgress)).scene;
  } finally {
    draco.dispose();
  }
}
