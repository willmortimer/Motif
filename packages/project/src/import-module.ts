import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  interopDefault: true,
});

export async function importModule<T = Record<string, unknown>>(
  modulePath: string,
): Promise<T> {
  return (await jiti.import(modulePath)) as T;
}

export function getNamedExports(
  moduleNamespace: Record<string, unknown>,
): ReadonlyArray<readonly [string, unknown]> {
  return Object.entries(moduleNamespace).filter(
    ([name]) => name !== "default",
  );
}
