# Contributing to Juniper

Thank you for helping make Juniper better for students!

## Adding Another University Preset

Juniper works out of the box with any university using **Blackboard Ultra** and **Panopto**.
1. Test locally by setting `MINERVA_BASE_URL` and `PANOPTO_BASE_URL` in `.env.local`.
2. If your university uses different module code patterns, add a regex case in `src/lib/parsers.ts` (`inferModuleCode`) alongside a unit test in `src/lib/parsers.test.ts`.
3. Never commit personal cookies, `.env.local`, Tailscale IPs, or real student data.

## Pull Request Checklist

- `npm run typecheck` passes with zero errors
- `npm test` passes (add unit tests for new parsers, MCP tools, or helpers)
- `npm run build` succeeds cleanly
- UI additions respect Material Design 3 tokens in both light and dark (`:root.dark`) modes
