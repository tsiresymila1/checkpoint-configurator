/** The 3D model as a STEP file (AP214, faceted solids), which SketchUp, Trimble Connect, Inventor and SolidWorks open.
 *  Inches, Z up, one solid per part, named by its kind. A box is written as its six faces, anything else as triangles.
 *  As in the DXF, what is only drawn on screen is left out. */
import * as THREE from "three";

const NAMES: Record<string, string> = { frame: "Frame", beam: "Beam", deck: "Deck", load: "Load", guard: "Protector" };

/** The corners of the six faces of a box of size 1, each turning counterclockwise seen from outside. */
const BOX_FACES = [
  [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]],
  [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
  [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]],
  [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
  [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
  [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]],
];

const real = (v: number) => {
  const t = (Math.abs(v) < 1e-9 ? 0 : v).toFixed(5).replace(/0+$/, "");
  return t; // a STEP real keeps its point: "12."
};

export function toSTEP(root: THREE.Object3D, name = "selective-rack"): string {
  const data: string[] = [];
  const add = (entity: string) => `#${data.push(entity)}`;
  const triple = (v: THREE.Vector3) => `(${real(v.x)},${real(v.y)},${real(v.z)})`;
  const cache = new Map<string, string>();
  const once = (entity: string) => cache.get(entity) ?? (cache.set(entity, add(entity)), cache.get(entity)!);
  const point = (v: THREE.Vector3) => once(`CARTESIAN_POINT('',${triple(v)})`);
  const direction = (v: THREE.Vector3) => once(`DIRECTION('',${triple(v)})`);

  /** One flat face, or nothing for a face without area. */
  const face = (corners: THREE.Vector3[]) => {
    const [a, b, c] = corners;
    const along = b.clone().sub(a),
      normal = along.clone().cross(c.clone().sub(a));
    if (normal.lengthSq() < 1e-10) return null;
    const loop = add(`POLY_LOOP('',(${corners.map(point).join(",")}))`);
    const bound = add(`FACE_OUTER_BOUND('',${loop},.T.)`);
    const axis = add(`AXIS2_PLACEMENT_3D('',${point(a)},${direction(normal.normalize())},${direction(along.normalize())})`);
    return add(`FACE_SURFACE('',(${bound}),${add(`PLANE('',${axis})`)},.T.)`);
  };

  const solids: string[] = [];
  const instance = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const mesh = object as THREE.InstancedMesh;
    if (!mesh.isMesh || mesh.userData.noPick) return;
    const geometry = mesh.geometry as THREE.BoxGeometry;
    const position = geometry.getAttribute("position"),
      index = geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let n = 0; n < (mesh.isInstancedMesh ? mesh.count : 1); n++) {
      const matrix = mesh.matrixWorld.clone();
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(n, instance);
        matrix.multiply(instance);
      }
      const mirrored = matrix.determinant() < 0;
      // The view is Y up, a drawing is Z up.
      const out = (v: THREE.Vector3) => {
        v.applyMatrix4(matrix);
        return new THREE.Vector3(v.x, -v.z, v.y);
      };
      const polygons: THREE.Vector3[][] = [];
      if (geometry.type === "BoxGeometry") {
        const { width, height, depth } = geometry.parameters;
        for (const corners of BOX_FACES) polygons.push(corners.map(([x, y, z]) => out(new THREE.Vector3((x * width) / 2, (y * height) / 2, (z * depth) / 2))));
      } else
        for (let i = 0; i + 2 < count; i += 3)
          polygons.push([0, 1, 2].map((k) => out(new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k))));
      const faces = polygons.map((p) => face(mirrored ? p.reverse() : p)).filter(Boolean);
      if (!faces.length) continue;
      const shell = add(`CLOSED_SHELL('',(${faces.join(",")}))`);
      solids.push(add(`FACETED_BREP('${NAMES[mesh.userData.part?.type] ?? "Accessory"}',${shell})`));
    }
  });

  const origin = add(`AXIS2_PLACEMENT_3D('',${point(new THREE.Vector3())},${direction(new THREE.Vector3(0, 0, 1))},${direction(new THREE.Vector3(1, 0, 0))})`);
  const millimetre = add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
  const inMillimetres = add(`LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),${millimetre})`);
  const exponents = add("DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)");
  const inch = add(`(CONVERSION_BASED_UNIT('INCH',${inMillimetres})LENGTH_UNIT()NAMED_UNIT(${exponents}))`);
  const radian = add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
  const steradian = add("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
  const accuracy = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.0001),${inch},'distance_accuracy_value','')`);
  const context = add(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${accuracy}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${inch},${radian},${steradian}))REPRESENTATION_CONTEXT('',''))`,
  );
  const shape = add(`FACETED_BREP_SHAPE_REPRESENTATION('${name}',(${[origin, ...solids].join(",")}),${context})`);
  const application = add("APPLICATION_CONTEXT('automotive design')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${application})`);
  const productContext = add(`PRODUCT_CONTEXT('',${application},'mechanical')`);
  const product = add(`PRODUCT('${name}','${name}','',(${productContext}))`);
  const formation = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
  const definitionContext = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${application},'design')`);
  const definition = add(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
  const definitionShape = add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
  add(`SHAPE_DEFINITION_REPRESENTATION(${definitionShape},${shape})`);

  return [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('CPG Studio rack model'),'2;1');",
    `FILE_NAME('${name}.step','${new Date().toISOString().slice(0, 19)}',(''),(''),'CPG Studio','CPG Studio','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    "ENDSEC;",
    "DATA;",
    ...data.map((entity, i) => `#${i + 1}=${entity};`),
    "ENDSEC;",
    "END-ISO-10303-21;",
    "",
  ].join("\n");
}
