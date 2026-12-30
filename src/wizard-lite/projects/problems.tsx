import { useEffect, useState } from "react";
import { lite, type Problem } from "../api";
import { day } from "./project-card";

/** For the team: what people reported from their projects, the last first. */
export default function Problems() {
  const [list, setList] = useState<Problem[]>([]),
    [error, setError] = useState("");
  useEffect(() => { lite.problems().then(setList, (e: Error) => setError(e.message)); }, []);
  if (error) return <p className="message error" role="alert">{error}</p>;
  if (!list.length) return null;
  return (
    <section className="wl-problems">
      <h2>Problems reported</h2>
      <ul>
        {list.map((p) => (
          <li key={p.id}>
            <p>{p.text}</p>
            <small>{p.person}, {p.email}, {day(p.at)}. Project: {p.project}, number {p.project_id}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
