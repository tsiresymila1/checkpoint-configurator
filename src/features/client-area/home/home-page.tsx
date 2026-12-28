import { Link } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import FileList from "@/features/client-area/documents/file-list";
import { useLanguage } from "@/features/client-area/language";
import { useArea } from "@/features/client-area/layout/client-layout";
import ProjectCard from "@/features/client-area/projects/project-card";
import { isPartner } from "@/features/client-area/roles";
import Panel, { Empty } from "@/features/jobs/page/panel";

const SHOWN_PROJECTS = 3;
const SHOWN_FILES = 5;

/** A client reads first where the projects are. A partner comes for the drawings, so they are first. */
export default function HomePage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { company } = useArea();
  const blocks = [<Projects key="projects" />, <Files key="files" />];
  return (
    <>
      <h1 className="m-0">{t("Hello {name}", { name: user!.name.split(" ")[0] })}</h1>
      {company && <p className="mt-2 text-muted-foreground">{company}</p>}
      <div className="mt-9 grid gap-11">{isPartner(user!) ? blocks.reverse() : blocks}</div>
    </>
  );
}

function Projects() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { jobs } = useArea();
  const running = jobs.filter((job) => !job.delivered_on);
  const shown = (running.length ? running : jobs).slice(0, SHOWN_PROJECTS);
  const title = isPartner(user!) ? "Projects you work on" : running.length ? "Current projects" : "Your projects";
  return (
    <Panel title={t(title)} action={jobs.length > shown.length && <More to="/my/projects" label="All projects" />}>
      {!jobs.length && <Empty>{t("No project yet. Your Checkpoint contact can give you access.")}</Empty>}
      <ul>
        {shown.map((job) => (
          <ProjectCard key={job.id} job={job} />
        ))}
      </ul>
    </Panel>
  );
}

function Files() {
  const { t } = useLanguage();
  const { files } = useArea();
  return (
    <Panel
      title={t("Latest documents")}
      action={files.length > SHOWN_FILES && <More to="/my/documents" label="All documents" />}
    >
      <FileList files={files.slice(0, SHOWN_FILES)} showProject />
    </Panel>
  );
}

function More({ to, label }: { to: string; label: string }) {
  const { t } = useLanguage();
  return (
    <Link to={to} className="text-sm underline-offset-4 hover:underline">
      {t(label)}
    </Link>
  );
}
