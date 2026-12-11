import { mkdirSync, readFileSync, writeFileSync, chmodSync, existsSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_API = "https://quantangle.ai";
const dir = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "quantangle");
const file = () => path.join(dir(), "credentials.json");

/** Token precedence: --api-key flag, QUANTANGLE_API_KEY, then the file written by `quantangle login`. */
export function resolveAuth(flags = {}, env = process.env) {
  const api = (flags.api || env.QUANTANGLE_API_URL || DEFAULT_API).replace(/\/$/, "");
  let key = flags["api-key"] || env.QUANTANGLE_API_KEY || "";
  if (!key && existsSync(file())) { try { key = JSON.parse(readFileSync(file(), "utf8")).apiKey || ""; } catch { /* ignore */ } }
  return { api, key };
}

export function saveKey(apiKey) {
  mkdirSync(dir(), { recursive: true, mode: 0o700 });
  writeFileSync(file(), JSON.stringify({ apiKey }) + "\n", { mode: 0o600 });
  try { chmodSync(file(), 0o600); } catch { /* best effort */ }
  return file();
}
export function clearKey() { if (existsSync(file())) { rmSync(file()); return true; } return false; }
export const credentialsPath = file;
