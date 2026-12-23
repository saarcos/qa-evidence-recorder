import type { RecentActions } from "@/application/ports";
import { actionTexts } from "@/core/report/action-text";

const SHOWN_STEPS = 5;

export function RecentSteps({ actions: { total, latest } }: { actions: RecentActions }) {
  if (total === 0) return null;
  const texts = actionTexts(latest).slice(-SHOWN_STEPS);
  const shown = latest.slice(-SHOWN_STEPS);
  const skipped = total - shown.length;
  return (
    <section aria-labelledby="steps-heading">
      <h2 id="steps-heading">Latest steps</h2>
      <ol
        className="card numbered"
        start={skipped + 1}
        style={{ counterReset: `step ${String(skipped)}` }}
      >
        {shown.map(({ id }, index) => (
          <li key={id}>{texts[index]}</li>
        ))}
      </ol>
    </section>
  );
}
