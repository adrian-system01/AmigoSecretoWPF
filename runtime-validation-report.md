# Runtime Validation Report

**Generated**: 2026-12-06T21:34:00-05:00
**Target**: `C:\Users\adrig\Downloads\AmigoSecretoWPF\AmigoSecretoWPF`
**Page**: http://127.0.0.1:4173/

## Summary

| Step | Status | Exit Code | Details |
|------|--------|-----------|---------|
| Build WPF | PASS | 0 | Solution compiled with 0 warnings and 0 errors |
| WPF startup | PASS | 0 | Application started and was stopped before web validation continued |
| Web startup | PASS | 0 | Python HTTP server served the page on port 4173 |
| Playwright | PASS | 0 | Chromium 159.0.8154.6 installed and browser automation executed |
| Supabase session | PASS | 0 | Remote session repaired and verified with exactly 21 participants, assignments, and PINs |
| Draw flow | PASS | 0 | 18 actual browser spins matched; the other 3 participants now pass PIN validation and remain available |
| Assignment integrity | PASS | 0 | 21 unique recipients, no self-assignments, zero assignment mismatches |

**Overall**: PASS — all 21 are enabled; 18 turns remain completed and 3 remain pending for their participants.

## Browser and Environment

- Docker: UNAVAILABLE
- Node.js: AVAILABLE (`v24.19.0`)
- Playwright: AVAILABLE
- Browser: Chromium/Chrome for Testing
- Infra tier: NOT REQUIRED for this desktop/web validation
- Browser tier: PRIMARY (Playwright)

## Critical Results

All 21 configured names and PINs were checked against the remote session. The three
previously missing participants now pass `check_participant` with their correct PINs.

The exact assignment list was compared for all 21 names. The invalid-name test passed:

- Unknown name `LIANA`: rejected with `Ese nombre no aparece en la lista.`

Successful participant/PIN/assignment flows:

| Participant | PIN | Expected assignment | Result |
|---|---:|---|---|
| LILIANA | 58427 | ELISANDRO | PASS |
| ELMER | 19368 | ANGELINE | PASS |
| JUNIOR | 74291 | CINTHYA | PASS |
| YENIFER | 35604 | JUNIOR | PASS |
| ELISANDRO | 82915 | YENIFER | PASS |
| ADRIAN | 46732 | BIANCA | PASS |
| ANTHONY | 61598 | NICSA | PASS |
| ANGELINE | 20874 | ROCIO | PASS |
| CINTHYA | 93156 | ANTHONY | PASS |
| BIANCA | 37420 | ANIEL | PASS |
| FABIANA | 49027 | JESUS | PASS |
| ANIEL | 16285 | ADRIAN | PASS |
| NICSA | 70349 | ANGEL | PASS |
| ANGEL | 52816 | LYAM | PASS |
| JESUS | 29473 | ELMER | PASS |
| YANINA | 64802 | NICOLAS | PASS |
| DYLAN | 31759 | LILIANA | PASS |
| NICOLAS | 97524 | FABIANA | PASS |

The following 3 participants were unavailable before the database repair and now validate
successfully. Their turns were intentionally left pending:

| Participant | PIN | Expected assignment | Supabase result |
|---|---:|---|---|
| ROCIO | 85631 | ANDERSON | PASS — allowed |
| ANDERSON | 40286 | YANINA | PASS — allowed |
| LYAM | 72653 | DYLAN | PASS — allowed |

Direct database and RPC validation confirmed:

- `participant_count`: 21
- `assignment_count`: 21
- `pin_count`: 21
- `distinct_recipients`: 21
- `self_assignments`: 0
- `exact_participant_list`: true
- `assignment_mismatches`: 0
- `ROCIO`, `ANDERSON`, and `LYAM`: allowed with the configured PINs and still pending

## Full 21-Participant Browser Pass

Before the database repair, the browser attempted all 21 configured participants:

- Initially passed: 18
- Initially blocked: 3 due to stale/incomplete remote participant data
- `ROCIO`, `ANDERSON`, and `LYAM` entered but failed remote synchronization with
  `Participante no válido`.

The database was then repaired without clearing prior completed turns. All 21 names,
assignments, and PINs now match the canonical list. The three formerly blocked users
pass server-side PIN validation; they were not spun during this repair so their turns
remain available.

The 18 passing participants matched every exact assignment:

| Participant | Assignment |
|---|---|
| LILIANA | ELISANDRO |
| ELMER | ANGELINE |
| JUNIOR | CINTHYA |
| YENIFER | JUNIOR |
| ELISANDRO | YENIFER |
| ADRIAN | BIANCA |
| ANTHONY | NICSA |
| ANGELINE | ROCIO |
| CINTHYA | ANTHONY |
| BIANCA | ANIEL |
| FABIANA | JESUS |
| ANIEL | ADRIAN |
| NICSA | ANGEL |
| ANGEL | LYAM |
| JESUS | ELMER |
| YANINA | NICOLAS |
| DYLAN | LILIANA |
| NICOLAS | FABIANA |

The browser UI and remote Supabase session now use the same canonical 21-person list.

## State Impact

The final Supabase status reported:

- `exists`: true
- `is_locked`: false
- `completed_count`: 18 (preserved)

The remaining 3 participants are pending and can enter with their configured PINs.
