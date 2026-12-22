import type { SessionCounters } from "@/application/ports";

interface CounterProps {
  label: string;
  failures: number;
  failureLabel: string;
  total: number;
}

function Counter({ label, failures, failureLabel, total }: CounterProps) {
  return (
    <div className="counter" role="group" aria-label={label}>
      <strong className={failures > 0 ? "counter-value has-failures" : "counter-value"}>
        {failures}
      </strong>
      <span>{failureLabel}</span>
      <small>of {total} in total</small>
    </div>
  );
}

export function Counters({ counters }: { counters: SessionCounters }) {
  return (
    <div className="counters">
      <Counter
        label="Console"
        failures={counters.consoleErrors}
        failureLabel="Console errors"
        total={counters.consoleMessages}
      />
      <Counter
        label="Network"
        failures={counters.failedRequests}
        failureLabel="Failed requests"
        total={counters.requests}
      />
    </div>
  );
}
