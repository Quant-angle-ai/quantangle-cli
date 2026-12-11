import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { scrub } from "./scrub.mjs";

// Local collection: pick the architecture-relevant config files, honour .gitignore, scrub secrets. Nothing here
// interprets the files; interpretation happens on the Quantangle server.

export const MAX_FILE = 256 * 1024;
export const MAX_FILES = 400;
const NEVER = /(^|\/)(\.env(\.[\w-]+)?|[^/]*\.(tfstate|tfvars|pem|key|p12|pfx)|[^/]*\.tfstate\.backup|terraform\.tfvars(\.json)?|\.terraform\/.*|id_rsa|credentials)$/i;
const SKIP_DIR = /(^|\/)(node_modules|\.git|\.terraform|dist|build|\.next|vendor|coverage|__pycache__|\.venv)(\/|$)/;
const NAME_MATCH = [
  /\.tf$/i,
  /(^|\/)(docker-)?compose(\.[\w-]+)?\.ya?ml$/i,
  /(^|\/)\.mcp\.json$/i,
  /(^|\/)(openapi|swagger)[\w.-]*\.(json|ya?ml)$/i,
  /(^|\/)package\.json$/i,
];
const YAML_CANDIDATE = /\.ya?ml$/i;
const looksK8s = (t) => /^apiVersion:\s*\S+/m.test(t) && /^kind:\s*\S+/m.test(t);
const looksOpenApi = (t) => /^\s*["']?(openapi|swagger)["']?\s*:\s*["']?[23]/m.test(t);

export function wanted(p, text) {
  if (NEVER.test(p) || SKIP_DIR.test(p)) return false;
  if (NAME_MATCH.some((r) => r.test(p))) return true;
  if (text !== undefined && YAML_CANDIDATE.test(p)) return looksK8s(text) || looksOpenApi(text);
  return YAML_CANDIDATE.test(p) && text === undefined; // caller will sniff
}

const git = (cwd, args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
export const isGit = (cwd) => { try { git(cwd, ["rev-parse", "--is-inside-work-tree"]); return true; } catch { return false; } };

/** Tracked + untracked-but-not-ignored files (so .gitignore is honoured by git itself). */
function listWorking(cwd) {
  if (isGit(cwd)) return git(cwd, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0").filter(Boolean);
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(path.join(cwd, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (SKIP_DIR.test(rel + (e.isDirectory() ? "/" : ""))) continue;
      if (e.isDirectory()) walk(rel); else out.push(rel);
    }
  };
  walk("");
  return out;
}

function finish(map, skipped) {
  return { files: map, skipped };
}

/** Files from the working tree. Returns {files: {path: scrubbedText}, skipped: [{path, reason}]}. */
export function collectWorking(cwd) {
  const files = {}, skipped = [];
  for (const rel of listWorking(cwd)) {
    if (!wanted(rel)) continue;
    const abs = path.join(cwd, rel);
    if (!existsSync(abs)) continue;
    try {
      if (statSync(abs).size > MAX_FILE) { skipped.push({ path: rel, reason: "too large" }); continue; }
      const text = readFileSync(abs, "utf8");
      if (!wanted(rel, text)) continue;
      if (Object.keys(files).length >= MAX_FILES) { skipped.push({ path: rel, reason: "file cap" }); continue; }
      files[rel] = scrub(rel, text);
    } catch { skipped.push({ path: rel, reason: "unreadable" }); }
  }
  return finish(files, skipped);
}

/** Files as they were at a git ref (no checkout; reads blobs). */
export function collectRef(cwd, ref) {
  if (!/^[\w./@^~{}-]+$/.test(ref)) throw new Error(`Refusing unusual git ref: ${ref}`);
  const files = {}, skipped = [];
  let names;
  try { names = git(cwd, ["ls-tree", "-r", "-z", "--name-only", ref]).split("\0").filter(Boolean); }
  catch { throw new Error(`Cannot read git ref "${ref}". In CI use actions/checkout with fetch-depth: 0.`); }
  for (const rel of names) {
    if (!wanted(rel)) continue;
    let text;
    try { text = git(cwd, ["show", `${ref}:${rel}`]); } catch { continue; }
    if (text.length > MAX_FILE) { skipped.push({ path: rel, reason: "too large" }); continue; }
    if (!wanted(rel, text)) continue;
    if (Object.keys(files).length >= MAX_FILES) { skipped.push({ path: rel, reason: "file cap" }); continue; }
    files[rel] = scrub(rel, text);
  }
  return finish(files, skipped);
}
