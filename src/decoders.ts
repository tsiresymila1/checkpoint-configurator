/** Folder under /decoders, and where its files come from in node_modules. */
export const DECODERS = {
  draco: "three/examples/jsm/libs/draco/gltf",
  wasm: "pdfjs-dist/wasm",
  cmaps: "pdfjs-dist/cmaps",
  fonts: "pdfjs-dist/standard_fonts",
  colors: "pdfjs-dist/iccs",
};

/** While developing, Vite serves node_modules directly. */
export const decoderPath = (name: keyof typeof DECODERS) =>
  import.meta.env.DEV ? `/node_modules/${DECODERS[name]}/` : `/decoders/${name}/`;
