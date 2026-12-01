/**
 * Stdin JSON helper for recipe bundles and identity role renders.
 * Python publishes the returned bytes; this process does not write the object store.
 */
import { createHash } from "node:crypto";

import {
  getDesign,
  getIdentity,
  loadProject,
  resolveSelector,
  type LoadedVariant,
  type MotifProject,
} from "@motif/project";
import {
  buildRecipeBundle,
  isExportRecipe,
  renderDesign,
  type ExportRecipe,
} from "@motif/renderer";
import {
  buildThemeSheet,
  paletteRolesFromIdentity,
} from "@motif/theme";

type HelperRequest =
  | {
      op: "recipe.bundle";
      projectRoot: string;
      recipe: string;
      selector: string;
    }
  | {
      op: "identity.load";
      projectRoot: string;
      identityId: string;
    }
  | {
      op: "identity.roles";
      projectRoot: string;
      identityId: string;
    };

type HelperFile = {
  id: string;
  relativePath: string;
  mediaType: string;
  format: string;
  sha256: string;
  bytes: number;
  base64: string;
  width?: number;
  height?: number;
};

function fail(code: string, error: string): never {
  process.stdout.write(JSON.stringify({ ok: false, code, error }));
  process.exit(1);
}

function sha256Hex(data: string | Uint8Array): string {
  const buf = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
  return createHash("sha256").update(buf).digest("hex");
}

function toFile(
  id: string,
  relativePath: string,
  data: string | Uint8Array,
  format: string,
  mediaType: string,
  width?: number,
  height?: number,
): HelperFile {
  const buf = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
  const file: HelperFile = {
    id,
    relativePath,
    mediaType,
    format,
    sha256: sha256Hex(buf),
    bytes: buf.byteLength,
    base64: buf.toString("base64"),
  };
  if (width !== undefined) {
    file.width = width;
  }
  if (height !== undefined) {
    file.height = height;
  }
  return file;
}

function requireRenderedSvg(
  rendered: { svg?: string },
  selector: string,
): string {
  if (typeof rendered.svg !== "string" || rendered.svg.trim() === "") {
    fail("render_failed", `selector "${selector}" did not produce SVG`);
  }
  return rendered.svg;
}

function parseSelectorParts(selector: string): {
  designId: string;
  variantId: string;
} {
  const slash = selector.indexOf("/");
  if (slash <= 0 || slash === selector.length - 1) {
    fail(
      "invalid_request",
      `selector must be design/variant (got "${selector}")`,
    );
  }
  return {
    designId: selector.slice(0, slash),
    variantId: selector.slice(slash + 1),
  };
}

async function renderSelectorSvg(
  project: MotifProject,
  selector: string,
): Promise<{ svg: string; designId: string; variantId: string }> {
  const { designId, variantId } = parseSelectorParts(selector);
  const design = getDesign(project, designId);
  if (!design) {
    fail("not_found", `design not found: ${designId}`);
  }
  const matches = resolveSelector(project, selector).matches;
  if (matches.length !== 1 || matches[0] === undefined) {
    fail(
      "render_failed",
      `selector "${selector}" matched ${matches.length} variants`,
    );
  }
  const match = matches[0];
  const variant: LoadedVariant | undefined = match.variant;
  const rendered = renderDesign({
    design: design.definition,
    ...(variant?.args !== undefined ? { variantArgs: variant.args } : {}),
    request: {
      designId,
      variantId,
      ...(variant?.seed !== undefined ? { seed: variant.seed } : {}),
      ...(variant?.time !== undefined ? { time: variant.time } : {}),
      ...(variant?.frame !== undefined ? { frame: variant.frame } : {}),
    },
  });
  return {
    svg: requireRenderedSvg(rendered, selector),
    designId,
    variantId,
  };
}

function primarySvgFile(files: HelperFile[]): HelperFile | undefined {
  const svgFiles = files.filter(
    (file) =>
      file.format === "svg" ||
      file.mediaType === "image/svg+xml" ||
      file.relativePath.endsWith(".svg"),
  );
  return svgFiles[0];
}

