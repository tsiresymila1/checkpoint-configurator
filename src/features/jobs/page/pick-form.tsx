import { useEffect, useState } from "react";
import FormDialog from "@/components/form-dialog";
import type { Choice } from "@/features/jobs/types";

type Props = {
  title: string;
  label: string;
  /** What to say when there is nothing to choose. */
  empty: string;
  submitLabel: string;
  load: () => Promise<Choice[]>;
  onPick: (id: string) => Promise<unknown>;
  onClose: () => void;
};

/** Chooses one thing in a list that comes from the server. */
export default function PickForm({ title, label, empty, submitLabel, load, onPick, onClose }: Props) {
  const [choices, setChoices] = useState<Choice[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    load().then(setChoices, (reason: Error) => {
      setError(reason.message);
      setChoices([]);
    });
  }, []); // loaded once, when the window opens

  const options = choices && [
    { value: "", label: choices.length ? "Choose" : "Nothing to choose" },
    ...choices.map((choice) => ({ value: choice.id, label: choice.name })),
  ];
  return (
    <FormDialog
      title={title}
      description={error || (choices?.length === 0 ? empty : undefined)}
      fields={options && [{ name: "id", label, type: "select", options, required: true }]}
      submitLabel={submitLabel}
      onSubmit={(values) => onPick(values.id)}
      onClose={onClose}
    />
  );
}
