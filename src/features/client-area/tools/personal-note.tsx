import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { readMemo, saveMemo, type MyJob } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import { useNotice } from "@/features/client-area/ui/notice";

/** One private note per person and per project. */
export default function PersonalNote({ job }: { job: MyJob }) {
  const { t } = useLanguage();
  const notify = useNotice();
  const [text, setText] = useState<string>();
  const [error, setError] = useState("");
  const fail = (reason: Error) => setError(reason.message);

  useEffect(() => {
    readMemo(job.id).then((memo) => setText(memo.text), fail);
  }, [job.id]);

  function save() {
    setError("");
    saveMemo(job.id, text!).then(() => notify("Note saved"), fail);
  }

  return (
    <div className="grid justify-items-start gap-3">
      <Textarea
        rows={8}
        maxLength={4000}
        disabled={text === undefined}
        value={text ?? ""}
        aria-label={t("My notes")}
        placeholder={t("Only you can see these notes.")}
        onChange={(event) => setText(event.target.value)}
      />
      {error && <p role="alert" className="form-error">{t(error)}</p>}
      <Button size="lg" disabled={text === undefined} onClick={save}>{t("Save note")}</Button>
    </div>
  );
}
