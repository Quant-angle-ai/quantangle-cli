#!/usr/bin/env node
import { main } from "../src/cli.mjs";
main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { process.stderr.write(`quantangle: ${e.message}\n`); process.exitCode = 1; });
