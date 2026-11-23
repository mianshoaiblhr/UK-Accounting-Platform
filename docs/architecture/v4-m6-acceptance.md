# V4 milestone V4-M6 - acceptance package (the Corporation Tax screens)

**Status:** PREPARED; acceptance under the delegation (DEC-019, DEC-086) follows a green CI run on the code baseline (section 1).

The design is in DEC-104, recorded and pushed before code (`2067e6e`). It follows the approved design's Corporation Tax artboard (DEC-079) and the UI-2 visual system (DEC-103). This is milestone evidence only, **not production approval** (DEC-085). All data is synthetic. The screens show what the API returns and compute nothing (DEC-048, DEC-071). **Nothing reaches HMRC**, and the submissions tab says so.

## 1. Commit and CI
| Item | Result |
|---|---|
| Code baseline commit | recorded when CI has run |
| CI | recorded when CI has run |
| Local runs | see section 5 |

## 2. What was built
| Part | Where |
|---|---|
| "Corporation Tax" in the client workspace's Tax group, behind `corporation.tax` | `apps/web/src/lib/workspace.tsx`, `apps/web/src/app/org/[orgId]/companies/[companyId]/corporation-tax/page.tsx` |
| The page: period chooser, "Set up the CT periods of an accounts year", the title as in the design, six tabs | `apps/web/src/components/ct/CorporationTax.tsx` |
| Computation and return, with **Rate and payment**, **Sign-off**, **Tax profile** and **Attachments** beside it:<br>• the computation from accounting profit to tax by financial year;<br>• the problems;<br>• the carry-back claim;<br>• prepare and approve (offered only when the live figures differ from the current computation);<br>• the CT600 with its boxes | `apps/web/src/components/ct/Computation.tsx` |
| Adjustments: the adjusted profit with drill-down to the ledger; account rules (add, verify); manual adjustments (add with evidence, withdraw) | `apps/web/src/components/ct/Adjustments.tsx` |
| Capital allowances: AIA claims, pools, totals, problems, store (only when changed), stale marks; opening balances (add with evidence, verify) | `apps/web/src/components/ct/Allowances.tsx` |
| Losses: brought forward, used, carried back and forward; loss openings (add with evidence, verify) | `apps/web/src/components/ct/Losses.tsx` |
| Submissions: start, validate, director's declaration, submit, read the status, record a return filed elsewhere; steps and events | `apps/web/src/components/ct/Submissions.tsx` |
| Rules: the CT rules with sources and verification state; verify | `apps/web/src/components/ct/Rules.tsx` |
| Screenshots of each tab (synthetic) | `docs/design/screens/v4-m6/` |

## 3. Screens and the routes each uses (DEC-050)
| Tab | Actions (permission) | API routes |
|---|---|---|
| (page) | Set up periods (`ct:prepare`) | `GET ct-periods`, `POST ct-periods/derive`, `GET reporting-frameworks` |
| Computation and return | Prepare (`ct:prepare`), approve (`ct:approve`), associated companies and UTR (`ct:prepare`) | `GET ct-periods/{id}/computation`, `/computations`, `/adjusted-profit`, `/ct600`; `POST .../computation`, `.../computations/{id}/approve`, `.../associated-companies`; `GET/PUT tax-profile`; `GET ct-returns` |
| Adjustments | Add and verify rules (`ct:prepare`, `tax:rule-verify`), add and withdraw manual adjustments (`ct:prepare`) | `GET .../adjusted-profit`, `GET/POST ct-adjustment-rules`, `POST .../verify`, `GET/POST .../adjustments`, `POST .../withdraw`, `GET accounts`, `GET documents` |
| Capital allowances | Store (`ct:prepare`), openings (`ct:prepare`, `tax:rule-verify`) | `GET/POST .../capital-allowances`, `GET .../computations`, `GET/POST ca-pool-openings`, `POST .../verify`, `GET fixed-assets` |
| Losses | Openings (`ct:prepare`, `tax:rule-verify`) | `GET .../computation`, `GET/POST ct-loss-openings`, `POST .../verify` |
| Submissions | Every step (`ct:file`) | `GET/POST ct-returns`, `GET ct-returns/{id}`, `POST .../validate`, `/authorise`, `/submit`, `/status`, `/record`; `GET officers`, `GET documents` |
| Rules | Verify (`tax:rule-verify`) | `GET ct-rules`, `POST ct-rules/{id}/verify` |

## 4. Tests (`tests/e2e/corporation-tax.test.ts`, 6 tests and a screenshot step, real browser over the real stack)
* An accountant sets up the CT period from the accounts year (the title follows the period); the problems name what is missing; the associated companies and the UTR are set through the forms.
* The accountant enters the pools' and losses' opening balances with evidence; an administrator verifies them.
* The accountant stores the capital allowances and prepares the computation, and is offered no approval. A partner approves it. "Prepare" is then no longer offered, and the CT600 appears.
* An administrator verifies the CT600 box map on the rules tab.
* A partner starts and validates the return and is refused the declaration in the API's words ("someone other than the person who validated"). The owner records it, submits and reads the status: ACCEPTED with the stand-in's reference, five events, box 108 on the CT600 line, and the computation's iXBRL linked.
* A reviewer reads the computation and the rules with no action.

## 5. Local runs
* Real-browser suite: 13 files, 59 tests, all passed (with the screenshots written).
* `tests/e2e/corporation-tax.test.ts` failed four tests on its first run because of the test itself: "Verified" also matched "Not verified". With exact matching, all passed.
* Unit project, web typecheck and lint: clean.

## 6. Known limitations (recorded in DEC-104)
* No "Download draft CT600" (no rendered form), no reminders to the director, and no payments.
* Dates show as 2025-12-31 (UI-2 lists the UK date format as a later decision).
