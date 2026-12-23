import type { SessionState } from "@/core/model/session";
import { Icon } from "../components/Icon";

export function StatusMark({ status }: { status: SessionState }) {
  if (status === "stopped") return <Icon name="check" />;
  return <span className="status-mark" aria-hidden="true" />;
}
