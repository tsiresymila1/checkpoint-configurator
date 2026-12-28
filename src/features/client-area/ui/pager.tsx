import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/client-area/language";

const SIZE = 20;

/** Cuts a long list in pages. `key` is what the list depends on: when it changes, the first page is back. */
export function usePages<Row>(rows: Row[], key = "") {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [key]);
  const pages = Math.max(1, Math.ceil(rows.length / SIZE));
  const current = Math.min(page, pages);
  return { rows: rows.slice((current - 1) * SIZE, current * SIZE), page: current, pages, total: rows.length, setPage };
}

type Props = { page: number; pages: number; total: number; setPage: (page: number) => void };

/** Under a list. Nothing is shown when everything fits on one page. */
export default function Pager({ page, pages, total, setPage }: Props) {
  const { t } = useLanguage();
  if (pages < 2) return null;
  const place = { from: (page - 1) * SIZE + 1, to: Math.min(total, page * SIZE), total };
  return (
    <nav aria-label={t("Pages")} className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{t("{from} to {to} of {total}", place)}</p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="lg" disabled={page === 1} onClick={() => setPage(page - 1)}>
          {t("Previous")}
        </Button>
        <span className="text-sm">{t("Page {page} of {pages}", { page, pages })}</span>
        <Button variant="outline" size="lg" disabled={page === pages} onClick={() => setPage(page + 1)}>
          {t("Next")}
        </Button>
      </div>
    </nav>
  );
}
