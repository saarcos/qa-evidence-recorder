import type { RecentActions } from "@/application/ports";
import { actionTexts } from "@/core/report/action-text";

const SHOWN_STEPS = 5;

export function RecentSteps({ actions: { total, latest } }: { actions: RecentActions }) {
  if (total === 0) return null;
  const texts = actionTexts(latest).slice(-SHOWN_STEPS);
  const shown = latest.slice(-SHOWN_STEPS);
  return (
    <section className="steps" aria-labelledby="steps-heading">
      <h3 id="steps-heading">Latest steps</h3>
      <ol start={total - shown.length + 1}>
        {shown.map(({ id }, index) => (
          <li key={id}>{texts[index]}</li>
        ))}
      </ol>
    </section>
  );
}
