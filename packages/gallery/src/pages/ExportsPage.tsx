import { useState } from "react";

import { EmptyState, Layout } from "../components/Layout.tsx";
import type { GalleryIdentity } from "../types.ts";

const RECIPE_OPTIONS = [
  "mark",
  "app-icon",
  "favicon",
  "ios-app-icon",
  "android-icon",
  "macos-icon",
  "social-card",
] as const;

interface ManifestFile {
  id?: string;
  sha256?: string;
  mediaType?: string;
  bytes?: number;
}

interface ExportManifest {
  identityId?: string;
  profile?: string;
  files?: ManifestFile[];
}

interface ExportsPageProps {
  identities: readonly GalleryIdentity[];
  projectRoot: string;
}

function collectIdentityRoles(identity: GalleryIdentity): Array<{
  role: string;
  selector: string;
}> {
  const roles: Array<{ role: string; selector: string }> = [];
  if (identity.marks.primary) {
    roles.push({ role: "mark", selector: identity.marks.primary });
  }
  if (identity.wordmarks.primary) {
    roles.push({ role: "wordmark", selector: identity.wordmarks.primary });
  }
  const lockup =
    identity.lockups.primary ??
    (Object.keys(identity.lockups).length === 1
      ? Object.values(identity.lockups)[0]
      : undefined);
  if (lockup) {
    roles.push({ role: "lockup", selector: lockup });
  }
  if (identity.themes.default) {
    roles.push({ role: "theme", selector: identity.themes.default });
  }
  if (identity.marks.small) {
    roles.push({ role: "small", selector: identity.marks.small });
  }
  if (identity.marks.mono) {
    roles.push({ role: "mono", selector: identity.marks.mono });
  }
  return roles;
}

