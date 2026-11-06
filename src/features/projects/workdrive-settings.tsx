import { useEffect, useState } from "react";
import { FolderOpen, Loader2 } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Config = { team_id?: string; root_id?: string };

/** Admin setting: the WorkDrive "All project" folder that holds <pipeline>/<project>/Client Data. */
export default function WorkdriveSettings() {
  const [config, setConfig] = useState<Config>({}),
    [link, setLink] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [note, setNote] = useState("");
  useEffect(() => {
    void api<Config>("/projects/sources/zoho/workdrive")
      .then(setConfig)
      .catch((e) => setError(e.message));
  }, []);
  async function save() {
    setBusy(true);
    setError("");
    setNote("");
    try {
      setConfig(
        await api<Config>(
          "/projects/sources/zoho/workdrive",
          json({ link }, "PUT"),
        ),
      );
      setLink("");
      setNote("Saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function test() {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const result = await api<{ pipelines: string[] }>(
        "/projects/sources/zoho/workdrive/test",
        json({}),
      );
      setNote(
        result.pipelines.length
          ? "Access confirmed. Pipeline folders: " +
              result.pipelines.join(", ") +
              "."
          : "Access confirmed, but the folder is empty.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="profile-section">
      <div className="profile-section-heading">
        <h2>Zoho WorkDrive data</h2>
        <p>
          The "All project" folder holding
          pipeline / project / Client Data for projects created from Zoho.
        </p>
      </div>
      <div className="workdrive-settings">
        {config.root_id && (
          <p className="form-note">
            <FolderOpen size={13} aria-hidden="true" /> Folder{" "}
            <code>{config.root_id}</code> (team <code>{config.team_id}</code>)
          </p>
        )}
        <label>
          WorkDrive link of the All project folder
          <Input
            value={link}
            disabled={busy}
            placeholder="https://workdrive.zoho.com/.../teams/.../ws/.../folders/files"
            autoComplete="off"
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        <div className="workdrive-settings-actions">
          <Button disabled={busy || !link.trim()} onClick={() => void save()}>
            Save folder
          </Button>
          <Button
            variant="outline"
            disabled={busy || !config.root_id}
            onClick={() => void test()}
          >
            {busy && <Loader2 size={14} className="spin" />} Test access
          </Button>
        </div>
        {note && <p role="status">{note}</p>}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
