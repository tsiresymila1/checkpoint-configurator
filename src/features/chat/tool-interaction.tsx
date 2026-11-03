import { flushSync } from "react-dom";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

export type ToolUiAction = {
  action: string;
  value?: string;
  target?: string;
  visible?: boolean;
};
type Handler = (
  action: ToolUiAction,
) => Record<string, unknown> | Promise<Record<string, unknown>>;
const Context = createContext<{
  register: (handler: Handler) => () => void;
  dispatch: Handler;
} | null>(null);

export function ToolInteractionProvider({ children }: { children: ReactNode }) {
  const handler = useRef<Handler | null>(null);
  const value = useMemo(
    () => ({
      register(next: Handler) {
        handler.current = next;
        return () => {
          if (handler.current === next) handler.current = null;
        };
      },
      async dispatch(action: ToolUiAction) {
        if (!handler.current)
          throw new Error("The active tool interface is not ready.");
        let result: ReturnType<Handler> = {};
        flushSync(() => {
          result = handler.current!(action);
        });
        return result;
      },
    }),
    [],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useActiveToolInteraction(handler: Handler) {
  const context = useContext(Context);
  const latest = useRef(handler);
  latest.current = handler;
  useLayoutEffect(
    () => context?.register((action) => latest.current(action)),
    [context],
  );
}

export function useToolInteraction() {
  return useContext(Context)?.dispatch;
}

export function choose<T extends string>(
  value: string | undefined,
  options: readonly T[],
): T {
  if (!options.includes(value as T))
    throw new Error(`Choose one of: ${options.join(", ")}.`);
  return value as T;
}
