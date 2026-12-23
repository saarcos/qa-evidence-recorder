import type { ConsoleEvent, ConsoleLevel } from "../model/events";

export interface ConsoleGroup {
  level: ConsoleLevel;
  text: string;
  stack?: string;
  count: number;
  firstAt: number;
  lastAt: number;
}

export function consoleGroups(messages: readonly ConsoleEvent[]): ConsoleGroup[] {
  const groups = new Map<string, ConsoleGroup>();
  for (const { level, text, stack, at } of messages.toSorted((a, b) => a.at - b.at)) {
    const key = `${level} ${text}`;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
      group.lastAt = at;
    } else {
      groups.set(key, {
        level,
        text,
        ...(stack !== undefined && { stack }),
        count: 1,
        firstAt: at,
        lastAt: at,
      });
    }
  }
  return [...groups.values()];
}