async function postJson(
  path: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = { error: text };
    }
  }
  if (!response.ok) {
    const message =
      parsed !== null &&
      typeof parsed === "object" &&
      "error" in parsed &&
      typeof (parsed as { error?: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return parsed;
}

function manifestRoleIds(manifest: ExportManifest | null): string[] {
  if (!manifest?.files) {
    return [];
  }
  return manifest.files
    .map((file) => file.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
}

export function ExportsPage({ identities, projectRoot }: ExportsPageProps) {
  const [recipe, setRecipe] = useState<string>("mark");
  const [selector, setSelector] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewSha, setPreviewSha] = useState<string | null>(null);
  const [previewRecipe, setPreviewRecipe] = useState<string | null>(null);
  const [manifest, setManifest] = useState<ExportManifest | null>(null);
  const [manifestSource, setManifestSource] = useState<string | null>(null);

  const defaultSelector =
    selector ||
    identities[0]?.marks.primary ||
    identities[0]?.wordmarks.primary ||
    "";

  async function runPreview() {
    setBusy("preview");
    setError(null);
    try {
      const result = (await postJson("/api/v1/recipes/preview", {
        projectRoot,
        recipe,
        selector: defaultSelector,
      })) as {
        primarySvgSha256?: string;
        recipe?: string;
      };
      setPreviewSha(
        typeof result.primarySvgSha256 === "string"
          ? result.primarySvgSha256
          : null,
      );
      setPreviewRecipe(
        typeof result.recipe === "string" ? result.recipe : recipe,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function runPublishRecipe() {
    setBusy("recipe-export");
    setError(null);
    try {
      const result = (await postJson("/api/v1/recipes/export", {
        projectRoot,
        recipe,
        selector: defaultSelector,
      })) as { manifest?: ExportManifest };
      setManifest(result.manifest ?? null);
      setManifestSource(`recipe:${recipe}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function runPublishIdentity(identityId: string, profile?: string) {
    setBusy(`identity:${identityId}`);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        projectRoot,
        identityId,
      };
      if (profile !== undefined && profile.length > 0) {
        body.profile = profile;
      }
      const result = (await postJson(
        "/api/v1/identity/export",
        body,
      )) as { manifest?: ExportManifest };
      setManifest(result.manifest ?? null);
      setManifestSource(`identity:${identityId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const roleIds = manifestRoleIds(manifest);

  return (
    <Layout
      title="Exports"
      subtitle="Preview and publish recipe bundles and identity role manifests"
      breadcrumbs={[{ label: "Exports" }]}
    >
      <section className="mb-6 rounded-[14px] border border-line bg-surface px-4 py-4">
        <h2 className="m-0 mb-3 font-display text-[1rem] tracking-tight">
          Recipe preview / publish
        </h2>
        <div className="mb-3 flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-[0.8rem] text-paper-muted">
            Recipe
            <select
              className="rounded-md border border-line bg-paper px-2 py-1 font-mono text-[0.85rem] text-ink"
              value={recipe}
              onChange={(event) =>
                setRecipe((event.target as HTMLSelectElement).value)
              }
            >
              {RECIPE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-[0.8rem] text-paper-muted">
            Selector
            <input
              className="rounded-md border border-line bg-paper px-2 py-1 font-mono text-[0.85rem] text-ink"
              value={selector}
              placeholder={defaultSelector || "design/variant"}
              onInput={(event) =>
                setSelector((event.target as HTMLInputElement).value)
              }
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-md border border-line bg-paper px-3 py-1.5 text-[0.85rem]"
            disabled={busy !== null || defaultSelector.length === 0}
            onClick={() => {
              void runPreview();
            }}
          >
            {busy === "preview" ? "Previewing…" : "Preview bundle"}
          </button>
          <button
            type="button"
            className="rounded-md border border-line bg-paper px-3 py-1.5 text-[0.85rem]"
            disabled={busy !== null || defaultSelector.length === 0}
            onClick={() => {
              void runPublishRecipe();
            }}
          >
            {busy === "recipe-export" ? "Publishing…" : "Publish bundle"}
          </button>
        </div>
        {previewSha ? (
          <p className="mt-3 m-0 font-mono text-[0.78rem] text-paper-muted">
            Preview {previewRecipe}: primary SVG sha256 {previewSha}
          </p>
        ) : null}
      </section>

      {identities.length === 0 ? (
        <EmptyState message="No identities in this project." />
      ) : (
        <ul className="m-0 mb-6 grid list-none gap-3 p-0">
          {identities.map((identity) => {
            const roles = collectIdentityRoles(identity);
            const profiles = Object.entries(identity.exportProfiles);
            return (
              <li
                key={identity.id}
                className="rounded-[14px] border border-line bg-surface px-4 py-3"
              >
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <strong className="font-display text-[0.95rem] tracking-tight">
                    {identity.title}
                  </strong>
                  <span className="font-mono text-[0.78rem] text-paper-muted">
                    {identity.id}
                  </span>
                </div>
                <p className="m-0 mb-2 text-[0.8rem] text-paper-muted">
                  Approved roles
                </p>
                {roles.length === 0 ? (
                  <p className="m-0 mb-3 text-[0.8rem] text-paper-faint">
                    No mark / wordmark / lockup / theme / small / mono roles.
                  </p>
                ) : (
                  <ul className="m-0 mb-3 grid list-none gap-1 p-0 font-mono text-[0.78rem]">
                    {roles.map((entry) => (
                      <li key={`${identity.id}-${entry.role}`}>
                        <span className="text-paper-muted">{entry.role}</span>{" "}
                        <span>{entry.selector}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {profiles.length > 0 ? (
                  <p className="m-0 mb-3 font-mono text-[0.75rem] text-paper-faint">
                    Profiles:{" "}
                    {profiles.map(([name]) => name).join(", ")}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="rounded-md border border-line bg-paper px-3 py-1.5 text-[0.85rem]"
                  disabled={busy !== null}
                  onClick={() => {
                    void runPublishIdentity(
                      identity.id,
                      profiles[0]?.[0],
                    );
                  }}
                >
                  {busy === `identity:${identity.id}`
                    ? "Publishing…"
                    : "Publish identity"}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {error ? (
        <p className="m-0 mb-4 text-[0.85rem] text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {manifest ? (
        <section className="rounded-[14px] border border-line bg-surface px-4 py-4">
          <h2 className="m-0 mb-2 font-display text-[1rem] tracking-tight">
            Export manifest
          </h2>
          <p className="m-0 mb-2 font-mono text-[0.78rem] text-paper-muted">
            {manifestSource} · identityId={manifest.identityId ?? "—"} ·
            profile={manifest.profile ?? "—"}
          </p>
          {roleIds.length === 0 ? (
            <p className="m-0 text-[0.85rem] text-paper-muted">
              Manifest has no file ids.
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-1 p-0 font-mono text-[0.8rem]">
              {roleIds.map((id) => (
                <li key={id}>{id}</li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </Layout>
  );
}
