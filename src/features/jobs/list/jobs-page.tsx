import { Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import JobTable from "@/features/jobs/list/job-table";
import { useJobs } from "@/features/jobs/list/use-jobs";
import NewJobForm from "@/features/jobs/new/new-job-form";
import { Pagination } from "@/features/tables/pagination";

export default function JobsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const [adding, setAdding] = useState(false);
  const { jobs, error } = useJobs(search, page, size);

  function find(text: string) {
    setSearch(text);
    setPage(1);
  }

  return (
    <div className="workspace-page">
      <div className="workspace-page-title">
        <div>
          <h1>Projects</h1>
          <p>Every project, from the first drawing to the handover.</p>
        </div>
        {user?.role === "admin" && (
          <Button onClick={() => setAdding(true)}>
            <Plus /> New project
          </Button>
        )}
      </div>
      <Input
        type="search"
        aria-label="Search projects"
        placeholder="Search a deal, project, client or city..."
        className="mb-4 max-w-md"
        value={search}
        onChange={(event) => find(event.target.value)}
      />
      {error && <p className="message error" role="alert">{error}</p>}
      {jobs && <JobTable jobs={jobs.items} />}
      {jobs?.total === 0 && <p className="py-10 text-center text-muted-foreground">No project found.</p>}
      <Pagination
        label="Projects"
        total={jobs?.total ?? 0}
        page={page}
        pageCount={Math.max(1, Math.ceil((jobs?.total ?? 0) / size))}
        start={(page - 1) * size}
        size={size}
        setPage={setPage}
        setSize={(value) => {
          setSize(value);
          setPage(1);
        }}
      />
      {adding && <NewJobForm onSaved={(job) => navigate(`/projects/${job.id}`)} onClose={() => setAdding(false)} />}
    </div>
  );
}
