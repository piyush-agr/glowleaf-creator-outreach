# Decisions

- **Every database call is a named SQL function.** Each step is one atomic transaction, and the tests run the same SQL in-process.
- **Optimistic version on each invitation.** Two ticks can never both act on the same state.
- **A send with an unknown outcome is checked in Gmail's Sent folder before any retry.** This is what keeps "never sent twice" true after a crash.
- **The app ignores inbox mail unrelated to a roster and never stores it.** The pages have no login, so private mail must not reach the database.
- **A creator may reply from a `+tag`'s base address.** Gmail replies come from the base address.
- **The do-not-email list stores the exact roster address and the exact sender.** It does not block other `+tags`, which belong to other creators in tests.
- **An unsubscribe is honoured even when it is late or unmatched.** Rule 8 has no exceptions.
- **After a counter the AI is still told only the standard fee.** The counter equals `max_fee`, which the AI never sees.
- **A counter with no figure counts as unclear at first, and as "still wants more" after our counter.** A deal needs a specific fee.
- **A creator asking for less than standard is confirmed at their figure.** The table says any named fee up to max.
- **An unclear reply after a counter gets the one clarification if it is unused.** Rule 6 applies to every reply.
- **A plain no that also raises an uncovered term escalates.** Section 6 says any extra request escalates.
- **The first reply decides when two arrive together.** The second is a late reply.
- **Timers start when the email is really sent.** SMTP delays should not shorten a creator's time to answer.
- **If the inbox cannot be read, only the hard close fires.** A reply may be waiting unseen.
- **The escalation subject is `ESCALATION [INV-x]`.** The brief gives it exactly, although it also says every subject starts with the invite ID.
- **Summary waits for the whole upload, and goes once per manager.** One upload is one campaign.
- **AI model:** pending a check against the Gemini key.
