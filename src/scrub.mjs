// Local secret scrubber: runs BEFORE anything leaves the machine. Values are replaced, structure is kept, so the
// server can still see "this service has an env var called DB_PASSWORD" but never its value.
export const REDACTED = "REDACTED";

const KEY_RE = /(pass(word|wd)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credential|auth|bearer|client[_-]?secret|connection[_-]?string|dsn)/i;
const VALUE_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\bcg_[A-Za-z0-9_-]{20,}\b/g,
  /\bnpm_[A-Za-z0-9]{30,}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, // JWT
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@/]+@/gi, // scheme://user:pass@host
];
// Things that look like secret keys but are only references (Terraform/compose/k8s), keep them.
const REF_RE = /^\s*["']?(\$\{[^}]*\}|\$[A-Z_][A-Z0-9_]*|var\.[\w.]+|local\.[\w.]+|data\.[\w.]+|aws_[\w.]+|<[^>]+>|\{\{[^}]*\}\}|ref\+?:?[^\s]*|true|false|null|REDACTED|)["']?\s*,?\s*$/;

export function scrubText(text) {
  let out = text;
  for (const re of VALUE_PATTERNS) out = out.replace(re, (m) => (m.includes("://") ? m.replace(/:\/\/([^:@/\s]+):[^@/\s]+@/, "://$1:" + REDACTED + "@") : REDACTED));
  // key = value | key: value | "key": "value" | KEY=value   where the key name looks secret
  out = out.replace(/^(\s*(?:-\s*)?["']?)([\w.-]*)(["']?\s*[:=]\s*)(.*)$/gm, (line, pre, key, sep, rest) => {
    if (!key || !KEY_RE.test(key)) return line;
    if (REF_RE.test(rest)) return line;
    const trail = /,\s*$/.test(rest) ? "," : "";
    const q = /^\s*"/.test(rest) ? '"' : /^\s*'/.test(rest) ? "'" : "";
    return `${pre}${key}${sep}${q}${REDACTED}${q}${trail}`;
  });
  // KEY=value inside list items such as `- DB_PASSWORD=hunter2`
  out = out.replace(/(["']?)\b([A-Z][A-Z0-9_]*)=([^\s"']+)(["']?)/g, (m, q1, k, v, q2) => (KEY_RE.test(k) && !REF_RE.test(v) ? `${q1}${k}=${REDACTED}${q2}` : m));
  return out;
}

/** Structured pass for JSON (package.json, .mcp.json, OpenAPI): scrub values under secret-looking keys, then text patterns. */
export function scrubJson(text) {
  try {
    const walk = (v, key = "") => {
      if (Array.isArray(v)) return v.map((x) => walk(x, key));
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
      if (typeof v === "string" && KEY_RE.test(key) && !REF_RE.test(v)) return REDACTED;
      return v;
    };
    return scrubText(JSON.stringify(walk(JSON.parse(text)), null, 2));
  } catch { return scrubText(text); }
}

export const scrub = (path, text) => (/\.json$/i.test(path) ? scrubJson(text) : scrubText(text));
