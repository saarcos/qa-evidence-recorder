import { useState } from "react";
import type { TesterAction } from "@/application/ports";
import type { Screenshot } from "@/core/model/bug";
import { actionTexts } from "@/core/report/action-text";
import { elapsedTime } from "@/core/report/elapsed-time";
import type { BugActions, NumberedBug } from "../bugs/bug-actions";
import { BugItem } from "../bugs/BugItem";
import { ScreenshotItem, type ScreenshotActions } from "./ScreenshotItem";
import { StepItem, type StepActions } from "./StepItem";

interface ReviewProps {
  startedAt: number;
  steps: TesterAction[];
  bugs: NumberedBug[];
  screenshots: Screenshot[];
  stepActions: StepActions;
  bugActions: BugActions;
  screenshotActions: ScreenshotActions;
}

type Filter = "all" | "bugs" | "steps" | "screenshots";

export function Review({
  startedAt,
  steps,
  bugs,
  screenshots,
  stepActions,
  bugActions,
  screenshotActions,
}: ReviewProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const texts = actionTexts(steps);
  const timeOf = (at: number) => elapsedTime(at - startedAt);

  const stepItems = steps.map((action, index) => ({
    id: action.id,
    at: action.at,
    className: "plain",
    content: (
      <StepItem
        action={action}
        number={index + 1}
        text={texts[index] ?? ""}
        time={timeOf(action.at)}
        actions={stepActions}
      />
    ),
  }));
  const bugItems = bugs.map(({ bug, number }) => ({
    id: bug.id,
    at: bug.markedAt,
    className: "card",
    content: <BugItem bug={bug} number={number} actions={bugActions} />,
  }));
  const screenshotItems = screenshots.map((screenshot, index) => {
    const owner = bugs.find(({ bug }) => bug.screenshotIds.includes(screenshot.id));
    return {
      id: screenshot.id,
      at: screenshot.takenAt,
      isLoose: owner === undefined,
      className: filter === "screenshots" ? "card large" : "plain",
      content: (
        <ScreenshotItem
          screenshot={screenshot}
          number={index + 1}
          bugNumber={owner?.number ?? null}
          time={timeOf(screenshot.takenAt)}
          actions={screenshotActions}
        />
      ),
    };
  });
  const items = {
    all: [...stepItems, ...bugItems, ...screenshotItems.filter(({ isLoose }) => isLoose)].sort(
      (a, b) => a.at - b.at,
    ),
    bugs: bugItems,
    steps: stepItems,
    screenshots: screenshotItems,
  };
  const filters: { name: Filter; label: string }[] = [
    { name: "all", label: "All" },
    { name: "bugs", label: `Bugs ${String(bugs.length)}` },
    { name: "steps", label: `Steps ${String(steps.length)}` },
    { name: "screenshots", label: `Shots ${String(screenshots.length)}` },
  ];

  return (
    <>
      <div role="group" aria-label="Show" className="chips">
        {filters.map(({ name, label }) => (
          <button
            key={name}
            type="button"
            aria-pressed={filter === name}
            onClick={() => {
              setFilter(name);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {items[filter].length === 0 ? (
        <p className="hint">There is nothing here.</p>
      ) : (
        <ol className="evidence" aria-label="Evidence">
          {items[filter].map(({ id, className, content }) => (
            <li key={id} className={className}>
              {content}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
