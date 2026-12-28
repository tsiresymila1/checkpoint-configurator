import IssueRow from "@/features/jobs/issues/issue-row";
import Panel, { Empty } from "@/features/jobs/page/panel";
import type { Issue, JobFile } from "@/features/jobs/types";

type Props = { issues: Issue[]; files: JobFile[]; onChange: (issues: Issue[]) => void };

/** The problems reported by the client and the partners, and the whole exchange. */
export default function IssuesPanel({ issues, files, onChange }: Props) {
  return (
    <Panel title="Reported problems">
      {!issues.length && <Empty>No problem reported.</Empty>}
      <ul>
        {issues.map((issue) => (
          <IssueRow
            key={issue.id}
            issue={issue}
            drawing={files.find((file) => file.id === issue.file_id)?.name}
            onChange={onChange}
          />
        ))}
      </ul>
    </Panel>
  );
}
