import type { MyFile } from "@/features/client-area/client-api";
import { Empty } from "@/features/client-area/ui/card";
import VideoCard from "@/features/client-area/videos/video-card";

export default function VideoGrid({ files }: { files: MyFile[] }) {
  if (!files.length) return <Empty title="No video yet" text="Videos appear here as soon as your Checkpoint team adds them." />;
  return (
    <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {files.map((file) => (
        <VideoCard key={file.id} file={file} />
      ))}
    </div>
  );
}
