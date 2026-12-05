The main process reads its environment variables with `process.env` in several files. Each file parses its own values, and nothing lists every variable that the app understands.

Put every variable that the app reads into one module that exports a typed object, and parse the values there with zod. The rest of the code imports that object.

## Acceptance criteria

- [ ] `src/main` reads `process.env` only in the new module.
- [ ] The module parses each value with zod. A bad value fails at startup with the variable's name.
- [ ] Each variable has a one-line note that says what it does and whether it is for tests only.
- [ ] Lint, typecheck, unit tests and e2e pass.

Agent notes

Current reads in `src`:

* `OPENYAP_BACKGROUND`: `src/main/windows/background.ts`
* `OPENYAP_PERF`: `src/main/windows/pill.ts`
* `ELECTRON_RENDERER_URL`: `src/main/windows/main.ts`, `src/main/windows/pill.ts`
* `OPENYAP_PLATFORM`, `OPENYAP_ACCESSIBILITY`: `src/main/platform/select.ts`, parsed with zod there

Watch out: `OPENYAP_ACCESSIBILITY` must stay a live read. `tests/e2e/onboarding.spec.ts` changes it after launch, and `select.ts` reads it on every call. Expose it as a getter, not a value read once at startup.

Out of scope: `scripts/` and `tests/` set these variables and read their own (`OPENYAP_PERF_RUNS`, `OPENYAP_GATEWAY_KEY`, `OPENYAP_E2E_VISIBLE`, `OPENYAP_WRITE_EVIDENCE`, and others). They can stay as they are, or move into a separate module later.

Commit when you're done.
