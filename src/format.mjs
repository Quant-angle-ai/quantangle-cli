export const MARKER = "<!-- quantangle-architecture-diff -->";

const list = (xs, f) => xs.map((x) => `- ${f(x)}`).join("\n");

/** Plain-text drift report. */
export function textDiff(d) {
  if (!d.drifted) return "No architecture change.";
  const out = [`Architecture drift: ${d.summary}`];
  if (d.added.length) out.push("", "Added:", list(d.added, (n) => `${n.label} (${n.type})`));
  if (d.removed.length) out.push("", "Removed:", list(d.removed, (n) => `${n.label} (${n.type})`));
  if (d.changed.length) out.push("", "Changed:", list(d.changed, (n) => `${n.before.label} -> ${n.after.label}`));
  if (d.edges.added.length) out.push("", "New links:", list(d.edges.added, (e) => `${e.source} -> ${e.target}`));
  if (d.edges.removed.length) out.push("", "Dropped links:", list(d.edges.removed, (e) => `${e.source} -> ${e.target}`));
  return out.join("\n");
}

/** Sticky PR comment body (the GitHub Action posts it; the marker lets it find and update the same comment). */
export function markdownComment(d, { base = "base" } = {}) {
  const lines = [MARKER, "### Architecture diagram", ""];
  lines.push(d.drifted ? `**Drift:** ${d.summary}` : "**No architecture change** in this pull request.", "");
  if (d.share?.id) lines.push(`[![Architecture diff](${d.share.url.replace(/\/r\/([^/]+)$/, "/api/v1/share/$1.png")})](${d.share.url})`, "");
  if (d.drifted) {
    const rows = [
      ...d.added.map((n) => `| added | ${esc(n.label)} | ${esc(n.type)} |`),
      ...d.removed.map((n) => `| removed | ${esc(n.label)} | ${esc(n.type)} |`),
      ...d.changed.map((n) => `| changed | ${esc(n.before.label)} -> ${esc(n.after.label)} | ${esc(n.after.type)} |`),
    ].slice(0, 60);
    if (rows.length) lines.push("| Change | Component | Kind |", "|---|---|---|", ...rows, "");
    const links = d.edges.added.length + d.edges.removed.length;
    if (links) lines.push(`Links: +${d.edges.added.length} / -${d.edges.removed.length}`, "");
  }
  if (d.before?.mermaid) lines.push(`<details><summary>Before (${esc(base)})</summary>`, "", "```mermaid", d.before.mermaid.trim(), "```", "", "</details>", "");
  if (d.after?.mermaid) lines.push("<details><summary>After (this pull request)</summary>", "", "```mermaid", d.after.mermaid.trim(), "```", "", "</details>", "");
  lines.push("<sub>Rendered by [Quantangle](https://quantangle.ai/docs/cli). Config files are analysed in memory and never stored.</sub>");
  return lines.join("\n");
}
const esc = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");

export const WORKFLOW = `name: architecture
on:
  pull_request:
permissions:
  contents: read
  pull-requests: write
jobs:
  diagram:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: Quant-angle-ai/quantangle-action@v1
        with:
          api-key: \${{ secrets.QUANTANGLE_API_KEY }}
`;
export const BADGE = "[![Architecture by Quantangle](https://quantangle.ai/api/v1/badge.svg)](https://quantangle.ai/docs/cli)";
