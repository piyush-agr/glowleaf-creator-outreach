# Test matrix

Run `npm test`. Database tests run the real migration SQL in an in-process Postgres (PGlite); SMTP, IMAP and the AI are mocked.

| Area | Cases | File |
|---|---|---|
| File checks | empty, not Excel, password, corrupt, missing sheet, no rows, each missing column, over 100 invitations | `tests/roster.test.ts` |
| Row checks | each missing or invalid field, duplicate IDs, unknown creator, past date, max below standard, all errors in one pass | `tests/roster.test.ts` |
| Parsing | fees (`10,000`, `₹10000`, `10000.0`), dates (cell, serial, three text formats), header case and order, header injection | `tests/roster.test.ts` |
| State machine | every row of the table, every timer path, no reading can exceed max | `tests/rules.test.ts` |
| Outputs | exact summary string, every subject format, email contents | `tests/rules.test.ts` |
| Reply reading | quote and signature stripping, money formats incl. Hinglish, unsubscribe phrases, auto-replies, bounces, fallback reader | `tests/reader.test.ts` |
| AI checks | invented quote or fee, low confidence, missed extras, prompt injection | `tests/reader.test.ts` |
| Matching and senders | headers, invite ID, single open invitation, unmatched, forged and junk senders | `tests/reader.test.ts`, `tests/flow.test.ts` |
| Six outcomes end to end | exact emails and summary; max fee never sent to the AI | `tests/flow.test.ts` |
| Edge cases | same creator twice, INV-001 reused, two replies, late reply, bounce, private mail, demo replies, unsubscribe across campaigns | `tests/flow.test.ts` |
| Failures | SMTP, IMAP and AI down, unknown send outcome, database down on a rejected upload | `tests/flow.test.ts` |
| Outbox | concurrent ticks, unique kinds, daily cap, fee guard before send, upload rate limit | `tests/flow.test.ts` |

## Live checks (production)

See the "Live verification" section of the README.
