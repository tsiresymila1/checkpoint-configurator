import { LoaderCircle } from "lucide-react";

export default function WorkspaceLoader({
  fullScreen = true,
  label = "Opening workspace…",
  className = "",
}: {
  fullScreen?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={`${fullScreen ? "fixed inset-0 z-50 bg-background" : "min-h-0 flex-1"} grid place-items-center ${className}`}
      role="status"
      data-slot="loading-indicator"
      data-fullscreen={fullScreen}
    >
      <LoaderCircle
        className="size-8 animate-spin text-foreground motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}
