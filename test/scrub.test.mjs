import test from "node:test";
import assert from "node:assert/strict";
import { scrub, scrubText, REDACTED } from "../src/scrub.mjs";

test("terraform: secret-named attributes are redacted, references and structure are kept", () => {
  const out = scrub("main.tf", `resource "aws_db_instance" "db" {\n  password = "hunter2hunter2"\n  username = "admin"\n  secret_key = var.secret\n  access_key = "AKIAABCDEFGHIJKLMNOP"\n}\n`);
  assert.ok(!out.includes("hunter2")); assert.ok(!out.includes("AKIAABCDEF"));
  assert.match(out, /password = "REDACTED"/); assert.match(out, /username = "admin"/); assert.match(out, /secret_key = var\.secret/);
});
test("compose / k8s env: KEY=value and name/value pairs", () => {
  const out = scrub("docker-compose.yml", `services:\n  api:\n    environment:\n      - DB_PASSWORD=hunter2\n      - NODE_ENV=production\n      API_TOKEN: abc123def456\n    image: x\n`);
  assert.ok(!out.includes("hunter2") && !out.includes("abc123def456"));
  assert.match(out, /NODE_ENV=production/);
});
test("json: .mcp.json env values under secret keys and token patterns", () => {
  const out = scrub(".mcp.json", JSON.stringify({ mcpServers: { gh: { command: "npx", env: { GITHUB_TOKEN: "ghp_" + "a".repeat(36), REGION: "us" } } } }));
  assert.ok(!out.includes("ghp_")); assert.match(out, /"REGION": "us"/); assert.match(out, /"GITHUB_TOKEN": "REDACTED"/);
});
test("connection strings, private keys and JWTs", () => {
  const t = scrubText("url: postgres://app:s3cr3t@db:5432/x\nk: -----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----\nj: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij1234");
  assert.ok(!t.includes("s3cr3t") && !t.includes("abc\n") && !t.includes("eyJhbGci"));
  assert.match(t, /postgres:\/\/app:REDACTED@db/);
});
test("idempotent and leaves ordinary text alone", () => {
  const once = scrubText("name: web\nreplicas: 3\n");
  assert.equal(once, "name: web\nreplicas: 3\n"); assert.equal(scrubText(scrubText("password: x1y2z3w4")), scrubText("password: x1y2z3w4")); assert.equal(REDACTED, "REDACTED");
});
