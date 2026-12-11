// The only network code: POST the (already scrubbed) files to the Quantangle API. All parsing and drawing happens there.
export class ApiError extends Error { constructor(status, message, body) { super(message); this.status = status; this.body = body; } }

export async function post({ api, key }, route, body, fetchImpl = globalThis.fetch) {
  if (!key) throw new ApiError(401, "Not signed in. Run `quantangle login` or set QUANTANGLE_API_KEY.");
  const res = await fetchImpl(`${api}${route}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "user-agent": "quantangle-cli/0.1" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  let json = null;
  try { json = await res.json(); } catch { /* non-json */ }
  if (!res.ok) {
    const hint = res.status === 401 ? " Run `quantangle login` with a valid API token." : res.status === 402 ? " Free API allowance used up: https://quantangle.ai/pricing" : res.status === 429 ? " Rate limited: retry shortly." : "";
    throw new ApiError(res.status, `${json?.error || res.statusText || "Request failed"} (HTTP ${res.status}).${hint}`, json);
  }
  return json;
}
