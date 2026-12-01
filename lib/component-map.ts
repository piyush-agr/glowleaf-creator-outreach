export const STAGES = ['Trigger', 'Input', 'Context', 'Processing', 'AI', 'Output'] as const;
export const ACTORS = [
  ['manager', 'Brand manager', 'Uploads, then decides escalations'], ['web', 'Web app', 'Takes the file, shows progress'], ['validator', 'Validator', 'Stops bad rosters'],
  ['db', 'Supabase', 'State, outbox and history'], ['cron', 'Scheduler (pg_cron)', 'Wakes the app every minute'], ['gmail', 'Gmail', 'Sends and receives'],
  ['rules', 'Rules engine', 'Decides every fee and status'], ['ai', 'AI model', 'Reads replies, decides nothing'], ['creator', 'Creator', 'Answers by email'],
] as const;
type Stage = (typeof STAGES)[number];
export const BOXES: { id: string; actor: string; stage: Stage; text: string; gate?: boolean }[] = [
  { id: 'upload', actor: 'manager', stage: 'Trigger', text: 'Uploads the Excel roster' },
  { id: 'receive', actor: 'web', stage: 'Input', text: 'Receives the file (page or API)' },
  { id: 'check', actor: 'validator', stage: 'Processing', text: 'Checks every sheet, row, fee and date. One error stops everything' },
  { id: 'store', actor: 'db', stage: 'Processing', text: 'Saves the campaign and queues emails in one transaction' },
  { id: 'tick', actor: 'cron', stage: 'Trigger', text: 'Calls /api/tick every minute' },
  { id: 'send', actor: 'gmail', stage: 'Output', text: 'Sends each queued email once (SMTP)' },
  { id: 'reply', actor: 'creator', stage: 'Input', text: 'Replies in their own words' },
  { id: 'inbox', actor: 'gmail', stage: 'Input', text: 'Inbox is read over IMAP' },
  { id: 'stripped', actor: 'gmail', stage: 'Context', text: 'Context: reply text without quotes or signature' },
  { id: 'facts', actor: 'db', stage: 'Context', text: 'Context: offered fee, counter made, deliverables, deadline. Never max fee' },
  { id: 'read', actor: 'ai', stage: 'AI', text: 'Returns intent, fee, extra requests, quote and confidence' },
  { id: 'decide', actor: 'rules', stage: 'Processing', text: 'Verifies the reading, applies the rules and timers, guards the max fee' },
  { id: 'gate', actor: 'manager', stage: 'Output', text: 'HUMAN REVIEW GATE: gets ESCALATION [INV-x] and decides', gate: true },
  { id: 'summary', actor: 'manager', stage: 'Output', text: 'Gets the one summary email' },
  { id: 'board', actor: 'web', stage: 'Output', text: 'Live board, threads and results' },
];
export const EDGES: [string, string][] = [['upload', 'receive'], ['receive', 'check'], ['check', 'store'], ['store', 'send'], ['send', 'reply'], ['reply', 'inbox'], ['inbox', 'stripped'], ['stripped', 'read'], ['facts', 'read'], ['read', 'decide'], ['tick', 'decide'], ['decide', 'gate'], ['decide', 'summary'], ['decide', 'send'], ['store', 'board']];

const label = (id: string) => ACTORS.find((a) => a[0] === id)![1];
export function mermaidSource(): string {
  const q = (s: string) => s.replace(/"/g, "'").replace(/\[/g, '(').replace(/\]/g, ')');
  return ['flowchart LR',
    ...ACTORS.map(([id, name]) => [`  subgraph ${id}_lane["${q(name)}"]`, ...BOXES.filter((b) => b.actor === id).map((b) => `    ${b.id}${b.gate ? '{{' : '['}"${b.stage}: ${q(b.text)}"${b.gate ? '}}' : ']'}`), '  end'].join('\n')),
    ...EDGES.map(([a, b]) => `  ${a} --> ${b}`), '  classDef gate fill:#FBEBCF,stroke:#7A4300,stroke-width:3px', '  class gate gate'].join('\n');
}
export function markdown(): string {
  const cell = (a: string, s: Stage) => BOXES.filter((b) => b.actor === a && b.stage === s).map((b) => (b.gate ? `**${b.text}**` : b.text)).join('<br>') || ' ';
  return ['# Component map', '', 'Generated from `lib/component-map.ts` by `npm run component-map`.', '', `| Actor (role) | ${STAGES.join(' | ')} |`, `|${'---|'.repeat(STAGES.length + 1)}`,
    ...ACTORS.map(([id, name, role]) => `| **${name}**<br><sub>${role}</sub> | ${STAGES.map((s) => cell(id, s)).join(' | ')} |`), '', '## Flow', '', ...EDGES.map(([a, b]) => { const x = BOXES.find((v) => v.id === a)!, y = BOXES.find((v) => v.id === b)!; return `- ${label(x.actor)} (${x.stage}) → ${label(y.actor)} (${y.stage})`; }),
    '', '## Mermaid', '', '```mermaid', mermaidSource(), '```', ''].join('\n');
}
