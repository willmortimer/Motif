import type { ReactNode } from "react";

function EvaluateSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="m-0 text-[0.8rem] font-semibold tracking-[0.08em] text-paper-faint uppercase">
        {title}
      </h3>
      <div className="text-[0.9rem] text-paper-muted">{children}</div>
    </section>
  );
}

export function EvaluatePanel() {
  return (
    <div className="flex flex-col gap-5">
      <EvaluateSection title="Engineering">
        <p className="m-0">
          Engineering checks (geometry, safe areas, and regression against
          baselines) read evaluation records and inspection artifacts from the
          Motif service. Nothing in the gallery posts to FastAPI from the
          browser.
        </p>
      </EvaluateSection>
      <EvaluateSection title="Perceptual">
        <p className="m-0">
          Perceptual scoring and hash comparisons use the same evaluation
          artifact API. Results appear here when records exist for this
          selector; the panel only displays data loaded with the project.
        </p>
      </EvaluateSection>
      <EvaluateSection title="Critique">
        <p className="m-0">
          The critique provider is off by default. Creative critique does not
          run automatically and this UI does not upload references or POST to
          FastAPI. Enable critique in service configuration when you want
          provider-backed notes stored as evaluation records.
        </p>
      </EvaluateSection>
    </div>
  );
}