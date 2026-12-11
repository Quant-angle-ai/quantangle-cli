import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { collectWorking, collectRef, wanted } from "../src/collect.mjs";

const sh = (cwd, ...a) => execFileSync("git", a, { cwd, stdio: "ignore" });
function repo() {
  const d = mkdtempSync(path.join(tmpdir(), "qt-cli-"));
  sh(d, "init", "-q", "-b", "main"); sh(d, "config", "user.email", "t@t"); sh(d, "config", "user.name", "t");
  const w = (p, c) => { mkdirSync(path.dirname(path.join(d, p)), { recursive: true }); writeFileSync(path.join(d, p), c); };
  w("main.tf", 'resource "aws_lb" "web" {}\nvariable "p" { default = "x" }\npassword = "hunter2hunter2"\n');
  w("docker-compose.yml", "services:\n  web:\n    image: nginx\n");
  w("k8s/dep.yaml", "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: x\n");
  w("ci.yml", "name: ci\non: push\n");
  w(".env", "SECRET=1\n"); w("terraform.tfvars", 'db_password = "x"\n'); w("ignored/main.tf", 'resource "aws_s3_bucket" "b" {}\n');
  w("package.json", '{"name":"x","dependencies":{"express":"1"}}'); w("src/app.js", "console.log(1)\n");
  w(".gitignore", "ignored/\n");
  sh(d, "add", "-A"); sh(d, "commit", "-q", "-m", "init");
  return { d, w };
}

test("collects only architecture files, honours .gitignore, never sends .env or tfvars", () => {
  const { d, w } = repo();
  w("untracked.tf", 'resource "aws_sqs_queue" "q" {}\n'); // untracked but not ignored: included
  const { files } = collectWorking(d);
  assert.deepEqual(Object.keys(files).sort(), ["docker-compose.yml", "k8s/dep.yaml", "main.tf", "package.json", "untracked.tf"]);
});
test("secrets are scrubbed before the files are returned", () => {
  const { d } = repo();
  const { files } = collectWorking(d);
  assert.ok(!files["main.tf"].includes("hunter2")); assert.match(files["main.tf"], /aws_lb/);
});
test("collectRef reads a past commit without touching the working tree", () => {
  const { d, w } = repo();
  w("main.tf", 'resource "aws_lb" "web" {}\nresource "aws_instance" "new" {}\n'); sh(d, "commit", "-qam", "more");
  const base = collectRef(d, "HEAD~1"), head = collectRef(d, "HEAD");
  assert.ok(!base.files["main.tf"].includes("aws_instance")); assert.ok(head.files["main.tf"].includes("aws_instance"));
  assert.throws(() => collectRef(d, "nope-branch"), /Cannot read git ref/);
  assert.throws(() => collectRef(d, "--output=/tmp/x"), /unusual git ref/);
});
test("wanted(): name rules and yaml sniffing", () => {
  assert.ok(wanted("a/b/main.tf") && wanted(".mcp.json") && wanted("openapi.yaml") && wanted("compose.yaml"));
  assert.ok(!wanted("node_modules/x/package.json") && !wanted(".env") && !wanted("a.tfstate") && !wanted("src/a.ts"));
  assert.ok(!wanted("ci.yml", "name: ci\n") && wanted("d.yaml", "apiVersion: v1\nkind: Service\n"));
});
