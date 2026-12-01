import { Layout } from "../components/Layout.tsx";

export function SettingsPage() {
  return (
    <Layout
      title="Settings"
      subtitle="Gallery and project preferences"
      breadcrumbs={[{ label: "Settings" }]}
    >
      <p className="m-0 max-w-[56ch] text-paper-muted">
        Project settings and service configuration are loaded from existing
        artifact and job APIs on the Motif host. The browser gallery does not
        fetch those endpoints directly; controls here will mirror persisted
        project state when connected.
      </p>
    </Layout>
  );
}