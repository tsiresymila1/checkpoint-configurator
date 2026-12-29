import { ArrowLeft, Pencil } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import JobForm from "@/features/jobs/job-form";
import type { Job } from "@/features/jobs/types";
import { showDate } from "@/lib/dates";

export default function JobHeader({ job, onChange }: { job: Job; onChange: (job: Job) => void }) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const delivered = job.delivered && ["Delivered", job.delivered_on && showDate(job.delivered_on)].filter(Boolean).join(" ");
  const facts = [job.deal, job.client.name, job.city, delivered];
  return (
    <header className="mb-8">
      <Link to="/projects" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:underline">
        <ArrowLeft size={14} /> All projects
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0">{job.name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{facts.filter(Boolean).join(" · ")}</p>
        </div>
        {user?.role === "admin" && (
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil /> Edit project
          </Button>
        )}
      </div>
      {job.description && <p className="mt-4 max-w-[75ch] leading-relaxed">{job.description}</p>}
      {editing && <JobForm job={job} onSaved={onChange} onClose={() => setEditing(false)} />}
    </header>
  );
}
