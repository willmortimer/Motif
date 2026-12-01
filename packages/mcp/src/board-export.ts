import { notImplementedPayload } from "./service.ts";

/**
 * board.render exists as a MotifOperation name but is not implemented by the
 * service runner. Do not shell out to the CLI.
 */
export async function renderBoardViaService(_args: {
  boardId: string;
  design?: string;
  designs?: string;
}) {
  return notImplementedPayload("board.render");
}

/**
 * identity.export exists as a MotifOperation name but is not implemented by the
 * service runner. Do not shell out to the CLI.
 */
export async function exportRecipeViaService(_args: {
  recipe: string;
  selector: string;
}) {
  return notImplementedPayload("identity.export");
}
