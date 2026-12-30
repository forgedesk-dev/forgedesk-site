# Repository Agent Instructions (MANDATORY)

Before planning, reviewing, or modifying ANY file in this repository:
1. Read `STANDARDS.md` completely.
2. Read `DESIGN_SYSTEM.md` completely.
3. Read `AUDIT.md` for known gaps and quality baselines.

Never ship amateur UI, toy/wrapper logic, dead controls, `alert()`/`prompt()`, `TODO`/`FIXME`, or unverified changes. Always verify every change using `python ../z_08_SCRIPTS/qa_check.py` (which enforces static anti-slop checks, unit tests, headless Chromium/Edge visual checks at `1440x900` and `390x844`, and real interactive E2E tests for every tool) AND visually inspect rendered screenshots before claiming completion.
