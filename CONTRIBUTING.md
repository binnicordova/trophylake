# Contributing

## PR rules
- **`main` is protected.** Every change lands through a pull request. Force pushes and branch deletion are off, and the rules apply to admins too.
- **One small PR per concern:** scaffold, CI, docs, the data layer, a feature. When work depends on an open PR, stack the new branch on it and say so in the description.
- **The required check is `ci`:** `npm ci`, typecheck, lint, the lint self-test, Jest and expo-doctor. Branches must be up to date with `main` before merging (strict checks), so merge or rebase `main` into your branch when GitHub says it's behind.
- **Review:** every agent acts as the same GitHub account, so approvals are a PR comment, `Code Reviewer: APPROVED`. Only the Code Reviewer merges: `gh pr merge <n> --squash --auto`.
- **Squash merge only.** The PR title becomes the commit title, so write it as a Conventional Commit (`feat:`, `fix:`, `ci:`, `docs:`, `build:`, `chore:`).
- **Resolve every review conversation** before merging; resolution is required.

## Before you open a PR
```sh
npm run typecheck && npm run lint && npm run lint:selftest && npm test -- --ci && npx expo-doctor
```
- Add native modules only with `npx expo install <pkg>`. Check that the docs.expo.dev page says **"Included in Expo Go"**, and add the module to `docs/dependencies.md`.
- Keep vendor SDKs (Firebase, RevenueCat, storage, sharing, updates and the like) inside `src/data/adapters/**`. The ESLint rule fails CI otherwise; see `docs/architecture.md`.
- Put new economy numbers in `src/config/economy.ts`, with tests.
- Run the app in Expo Go on a device or the emulator. For 3D changes, include the fps HUD numbers in the PR.

## Testing budget (lean)
- **Per PR:** CI (`ci`) plus a code review focused on real bugs (crash, data loss, broken purchase, store-policy risk). Style notes are suggestions.
- **No manual device pass and no new Maestro flow per PR**, unless the PR changes purchases, saving or app start.
- **Once per version, at the release candidate:** the AI testers batch and the Samsung smoke run (`docs/release.md`, "Release candidate: AI testers").
- Polish, layout and copy findings go to the next version's backlog; they never delay a release.

## What goes in the PR description
- What changed and why, in a few bullets.
- How to test it (commands and steps in the app).
- Anything the reviewer should check against the `mvp-spec` (§9 Tech rules) and the viral-app-playbook §9 checklist.

## Never
- Commit secrets, keys, `.env` files or service-account JSON. Use EAS or GitHub secrets.
- Force-push `main`, or change branch protection.
- Publish from a PR. Store builds, store submits and production OTA updates follow `docs/release.md` and need recorded approval.
