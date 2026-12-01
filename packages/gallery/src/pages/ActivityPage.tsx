import { Layout } from "../components/Layout.tsx";

export function ActivityPage() {
  return (
    <Layout
      title="Activity"
      subtitle="Recent operations and job history"
      breadcrumbs={[{ label: "Activity" }]}
    >
      <p className="m-0 max-w-[56ch] text-paper-muted">
        Operation receipts and job records come from the Motif job API. This page
        surfaces that history without issuing its own HTTP requests; the shell
        will hydrate from the same artifact and job endpoints the CLI uses.
      </p>
    </Layout>
  );
}