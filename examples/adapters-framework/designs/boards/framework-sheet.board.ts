import { defineBoard } from "motif";

/**
 * Framework comparison board — depends on react-mark for graph edges.
 */
export default defineBoard({
  id: "framework-sheet",
  title: "Framework sheet",
  description: "Contact-style sheet for framework adapter marks.",
  tags: ["framework"],
  dependencies: ["react-mark", "vue-mark", "svelte-mark", "solid-mark"],
  adapter: "svg-string",
  canvas: { width: 320, height: 96, background: "#0B0F14" },
  render() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="96" viewBox="0 0 320 96">
  <text x="16" y="56" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="20">Framework adapters</text>
</svg>`;
  },
});
