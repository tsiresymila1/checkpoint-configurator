import { useArea } from "@/features/client-area/area";
import { isModel3d } from "@/features/client-area/documents/file-kinds";
import ThreeD from "@/features/client-area/models/three-d";
import PageHead from "@/features/client-area/ui/page-head";

/** Every 3D model and picture, across the projects. */
export default function ModelsPage() {
  const { files } = useArea();
  return (
    <>
      <PageHead title="3D views" text="Turn around your installation, look at it from above, or open it full screen." />
      <ThreeD files={files.filter(isModel3d)} />
    </>
  );
}
