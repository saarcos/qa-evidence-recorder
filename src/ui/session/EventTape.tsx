import type { Bug } from "@/core/model/bug";
import {
  spreadPositions,
  tapePosition,
  tapeSlots,
  type TapeMarks,
  type TimeSpan,
} from "@/core/report/session-tape";

const SLOTS = 82;
const FLAG_DISTANCE = 0.075;

interface EventTapeProps {
  marks: TapeMarks;
  bugs: Bug[];
  span: TimeSpan;
}

const percent = (position: number) => `${String(position * 100)}%`;

const amount = (count: number, name: string) => `${String(count)} ${name}${count === 1 ? "" : "s"}`;

export function EventTape({ marks, bugs, span }: EventTapeProps) {
  const flags = spreadPositions(
    bugs.map(({ markedAt }) => tapePosition(markedAt, span)),
    FLAG_DISTANCE,
  );
  const summary = [
    amount(marks.steps.length, "step"),
    amount(marks.errors.length, "console error"),
    amount(bugs.length, "bug"),
  ].join(", ");

  return (
    <div role="img" aria-label={`Session tape: ${summary}`} className="tape">
      <div className="tape-flags">
        {bugs.map(({ id }, index) => (
          <span key={id} style={{ left: percent(flags[index] ?? 0) }}>
            {index + 1}
          </span>
        ))}
      </div>
      <div className="tape-track">
        {marks.gaps.map(({ from, to }) => {
          const start = tapePosition(from, span);
          const width = tapePosition(to ?? span.end, span) - start;
          return (
            <span
              key={from}
              className="tape-gap"
              style={{ left: percent(start), width: percent(width) }}
            />
          );
        })}
        {tapeSlots(marks, span, SLOTS).map(
          (slot, index) =>
            slot && (
              <span
                key={index}
                className={`tape-${slot}`}
                style={{ left: percent(index / (SLOTS - 1)) }}
              />
            ),
        )}
      </div>
    </div>
  );
}
