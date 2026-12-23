<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Focused repository navigation

- For code tasks start with node .ai/index.cjs find <topic> --limit=5. It refreshes local metadata. Read .ai/PROJECT_MAP.md only for orientation.
- Use file <path> for direct imports and callers, api <term>, db <model>, or tests <topic>. Add --both for sibling work. Prefer exact names. Verify dynamic links in source.
- Read just the relevant functions and matching installed Next.js guide sections. Avoid entire graph files, duplicate reads, large diffs, full logs, secrets and database dumps. Summarize tool output and expand only as needed.
- Run focused checks first, then broader verification for affected contracts. Use browser checks for rendered behavior. Preserve existing user edits.
- After source changes run node .ai/index.cjs sync in each edited repo. Update .ai/ARCHITECTURE.md or DEVELOPMENT.md if conventions changed. Local setup and troubleshooting are in .ai/DEVELOPMENT.md.
