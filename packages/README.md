# Packages

Every package in `packages/` is a **deep module**: a lot of behaviour behind a small interface.

## Layout

```
packages/
  <name>/
    index.ts        ← an entry point (public). Import this from outside.
    client.ts       ← another entry point. A package may expose SEVERAL.
    lib/            ← implementation: hidden from outside, free to import each other.
    tests/          ← co-located tests + fixtures (private to tests).
```

**Import only through a package's entry points** — its root files. Anything in a subfolder
(`lib/`, `tests/`, or any other folder you add) is private: import it from outside and
`pnpm run lint:boundaries` fails.

The four rules, all enforced as errors:

1. **Entry-point boundary** — app/root code may import a package's entry points only, never its subfolders.
2. **Intra-package freedom** — a package's own files import each other freely.
3. **Tests through the entry points** — tests may import any package's entry points and their own `tests/` fixtures, but never any package's internals (not even their own).
4. **No cycles** — no dependency cycles.

Packages are **flat**: one tier of immediate children under `packages/`; a package may not contain another package.

## Entry points, not a barrel

The public surface is *every* root file — so expose several small entry points (`index.ts`,
`client.ts`, `server.ts`) instead of funnelling everything through one giant `index.ts`.
Barrel files that re-export a whole subtree are discouraged.

## Copy-me template

```ts
// packages/example/index.ts — the public surface
export { thing } from "./lib/impl";

// packages/example/lib/impl.ts — the hidden implementation
export function thing(): string {
  return "deep module";
}

// packages/example/tests/example.test.ts — tests import ONLY the entry point
import { describe, expect, it } from "vitest";
import { thing } from "../index";

describe("thing", () => {
  it("returns the hidden implementation", () => {
    expect(thing()).toBe("deep module");
  });
});
```

Run the boundary check with `pnpm run lint:boundaries` at the repo root.
