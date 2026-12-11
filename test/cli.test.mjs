import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { main, parseArgs } from "../src/cli.mjs";
import { post, ApiError } from "../src/api.mjs";
import { markdownComment, textDiff, MARKER } from "../src/format.mjs";

const cap = async (fn) => {
  let out = "", er = ""; const o = process.stdout.write, e = process.stderr.write;
  process.stdout.write = (s) => { out += s; return true; }; process.stderr.write = (s) => { er += s; return true; };
  try { const code = await fn(); return { code, out, er }; } finally { process.stdout.write = o; process.stderr.write = e; }
};
const DIFF = { drifted: true, summary: "1 added, 1 removed", added: [{ id: "a", label: "Queue", type: "queue" }], removed: [{ id: "b", label: "Old|DB", type: "db" }], changed: [], edges: { added: [], removed: [] },
  share: { id: "abc123", url: "https://quantangle.ai/r/abc123" }, before: { mermaid: "graph TD\nA-->B" }, after: { mermaid: "graph TD\nA-->C" } };

test("parseArgs", () => {
  assert.deepEqual(parseArgs(["diff", "--base", "origin/main", "--json", "dir"]), { flags: { base: "origin/main", json: true }, pos: ["diff", "dir"] });
  assert.equal(parseArgs(["--api=http://x"]).flags.api, "http://x");
});
test("api.post sends the bearer key to the keyed v1 route and maps errors to hints", async () => {
  let seen;
  const ok = await post({ api: "https://h", key: "cg_k" }, "/api/v1/render", { files: {} }, async (u, init) => { seen = { u, init }; return new Response(JSON.stringify({ a: 1 }), { status: 200 }); });
  assert.equal(ok.a, 1); assert.equal(seen.u, "https://h/api/v1/render"); assert.equal(seen.init.headers.authorization, "Bearer cg_k");
  await assert.rejects(post({ api: "https://h", key: "cg_k" }, "/x", {}, async () => new Response('{"error":"limit"}', { status: 402 })), (e) => e instanceof ApiError && /pricing/.test(e.message));
  await assert.rejects(post({ api: "https://h", key: "" }, "/x", {}), /quantangle login/);
});
test("markdown comment is sticky-marked, escapes table cells and embeds mermaid before/after", () => {
  const m = markdownComment(DIFF, { base: "origin/main" });
  assert.ok(m.startsWith(MARKER)); assert.match(m, /Old\\\|DB/); assert.match(m, /```mermaid/); assert.match(m, /api\/v1\/share\/abc123\.png/);
  assert.match(markdownComment({ drifted: false, summary: "No architecture change", added: [], removed: [], changed: [], edges: { added: [], removed: [] } }), /No architecture change/);
  assert.match(textDiff(DIFF), /Added:\n- Queue/);
});
test("render sends scrubbed files only, prints mermaid", async () => {
  const d = mkdtempSync(path.join(tmpdir(), "qt-r-"));
  writeFileSync(path.join(d, "main.tf"), 'resource "aws_lb" "w" {}\npassword = "hunter2hunter2"\n'); writeFileSync(path.join(d, ".env"), "SECRET=1");
  let sent;
  const r = await cap(() => main(["render", d, "--no-share", "--api-key", "cg_testtesttesttest1234"], { post: async (a, route, body) => { sent = { route, body, a }; return { mermaid: "graph TD\nA-->B", svg: "<svg/>", nodes: 2, edges: 1, filesAnalysed: 1, share: null }; } }));
  assert.equal(r.code, 0); assert.match(r.out, /graph TD/);
  assert.equal(sent.route, "/api/v1/render"); assert.deepEqual(Object.keys(sent.body.files), ["main.tf"]); assert.ok(!JSON.stringify(sent.body).includes("hunter2"));
  assert.equal(sent.body.share, false);
});
test("diff --base: git ref vs working tree, --fail-on-drift exits 2, --markdown prints the comment", async () => {
  const d = mkdtempSync(path.join(tmpdir(), "qt-d-")); const g = (...a) => execFileSync("git", a, { cwd: d, stdio: "ignore" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  writeFileSync(path.join(d, "main.tf"), 'resource "aws_lb" "w" {}\n'); g("add", "-A"); g("commit", "-qm", "1");
  writeFileSync(path.join(d, "main.tf"), 'resource "aws_lb" "w" {}\nresource "aws_sqs_queue" "q" {}\n');
  let sent;
  const post = async (a, route, body) => { sent = { route, body }; return DIFF; };
  const r = await cap(() => main(["diff", d, "--base", "HEAD", "--fail-on-drift", "--api-key", "cg_testtesttesttest1234"], { post }));
  assert.equal(r.code, 2); assert.equal(sent.route, "/api/v1/diff");
  assert.ok(!sent.body.base["main.tf"].includes("sqs") && sent.body.head["main.tf"].includes("sqs"));
  const md = await cap(() => main(["diff", d, "--base", "HEAD", "--markdown", "--api-key", "cg_testtesttesttest1234"], { post }));
  assert.equal(md.code, 0); assert.ok(md.out.startsWith(MARKER));
  const cf = path.join(d, "c.md");
  await cap(() => main(["diff", d, "--base", "HEAD", "--json", "--comment-file", cf, "--api-key", "cg_testtesttesttest1234"], { post }));
  assert.ok(readFileSync(cf, "utf8").startsWith(MARKER));
  await assert.rejects(main(["diff", d]), /--base/);
});
test("init writes the workflow once and prints the badge; login rejects junk tokens", async () => {
  const d = mkdtempSync(path.join(tmpdir(), "qt-i-"));
  const r = await cap(() => main(["init", d]));
  const wf = path.join(d, ".github/workflows/architecture.yml");
  assert.ok(existsSync(wf)); assert.match(readFileSync(wf, "utf8"), /Quant-angle-ai\/quantangle-action@v1/); assert.match(r.out, /api\/v1\/badge\.svg/);
  writeFileSync(wf, "custom"); await cap(() => main(["init", d])); assert.equal(readFileSync(wf, "utf8"), "custom");
  assert.equal((await cap(() => main(["login", "--token", "nope"]))).code, 1);
});
test("login stores the token 0600 under XDG_CONFIG_HOME and resolveAuth reads it back", async () => {
  const x = mkdtempSync(path.join(tmpdir(), "qt-x-")); process.env.XDG_CONFIG_HOME = x; delete process.env.QUANTANGLE_API_KEY;
  const { resolveAuth } = await import("../src/config.mjs");
  const t = "cg_" + "a".repeat(30);
  assert.equal((await cap(() => main(["login", "--token", t]))).code, 0);
  assert.equal(resolveAuth({}).key, t);
  const { statSync } = await import("node:fs");
  assert.equal(statSync(path.join(x, "quantangle/credentials.json")).mode & 0o777, 0o600);
  await cap(() => main(["logout"])); assert.equal(resolveAuth({}).key, "");
});
