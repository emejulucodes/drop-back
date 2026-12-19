// Regenerates packages/bindings/src from the contracts in deploy/wasm.
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const generator = join(
  root,
  "scripts/node_modules/@stellar/stellar-sdk/bin/stellar-js",
);

for (const name of ["pool", "policy", "attest", "claim"]) {
  const work = mkdtempSync(join(tmpdir(), "dropback-bindings-"));
  execFileSync(process.execPath, [
    generator,
    "generate",
    "--wasm",
    join(root, `deploy/wasm/dropback_${name}.wasm`),
    "--output-dir",
    join(work, name),
    "--contract-name",
    name,
  ]);
  const target = join(root, "packages/bindings/src", name);
  rmSync(target, { recursive: true, force: true });
  cpSync(join(work, name, "src"), target, { recursive: true });
  rmSync(work, { recursive: true });

  // stellar-sdk 17.5.0 writes each error table as a constant but then uses its
  // name as a type, which does not compile. Declare the missing type.
  const types = join(target, "types.ts");
  for (const [, table] of readFileSync(types, "utf8").matchAll(
    /^export const (\w+Error) = \{/gm,
  )) {
    appendFileSync(
      types,
      `\nexport type ${table} = (typeof ${table})[keyof typeof ${table}];\n`,
    );
  }
  console.log(`generated ${name}`);
}
