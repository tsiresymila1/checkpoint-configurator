import { useState } from "react";
import { Navigate } from "react-router";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useActivity, type Activity } from "@/features/activity/use-activity";
import { useAuth } from "@/features/auth/auth-provider";
import { Pagination } from "@/features/tables/pagination";

const time = new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short" });

/** Who did what, the newest first. */
export default function ActivityPage() {
  const isAdmin = useAuth().user?.role === "admin";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const { activity, error } = useActivity(search, page, size);
  if (!isAdmin) return <Navigate to="/projects" replace />;
  const total = activity?.total ?? 0;
  const restart = (change: () => void) => {
    change();
    setPage(1);
  };
  return (
    <div className="workspace-page">
      <div className="workspace-page-title">
        <div>
          <h1>Activity</h1>
          <p>Sign-ins of the clients, downloads, scans, access and publications.</p>
        </div>
      </div>
      <Input
        type="search"
        aria-label="Search activity"
        placeholder="Search a person, a file or an action..."
        className="mb-4 max-w-md"
        value={search}
        onChange={(event) => restart(() => setSearch(event.target.value))}
      />
      {error && <p className="message error" role="alert">{error}</p>}
      {activity && (total ? <Lines items={activity.items} /> : <p className="py-10 text-center text-muted-foreground">No activity found.</p>)}
      <Pagination
        label="Activity"
        total={total}
        page={page}
        pageCount={Math.max(1, Math.ceil(total / size))}
        start={(page - 1) * size}
        size={size}
        setPage={setPage}
        setSize={(value) => restart(() => setSize(value))}
      />
    </div>
  );
}

function Lines({ items }: { items: Activity[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>When</TableHead>
          <TableHead>Who</TableHead>
          <TableHead>What</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map(({ id, at, person, what }) => (
          <TableRow key={id}>
            <TableCell>{time.format(at * 1000)}</TableCell>
            <TableCell className="whitespace-normal">{person}</TableCell>
            <TableCell className="whitespace-normal">{what}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
