# Component map

Generated from `lib/component-map.ts` by `npm run component-map`.

| Actor (role) | Trigger | Input | Context | Processing | AI | Output |
|---|---|---|---|---|---|---|
| **Brand manager**<br><sub>Uploads, then decides escalations</sub> | Uploads the Excel roster |   |   |   |   | **HUMAN REVIEW GATE: gets ESCALATION [INV-x] and decides**<br>Gets the one summary email |
| **Web app**<br><sub>Takes the file, shows progress</sub> |   | Receives the file (page or API) |   |   |   | Live board, threads and results |
| **Validator**<br><sub>Stops bad rosters</sub> |   |   |   | Checks every sheet, row, fee and date. One error stops everything |   |   |
| **Supabase**<br><sub>State, outbox and history</sub> |   |   | Context: offered fee, counter made, deliverables, deadline. Never max fee | Saves the campaign and queues emails in one transaction |   |   |
| **Scheduler (pg_cron)**<br><sub>Wakes the app every minute</sub> | Calls /api/tick every minute |   |   |   |   |   |
| **Gmail**<br><sub>Sends and receives</sub> |   | Inbox is read over IMAP | Context: reply text without quotes or signature |   |   | Sends each queued email once (SMTP) |
| **Rules engine**<br><sub>Decides every fee and status</sub> |   |   |   | Verifies the reading, applies the rules and timers, guards the max fee |   |   |
| **AI model**<br><sub>Reads replies, decides nothing</sub> |   |   |   |   | Returns intent, fee, extra requests, quote and confidence |   |
| **Creator**<br><sub>Answers by email</sub> |   | Replies in their own words |   |   |   |   |

## Flow

- Brand manager (Trigger) → Web app (Input)
- Web app (Input) → Validator (Processing)
- Validator (Processing) → Supabase (Processing)
- Supabase (Processing) → Gmail (Output)
- Gmail (Output) → Creator (Input)
- Creator (Input) → Gmail (Input)
- Gmail (Input) → Gmail (Context)
- Gmail (Context) → AI model (AI)
- Supabase (Context) → AI model (AI)
- AI model (AI) → Rules engine (Processing)
- Scheduler (pg_cron) (Trigger) → Rules engine (Processing)
- Rules engine (Processing) → Brand manager (Output)
- Rules engine (Processing) → Brand manager (Output)
- Rules engine (Processing) → Gmail (Output)
- Supabase (Processing) → Web app (Output)

## Mermaid

```mermaid
flowchart LR
  subgraph manager_lane["Brand manager"]
    upload["Trigger: Uploads the Excel roster"]
    gate{{"Output: HUMAN REVIEW GATE: gets ESCALATION (INV-x) and decides"}}
    summary["Output: Gets the one summary email"]
  end
  subgraph web_lane["Web app"]
    receive["Input: Receives the file (page or API)"]
    board["Output: Live board, threads and results"]
  end
  subgraph validator_lane["Validator"]
    check["Processing: Checks every sheet, row, fee and date. One error stops everything"]
  end
  subgraph db_lane["Supabase"]
    store["Processing: Saves the campaign and queues emails in one transaction"]
    facts["Context: Context: offered fee, counter made, deliverables, deadline. Never max fee"]
  end
  subgraph cron_lane["Scheduler (pg_cron)"]
    tick["Trigger: Calls /api/tick every minute"]
  end
  subgraph gmail_lane["Gmail"]
    send["Output: Sends each queued email once (SMTP)"]
    inbox["Input: Inbox is read over IMAP"]
    stripped["Context: Context: reply text without quotes or signature"]
  end
  subgraph rules_lane["Rules engine"]
    decide["Processing: Verifies the reading, applies the rules and timers, guards the max fee"]
  end
  subgraph ai_lane["AI model"]
    read["AI: Returns intent, fee, extra requests, quote and confidence"]
  end
  subgraph creator_lane["Creator"]
    reply["Input: Replies in their own words"]
  end
  upload --> receive
  receive --> check
  check --> store
  store --> send
  send --> reply
  reply --> inbox
  inbox --> stripped
  stripped --> read
  facts --> read
  read --> decide
  tick --> decide
  decide --> gate
  decide --> summary
  decide --> send
  store --> board
  classDef gate fill:#FBEBCF,stroke:#7A4300,stroke-width:3px
  class gate gate
```
