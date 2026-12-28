import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { countOf, readInbox } from "@/features/jobs/inbox/inbox-api";

/** How many things wait for the team, beside the menu. Read again on each change of page. */
export default function InboxCount() {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  useEffect(() => {
    readInbox().then((jobs) => setCount(countOf(jobs)), () => undefined);
  }, [pathname]);
  if (!count) return null;
  return (
    <span className="tool-nav-label ml-auto rounded-full bg-brand-aqua px-2 text-[11px] font-medium text-[#06201d]">
      {count}
    </span>
  );
}
