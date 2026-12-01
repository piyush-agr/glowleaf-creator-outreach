export const ENDPOINTS = [
  { method: 'POST', path: '/api/campaigns', about: 'Upload a roster as multipart field "file", or the raw .xlsx as the body. Add ?demo=1 for short timers. 201 accepted, 422 rejected with every error, 400, 413 or 429 otherwise.', curl: 'curl -F "file=@roster.xlsx" $BASE/api/campaigns' },
  { method: 'GET', path: '/api/campaigns', about: 'Recent campaigns with outcome data. No email addresses.', curl: 'curl $BASE/api/campaigns' },
  { method: 'GET', path: '/api/campaigns/:id', about: 'State of each invitation plus summary_lines. ?view=full adds the threads.', curl: 'curl $BASE/api/campaigns/$ID' },
  { method: 'GET', path: '/api/campaigns/:id/summary', about: 'The summary as plain text.', curl: 'curl $BASE/api/campaigns/$ID/summary' },
  { method: 'GET', path: '/api/campaigns/:id/export?format=xlsx|csv', about: 'Download the results.', curl: 'curl -o results.csv "$BASE/api/campaigns/$ID/export?format=csv"' },
  { method: 'POST', path: '/api/campaigns/:id/reply', about: 'Demo campaigns only: a simulated creator reply.', curl: `curl -H "content-type: application/json" -d '{"invitation_id":"...","text":"Yes"}' $BASE/api/campaigns/$ID/reply` },
  { method: 'GET', path: '/api/sample?inbox=you@example.com', about: 'The sample roster with every address pointed at tags of your inbox.', curl: 'curl -o sample.xlsx "$BASE/api/sample?inbox=you@example.com"' },
  { method: 'GET', path: '/api/health', about: 'ok, db, gmail_configured, ai_configured, queue and last tick.', curl: 'curl $BASE/api/health' },
  { method: 'POST', path: '/api/tick', about: 'Runs one cycle. Needs the x-tick-secret header.', curl: 'curl -X POST -H "x-tick-secret: $TICK_SECRET" $BASE/api/tick' },
];
