import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Packaged agent skill templates copied by `motif init --capsule`. */
export const CAPSULE_SKILL_FILENAMES = [
  "motif-discover.md",
  "motif-explore.md",
  "motif-reconstruct.md",
  "motif-refine.md",
  "motif-critique.md",
  "motif-wordmark.md",
  "motif-identity.md",
  "motif-publish.md",
] as const;

const SKILLS_TEMPLATE_DIR = path.join(
  path.resolve(fileURLToPath(import.meta.url), "../../.."),
  "templates",
  "skills",
);

export interface SkillInstallAction {
  path: string;
  action: "created" | "skipped";
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Copy packaged skill templates into `<capsule>/skills/`, skipping names that exist.
 */
export async function installCapsuleSkills(
  projectRoot: string,
): Promise<SkillInstallAction[]> {
  const actions: SkillInstallAction[] = [];
  const skillsRoot = path.join(projectRoot, "skills");

  let names: string[];
  try {
    names = (await readdir(SKILLS_TEMPLATE_DIR))
      .filter((name) => name.endsWith(".md"))
      .sort();
  } catch {
    return actions;
  }

  await mkdir(skillsRoot, { recursive: true });

  for (const name of names) {
    const relativePath = `skills/${name}`;
    const destPath = path.join(skillsRoot, name);
    if (await pathExists(destPath)) {
      actions.push({ path: relativePath, action: "skipped" });
      continue;
    }
    const contents = await readFile(
      path.join(SKILLS_TEMPLATE_DIR, name),
      "utf8",
    );
    await writeFile(destPath, contents, "utf8");
    actions.push({ path: relativePath, action: "created" });
  }

  return actions;
}