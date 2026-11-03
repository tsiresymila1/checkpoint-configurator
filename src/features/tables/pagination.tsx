import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

export function useTablePage<T>(rows: T[], query: string) {
  const [position, setPosition] = useState({ page: 1, size: 10, query });
  const pageCount = Math.max(1, Math.ceil(rows.length / position.size));
  const page =
    query === position.query ? Math.min(position.page, pageCount) : 1;
  const start = (page - 1) * position.size;
  return {
    visible: rows.slice(start, start + position.size),
    page,
    pageCount,
    start,
    size: position.size,
    setPage: (page: number) => setPosition({ ...position, page, query }),
    setSize: (size: number) => setPosition({ page: 1, size, query }),
  };
}
export function Pagination({
  total,
  label,
  busy = false,
  ...p
}: {
  total: number;
  label: string;
  busy?: boolean;
  page: number;
  pageCount: number;
  start: number;
  size: number;
  setPage: (v: number) => void;
  setSize: (v: number) => void;
}) {
  if (!total) return null;
  return (
    <nav className="workspace-pagination" aria-label={`${label} pagination`}>
      <span aria-live="polite">
        {p.start + 1}-{Math.min(p.start + p.size, total)} of {total}
      </span>
      <div className="workspace-page-size">
        <span>Per page</span>
        <Select
          aria-label={`${label} per page`}
          value={String(p.size)}
          onValueChange={(v) => p.setSize(Number(v))}
          options={[10, 25, 50].map((v) => ({
            value: String(v),
            label: String(v),
          }))}
        />
      </div>
      <div className="workspace-page-controls">
        <Button
          variant="outline"
          disabled={busy || p.page === 1}
          onClick={() => p.setPage(p.page - 1)}
        >
          Previous
        </Button>
        <span aria-live="polite">
          Page {p.page} of {p.pageCount}
        </span>
        <Button
          variant="outline"
          disabled={busy || p.page === p.pageCount}
          onClick={() => p.setPage(p.page + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
