import { Select } from "@/components/ui/select";
import type { ChatConfig } from "./types";

type Props = {
  config: ChatConfig | null;
  model: string;
  disabled: boolean;
  onChange: (model: string) => void;
};

export function ModelConnectionSelect({
  config,
  model,
  disabled,
  onChange,
}: Props) {
  const models = config?.model_options ?? [];
  const current = models.find((m) => m.value === model);
  const connections = [
    ...new Map(
      models
        .filter((m) => m.connection_id !== "environment" || m.ready)
        .map((m) => [
          m.connection_id,
          {
            value: m.connection_id,
            label: m.connection_name,
          },
        ]),
    ).values(),
  ];
  return (
    <Select
      aria-label="Model connection"
      placeholder="Choose connection"
      value={
        connections.some((c) => c.value === current?.connection_id)
          ? current!.connection_id
          : ""
      }
      disabled={disabled || !connections.length}
      options={connections}
      onValueChange={(id) => {
        const available = models.filter((m) => m.connection_id === id);
        const next =
          available.find((m) => m.connection_default && m.ready) ??
          available.find((m) => m.ready) ??
          available[0];
        if (next) onChange(next.value);
      }}
    />
  );
}

export function ComposerModelSelect({
  config,
  model,
  disabled,
  onChange,
}: Props) {
  const models = config?.model_options ?? [];
  const current = models.find((m) => m.value === model);
  const available = current
    ? models.filter((m) => m.connection_id === current.connection_id)
    : [];
  return (
    <Select
      aria-label="Chat model"
      placeholder="Choose model"
      className="chat-composer-model"
      value={current?.value ?? ""}
      disabled={disabled || !available.length}
      onValueChange={onChange}
      options={available.map((m) => ({ value: m.value, label: m.model_name }))}
    />
  );
}
