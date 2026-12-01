import { Layout } from "../components/Layout.tsx";

export function ExportsPage() {
  return (
    <Layout
      title="Exports"
      subtitle="Export manifests and artifact refs from the Motif service"
      breadcrumbs={[{ label: "Exports" }]}
    >
      <p className="m-0 max-w-[56ch] text-paper-muted">
        This view reads export manifests and artifact references through the
        existing Motif artifact APIs (for example export profiles on identity
        modules). The gallery does not call the network itself; listings will
        bind to those APIs when wired.
      </p>
    </Layout>
  );
}