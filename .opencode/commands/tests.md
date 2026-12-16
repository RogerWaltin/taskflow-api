---
agent: build
description: Run TaskFlow quality checks and fix check failures
---

Run the TaskFlow quality-check workflow for the existing codebase.

Use the optional scope in `$ARGUMENTS` if provided. If no scope is
provided, check the entire project.

## Before running checks

1.  Read `AGENTS.md` and follow the repository instructions.
2.  Inspect `package.json` and the lockfile to identify the package
    manager and the actual scripts available.
3.  Inspect the current Git status and diff. Preserve all existing user
    changes; do not overwrite or discard unrelated work.
4.  Identify the relevant test and quality-check commands from the
    repository configuration. Do not assume script names without
    checking.

## Checks to run

Run every applicable check that the project defines, including:

1.  **Formatting** --- run `npm run format:check` if available.
    Formatting verification is mandatory.
2.  **Linting** --- run the configured lint command.
3.  **Type checking** --- run the configured TypeScript type-check
    command, if available.
4.  **Build** --- run the configured production build command.
5.  **Automated tests** --- run the unit test suite and, if configured,
    the end-to-end/integration test suite.
6.  **Other configured quality checks** --- run relevant checks
    explicitly defined by the repository or its CI workflow.

Use the package manager and scripts already established by the project.
Do not run `npm ci` unless installation is genuinely required; it
removes the existing `node_modules` directory before reinstalling
dependencies.

## Fixing failures

-   If a check fails, inspect its output and identify the specific
    cause.
-   Fix only the code, configuration, or formatting issues that prevent
    the applicable checks from passing.
-   Keep fixes minimal and within the requested scope.
-   Re-run the failed check after fixing it.
-   After individual failures are resolved, run the full applicable
    check suite again to confirm that the fixes did not break another
    check.
-   If a failure is caused by the environment, missing secrets,
    unavailable services, dependency installation, or an external
    system, explain the blocker. Do not pretend the check passed.
-   If a check exposes a possible functional or design bug that is not
    itself causing a required check to fail, report it separately. Do
    not investigate or fix general bugs as part of this command.

## Boundaries

-   This is a **quality-check and repair task**, not a general code
    review or bug hunt.
-   Do not add features, refactor unrelated code, change application
    behavior, or invent requirements.
-   Do not weaken, remove, skip, or disable tests, lint rules, type
    checks, formatting rules, or build checks merely to make the
    workflow pass.
-   Do not change dependencies or lockfiles unless a check failure
    clearly requires it.
-   Do not create commits, push branches, open pull requests, or merge
    anything.
-   Do not modify `docs/PROGRESS.md` unless the user explicitly asks.

## Final report

Summarize:

-   Each check that was run and whether it passed or failed.
-   Any checks that could not be run, with the reason.
-   The specific files changed to fix check failures.
-   Any remaining blockers.
-   Any possible general bugs noticed but deliberately left untouched.

Only say the project passes when every applicable check has actually
completed successfully. Stop after reporting the results.
