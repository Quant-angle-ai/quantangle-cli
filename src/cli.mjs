import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { collectWorking, collectRef } from "./collect.mjs";
import { post } from "./api.mjs";
import { resolveAuth, saveKey, clearKey, credentialsPath } from "./config.mjs";
import { textDiff, markdownComment, WORKFLOW, BADGE } from "./format.mjs";

const HELP = `quantangle: architecture diagrams and diffs for pull requests

Usage:
  quantangle login [--token cg_...]     store your API token (or set QUANTANGLE_API_KEY)
  quantangle logout
  quantangle init                       add .github/workflows/architecture.yml and print the README badge
  quantangle render [dir]               diagram of the config files in dir (default .)
      --format mermaid|svg|png          output (default mermaid)   --out <file>   --theme light|dark   --json   --no-share
  quantangle diff --base <git-ref> [dir]  what changed in the architecture since <git-ref>
      --markdown (PR comment body)   --comment-file <file>   --json   --fail-on-drift   --out <file> (diff svg)   --no-share
  quantangle collect [dir]              show which files WOULD be sent (after scrubbing); sends nothing

Files considered: Terraform, docker-compose, Kubernetes, .mcp.json, OpenAPI, package.json. .gitignore is honoured and
secrets are scrubbed locally before upload. Parsing and rendering run on the Quantangle API (https://quantangle.ai/docs/cli).
Flags: --api-key, --api <url>, -h, -v`;

export function parseArgs(argv) {
  const flags = {}, pos = [];
  const bool = new Set(["json", "markdown", "fail-on-drift", "no-share", "help", "version", "h", "v"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split(/=(.*)/s, 2);
      if (v !== undefined) flags[k] = v; else if (bool.has(k)) flags[k] = true; else flags[k] = argv[++i];
    } else if (a === "-h") flags.help = true; else if (a === "-v") flags.version = true; else pos.push(a);
  }
  return { flags, pos };
}

const log = (...a) => process.stdout.write(a.join(" ") + "\n");
const err = (...a) => process.stderr.write(a.join(" ") + "\n");

function requireFiles(c, where) {
  const n = Object.keys(c.files).length;
  if (!n) throw new Error(`No Terraform, compose, Kubernetes, .mcp.json, OpenAPI or package.json files found${where ? ` ${where}` : ""}.`);
  return n;
}

async function ask(q, silent) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr, terminal: !!process.stdin.isTTY });
  if (silent && process.stdin.isTTY) rl._writeToOutput = (s) => { if (s.includes(q)) process.stderr.write(s); };
  const a = await new Promise((r) => rl.question(q, r));
  rl.close(); if (silent) process.stderr.write("\n");
  return a.trim();
}

export async function main(argv, deps = {}) {
  const { flags, pos } = parseArgs(argv);
  const cmd = pos[0];
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  if (flags.version) { log(pkg.version); return 0; }
  if (flags.help || !cmd || cmd === "help") { log(HELP); return cmd || flags.help ? 0 : 1; }
  const auth = resolveAuth(flags);
  const call = deps.post || post;

  if (cmd === "login") {
    const t = flags.token || process.env.QUANTANGLE_API_KEY || await ask("Paste your Quantangle API token (Settings > API tokens): ", true);
    if (!/^cg_[\w-]{16,}$/.test(t)) { err("That does not look like a Quantangle API token (starts with cg_)."); return 1; }
    log(`Saved to ${saveKey(t)}`); return 0;
  }
  if (cmd === "logout") { log(clearKey() ? `Removed ${credentialsPath()}` : "Not signed in."); return 0; }

  if (cmd === "init") {
    const dir = path.resolve(pos[1] || ".");
    const wf = path.join(dir, ".github", "workflows", "architecture.yml");
    if (existsSync(wf) && !flags.force) log(`${wf} exists; leaving it (use --force to overwrite).`);
    else { mkdirSync(path.dirname(wf), { recursive: true }); writeFileSync(wf, WORKFLOW); log(`Wrote ${wf}`); }
    log("\nNext:\n  1. Add a repository secret QUANTANGLE_API_KEY (an API token from https://quantangle.ai/settings).\n  2. Add this badge to your README:\n\n" + BADGE + "\n");
    return 0;
  }

  if (cmd === "collect") {
    const c = collectWorking(path.resolve(pos[1] || "."));
    log(JSON.stringify({ files: Object.fromEntries(Object.entries(c.files).map(([k, v]) => [k, v.length + " bytes"])), skipped: c.skipped }, null, 2));
    if (flags.json) log(JSON.stringify(c.files));
    return 0;
  }

  if (cmd === "render") {
    const dir = path.resolve(pos[1] || ".");
    const c = collectWorking(dir);
    requireFiles(c, `in ${dir}`);
    const fmt = flags.format || "mermaid";
    if (!["mermaid", "svg", "png"].includes(fmt)) throw new Error("--format must be mermaid, svg or png");
    const r = await call(auth, "/api/v1/render", { files: c.files, name: path.basename(dir), theme: flags.theme, formats: fmt === "png" ? ["svg", "mermaid", "png"] : ["svg", "mermaid"], share: !flags["no-share"] });
    if (flags.json) { log(JSON.stringify(r, null, 2)); return 0; }
    const body = fmt === "png" ? Buffer.from(r.png, "base64") : r[fmt];
    if (flags.out) { writeFileSync(flags.out, body); err(`Wrote ${flags.out}`); } else if (fmt === "png") throw new Error("--format png needs --out <file>"); else log(body.trimEnd());
    err(`${r.nodes} components, ${r.edges} links from ${r.filesAnalysed} files${r.share ? ` | ${r.share.url}` : ""}`);
    return 0;
  }

  if (cmd === "diff") {
    if (!flags.base || flags.base === true) throw new Error("diff needs --base <git-ref> (for example --base origin/main)");
    const dir = path.resolve(pos[1] || ".");
    const base = collectRef(dir, flags.base), head = collectWorking(dir);
    if (!Object.keys(base.files).length && !Object.keys(head.files).length) throw new Error("No architecture config files found at either side.");
    // An empty side is fine (new repo / first infra file): send a placeholder so the server renders an empty "before".
    const r = await call(auth, "/api/v1/diff", { base: base.files, head: head.files, name: path.basename(dir), share: !flags["no-share"] });
    if (flags.out) writeFileSync(flags.out, r.svg);
    if (flags["comment-file"]) writeFileSync(flags["comment-file"], markdownComment(r, { base: flags.base }));
    if (flags.json) log(JSON.stringify(r, null, 2));
    else if (flags.markdown) log(markdownComment(r, { base: flags.base }));
    else { log(textDiff(r)); if (r.share) log(`\n${r.share.url}`); }
    return flags["fail-on-drift"] && r.drifted ? 2 : 0;
  }

  err(`Unknown command: ${cmd}\n`); log(HELP); return 1;
}
