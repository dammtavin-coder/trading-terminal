import clsx from "clsx";

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={clsx("rounded-2xl border border-line bg-card", className)}>{children}</section>;
}

/** Placeholder used while a page is waiting for its build step. No fake numbers. */
export function ComingSoon({ step, what }: { step: string; what: string[] }) {
  return (
    <Card className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-accent">
        Built in {step}
      </div>
      <p className="max-w-md text-muted">This page is wired into the layout. Its live data arrives in a later step:</p>
      <ul className="flex max-w-xl flex-wrap justify-center gap-2">
        {what.map((w) => (
          <li key={w} className="rounded-md border border-line bg-bg/40 px-2.5 py-1 text-[12px] text-muted">
            {w}
          </li>
        ))}
      </ul>
    </Card>
  );
}
