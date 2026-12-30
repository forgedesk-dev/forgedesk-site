# Repository Agent Instructions (MANDATORY)

Before planning, reviewing, or modifying ANY file in this repository:
1. Read `STANDARDS.md` completely.
2. Read `DESIGN_SYSTEM.md` completely.
3. Read `AUDIT.md` for known gaps and quality baselines.

Never ship amateur UI, toy/wrapper logic, dead controls, `alert()`/`prompt()`, `TODO`/`FIXME`, or unverified changes. Always verify every change using `python ../z_08_SCRIPTS/qa_check.py` (which enforces static anti-slop checks, unit tests, headless Chromium/Edge visual checks at `1440x900` and `390x844`, and real interactive E2E tests for every tool) AND visually inspect rendered screenshots before claiming completion.

## Pending Human Intervening Tasks (Money Plant)
- Human-only tasks are tracked ONLY in `../Money Plant PENDING HUMAN INTERVENING TASKS.txt` (single source of truth, top of the Money Plant folder immediately after `Money Plant AI Prompt.txt`). Add qualifying human tasks there and mark the matching queue task `paused`; remove items when the owner completes them.
- Strict curation: add a task only if AI cannot do it, it unlocks revenue/distribution or removes a hard blocker, and it is actionable now. Never offload AI-doable work; merge micro-settings; cap active PENDING at 5 items ranked P0 → P1 → P2.
- Never list or describe pending human tasks in chat. If asked to send pending tasks, send ONLY that single `.txt` file.
- End EVERY chat with this exact final line (nothing after it): `Note: Complete your "pending human intervening tasks list"`
