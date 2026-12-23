import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="note" className="notice">
      <Icon name="warning" />
      <p>{children}</p>
    </div>
  );
}
