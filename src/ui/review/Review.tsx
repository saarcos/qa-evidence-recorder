import { useState } from "react";
import type { TesterAction } from "@/application/ports";
import type { ScriptEvent } from "@/core/model/events";
import type { Screenshot } from "@/core/model/bug";
import { actionTexts } from "@/core/report/action-text";
import { elapsedTime } from "@/core/report/elapsed-time";
import type { BugActions, NumberedBug } from "../bugs/bug-actions";
import { BugItem } from "../bugs/BugItem";
import { ScreenshotItem, type ScreenshotActions } from "./ScreenshotItem";
import { ScriptItem, type ScriptActions } from "../scripts/ScriptItem";
import { StepItem, type StepActions } from "./StepItem";

interface ReviewProps {
  startedAt: number;
  steps: TesterAction[];
  bugs: NumberedBug[];
  scripts: ScriptEvent[];
  screenshots: Screenshot[];
  stepActions: StepActions;
  scriptActions: ScriptActions;
  bugActions: BugActions;
  screenshotActions: ScreenshotActions;
}

type Filter = "all" | "bugs" | "steps" | "scripts" | "screenshots";

export function Review({
  startedAt,
  steps,
  bugs,
  scripts,
  screenshots,
  stepActions,
  scriptActions,
  bugActions,
  screenshotActions,
}: ReviewProps) {
  const [chosenFilter, setFilter] = useState<Filter>("all");
  const filter = chosenFilter === "scripts" && scripts.length === 0 ? "all" : chosenFilter;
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
  const scriptItems = scripts
    .toSorted((a, b) => a.at - b.at || a.seq - b.seq)
    .map((script, index) => ({
      id: script.id,
      at: script.at,
      className: "plain",
      content: (
        <ScriptItem
          script={script}
          index={index}
          time={timeOf(script.at)}
          actions={scriptActions}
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
    all: [
      ...stepItems,
      ...scriptItems,
      ...bugItems,
      ...screenshotItems.filter(({ isLoose }) => isLoose),
    ].sort((a, b) => a.at - b.at),
    bugs: bugItems,
    steps: stepItems,
    scripts: scriptItems,
    screenshots: screenshotItems,
  };
  const filters: { name: Filter; label: string }[] = [
    { name: "all", label: "All" },
    { name: "bugs", label: `Bugs ${String(bugs.length)}` },
    { name: "steps", label: `Steps ${String(steps.length)}` },
    ...(scripts.length > 0
      ? [{ name: "scripts" as const, label: `Scripts ${String(scripts.length)}` }]
      : []),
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
