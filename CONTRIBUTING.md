# Contributing to quantangle-cli

Thanks for helping. This repo is the open-source client; the Quantangle service itself is closed, so please keep changes to the CLI here.

## Setup
```sh
git clone https://github.com/Quant-angle-ai/quantangle-cli && cd quantangle-cli
node --version   # >= 18.17, no dependencies to install
npm test         # node --test test/*.test.mjs
```

## Pull requests
- Open an issue first for anything bigger than a small fix.
- Keep PRs focused, with a test in `test/` for behaviour changes.
- Never log or commit tokens, and keep the secret scrubbing in `src` intact (`test/scrub.test.mjs`).
- By contributing you agree your work is MIT licensed.

Looking for something to pick up? See issues labelled [good first issue](https://github.com/Quant-angle-ai/quantangle-cli/labels/good%20first%20issue). To earn from templates, see [how contributors earn](https://github.com/Quant-angle-ai/community/blob/main/EARNINGS.md). Please follow the [Code of Conduct](https://github.com/Quant-angle-ai/.github/blob/main/CODE_OF_CONDUCT.md).
