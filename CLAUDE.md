# CodeMama — Business Development Engine

## What this is
AI-powered business development engine for COARE Holdings and related ventures. Handles deal mining, outreach email writing, competitor research, news summarization, and BD orchestration.

## Stack
- Next.js, TypeScript
- Prisma ORM + SQLite (dev.db locally) / PostgreSQL (prod)
- Vercel (deploy)
- Apollo (GraphQL client)
- Anthropic API (AI features)

## Local path
`~/CodeMama`

## Key files
- `lib/orchestrator.ts` — main BD orchestration logic
- `lib/dealMiner.ts` — deal discovery
- `lib/emailWriter.ts` — AI email generation
- `lib/researcher.ts` — company/contact research
- `lib/summarizer.ts` — news/content summarization
- `lib/classifier.ts` — lead classification
- `lib/guardrails.ts` — content safety
- `lib/newsClient.ts` — news API client
- `lib/ai.ts` — Anthropic API wrapper
- `lib/mail.ts` — email sending
- `lib/language.ts` — language utilities
- `lib/apollo.ts` — Apollo GraphQL setup
- `lib/db.ts` — database client
- `prisma/schema.prisma` — data model
- `data/preclinical.xls` — COARE preclinical data reference
- `data/program.json` — program configuration
- `.claude/launch.json` — Claude Code launch config (already configured)

## Dev commands
```bash
npm run dev        # start dev server
npx prisma studio  # view database
npx prisma migrate dev  # run migrations
```

## Context
- This is an internal COARE tool first, not a public SaaS
- `data/preclinical.xls` and `data/program.json` contain sensitive COARE scientific data — do not expose in UI or logs
- The `.claude` folder already exists — this CLAUDE.md completes the setup

## Do not
- Expose API keys or COARE data in client-side code
- Change DB schema without migrating
- Remove guardrails logic

## Current gaps (fill in)
- [ ] What's currently broken or in progress
- [ ] Which AI features are active vs stubbed
