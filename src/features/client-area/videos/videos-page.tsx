import { useArea } from "@/features/client-area/area";
import { isVideo } from "@/features/client-area/documents/file-kinds";
import { placeOf } from "@/features/client-area/projects/progress";
import PageHead from "@/features/client-area/ui/page-head";
import VideoGrid from "@/features/client-area/videos/video-grid";

export default function VideosPage() {
  const { files, jobs } = useArea();
  const videos = files.filter(isVideo);
  return (
    <>
      <PageHead title="Videos" text="Tutorials and presentations for your projects. They play only inside the portal." />
      {!videos.length && <VideoGrid files={[]} />}
      {jobs.map((job) => {
        const own = videos.filter((file) => file.job_id === job.id);
        return own.length === 0 ? null : (
          <section key={job.id} className="mb-8">
            <h2 className="mb-3 text-base font-semibold">
              {job.name} <span className="text-sm font-normal text-muted-foreground">{placeOf(job)}</span>
            </h2>
            <VideoGrid files={own} />
          </section>
        );
      })}
    </>
  );
}