async function recipeBundle(request: {
  projectRoot: string;
  recipe: string;
  selector: string;
}): Promise<void> {
  if (!isExportRecipe(request.recipe)) {
    fail("invalid_request", `unknown export recipe "${request.recipe}"`);
  }
  const recipe = request.recipe as ExportRecipe;
  const project = await loadProject(request.projectRoot);
  const rendered = await renderSelectorSvg(project, request.selector);
  const design = getDesign(project, rendered.designId);
  if (!design) {
    fail("not_found", `design not found: ${rendered.designId}`);
  }
  const bundle = buildRecipeBundle(recipe, {
    svg: rendered.svg,
    designId: rendered.designId,
    variantId: rendered.variantId,
    canvas: design.definition.canvas,
    name: design.title,
  });
  const files = bundle.files.map((file) =>
    toFile(
      file.relativePath,
      file.relativePath,
      file.data,
      file.format,
      file.mediaType ?? "application/octet-stream",
      file.width,
      file.height,
    ),
  );
  const primary = primarySvgFile(files);
  process.stdout.write(
    JSON.stringify({
      ok: true,
      op: "recipe.bundle",
      recipe,
      designId: rendered.designId,
      variantId: rendered.variantId,
      primarySvgSha256: primary?.sha256 ?? null,
      primarySvgRelativePath: primary?.relativePath ?? null,
      files,
    }),
  );
}

async function identityLoad(request: {
  projectRoot: string;
  identityId: string;
}): Promise<void> {
  const project = await loadProject(request.projectRoot);
  const identity = getIdentity(project, request.identityId);
  if (!identity) {
    fail("not_found", `identity not found: ${request.identityId}`);
  }
  process.stdout.write(
    JSON.stringify({
      ok: true,
      op: "identity.load",
      identity: identity.definition,
    }),
  );
}

function resolveLockupSelector(
  lockups: Record<string, string>,
): string | undefined {
  if (typeof lockups.primary === "string" && lockups.primary.trim() !== "") {
    return lockups.primary;
  }
  const entries = Object.entries(lockups).filter(
    ([, value]) => typeof value === "string" && value.trim() !== "",
  );
  if (entries.length === 1) {
    return entries[0]?.[1];
  }
  return undefined;
}

async function identityRoles(request: {
  projectRoot: string;
  identityId: string;
}): Promise<void> {
  const project = await loadProject(request.projectRoot);
  const identity = getIdentity(project, request.identityId);
  if (!identity) {
    fail("not_found", `identity not found: ${request.identityId}`);
  }
  const definition = identity.definition;
  const files: HelperFile[] = [];
  const roles: Record<string, string | null> = {
    mark: definition.marks.primary ?? null,
    wordmark: definition.wordmarks.primary ?? null,
    lockup: resolveLockupSelector(definition.lockups) ?? null,
    theme: definition.themes.default ?? null,
    small: definition.marks.small ?? null,
    mono: definition.marks.mono ?? null,
  };

  const renderRole = async (role: string, selector: string | null) => {
    if (selector === null || selector.trim() === "") {
      return;
    }
    const rendered = await renderSelectorSvg(project, selector);
    files.push(
      toFile(role, `${role}.svg`, rendered.svg, "svg", "image/svg+xml"),
    );
  };

  await renderRole("mark", roles.mark ?? null);
  await renderRole("wordmark", roles.wordmark ?? null);
  await renderRole("lockup", roles.lockup ?? null);
  await renderRole("small", roles.small ?? null);
  await renderRole("mono", roles.mono ?? null);

  const palette = paletteRolesFromIdentity(definition);
  if (definition.themes.default && Object.keys(palette).length > 0) {
    const sheet = buildThemeSheet(palette);
    files.push(toFile("theme", "theme.css", sheet, "css", "text/css"));
  }

  process.stdout.write(
    JSON.stringify({
      ok: true,
      op: "identity.roles",
      identityId: definition.id,
      roles,
      files,
    }),
  );
}

async function main(): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail("invalid_request", "export helper stdin must be JSON");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    fail("invalid_request", "export helper stdin must be a JSON object");
  }
  const request = parsed as HelperRequest;
  if (request.op === "recipe.bundle") {
    await recipeBundle(request);
    return;
  }
  if (request.op === "identity.load") {
    await identityLoad(request);
    return;
  }
  if (request.op === "identity.roles") {
    await identityRoles(request);
    return;
  }
  fail("invalid_request", "unknown export helper op");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  fail("internal", message);
});
