# quantangle

Architecture diagrams and diffs on every pull request.

<p align="center"><img src="docs/demo.svg" alt="Animated demo: quantangle init, then quantangle diff --base origin/main listing added and removed components" width="720"></p>

`quantangle` reads the files that describe your system (**Terraform, docker-compose, Kubernetes, `.mcp.json`, OpenAPI, `package.json`**), and asks the [Quantangle](https://quantangle.ai/docs/cli) API to draw it. On a pull request you get the **before and after diagram** and a **drift summary**: what was added, removed or changed.

```bash
npm i -g quantangle        # or: npx quantangle ...
quantangle login           # paste an API token from https://quantangle.ai/settings
quantangle render          # Mermaid diagram of this repo + a shareable link
quantangle diff --base origin/main
quantangle init            # add the GitHub Action workflow + README badge
```

## Commands

| Command | What it does |
|---|---|
| `render [dir]` | Diagram of the config files in `dir`. `--format mermaid\|svg\|png`, `--out file`, `--theme dark`, `--json`, `--no-share` |
| `diff --base <ref> [dir]` | Architecture at `<ref>` vs the working tree. `--markdown` (PR comment), `--json`, `--out diff.svg`, `--fail-on-drift` (exit 2) |
| `login` / `logout` | Store or remove your API token (`~/.config/quantangle/credentials.json`, mode 0600). `QUANTANGLE_API_KEY` also works |
| `init` | Writes `.github/workflows/architecture.yml` and prints the README badge |
| `collect [dir]` | Dry run: shows exactly which files would be sent. Sends nothing |

## GitHub Action

Use [`Quant-angle-ai/quantangle-action`](https://github.com/Quant-angle-ai/quantangle-action) (or run `quantangle init`). It posts one sticky comment per pull request and updates it on every push.

## What leaves your machine

This CLI is a **thin client**. Locally it only:

1. picks config files by name (Terraform, compose, k8s manifests, `.mcp.json`, OpenAPI, `package.json`),
2. honours `.gitignore` (it asks `git`) and never reads `.env`, `*.tfvars`, `*.tfstate`, keys or certificates,
3. **scrubs secrets** (passwords, tokens, keys, connection strings, private-key blocks, JWTs) before upload, so structure survives and values never leave,
4. sends the result over HTTPS to `https://quantangle.ai/api/v1/{render,diff}` with your API token.

Parsing, inference, provenance and drawing happen on the Quantangle server. Files are analysed in memory and not stored; only the rendered diagram behind a share link is kept. Run `quantangle collect` to audit what would be sent.

## Pricing

Free accounts get a monthly allowance of API calls; Pro is unlimited. See [quantangle.ai/pricing](https://quantangle.ai/pricing).

## Development

```bash
npm test      # node --test, zero dependencies
```

MIT licensed (this client only). The Quantangle service is proprietary.
