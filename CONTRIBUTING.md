# Contributing to Files by Moops

## Setup
1. Install [Rust](https://rustup.rs) (stable) and Node.js (LTS).
2. Install the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.
3. `npm install`, then `npx playwright install webkit` for UI tests.
4. Run the app: `npm run tauri dev`

## Commits
- Commit every change, however small: one logical change per commit.
- Run the tests for what you touched before committing (see below). Don't commit failing tests.
- Use [Conventional Commits](https://www.conventionalcommits.org):
  ```
  <type>(<scope>): <short summary, present tense, ≤ 72 chars>
  ```
  Types: `feat` `fix` `style` `refactor` `test` `docs` `chore` `build` `ci` `perf`.
  Scopes: `ui` `files` `sidebar` `menu` `theme` `fs` `clipboard` `places` `settings` `window` `proto`.
  Example: `feat(fs): add rename command with conflict check`
- Don't add AI co-author or attribution lines.

## Pushing
Work is pushed at the end of each development phase, after the full check passes, and tagged `v0.<phase>.0`.

## Tests
| You changed | Run |
|---|---|
| Rust | `npm run test:rs` and `npm run lint:rs` |
| TypeScript logic | `npm test` |
| UI | `npm test` and `npm run test:e2e` |
| Styles only | `npm run tauri dev` and check the screen in light and dark mode |

Full check (end of a phase): `npm run check`, then `npm run tauri build`, then a manual smoke test.
