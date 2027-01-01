# Guardrails

What is enforced, what is pre-approved, and what is only an instruction.

## Enforced by .claude/settings.json

- **Blocked:** reading `.env` files, force-pushing.
- **Needs your approval each time:** push, merge, rebase, `reset --hard`, `rm -rf`.
- **Pre-approved:** read-only git commands, add and commit. Bootstrap adds the project's check, build, e2e and seed commands.

## Enforced by the git-guard hook (.claude/hooks/git-guard.mjs)

Permission rules only match how a command _starts_. The hook reads the whole command, so variants can't slip past (`git -C . push`, `cd x && git push`, `bash -c "…"`, `rm -fr`).

- **Blocked:** force-push in any spelling (`-f`, `-fu`, `+main`, `--force-with-lease`), `--no-verify` (skipping pre-commit), history rewriting (`filter-branch`), `rm -rf` of the home folder, root, `.`, or `.git`.
- **Needs your approval:** push, remote branch delete, `reset --hard`, `clean -f`, `branch -D`, `rebase`, `update-ref`, `checkout -- .`, recursive force deletes.
- **A session that skips permission prompts never shows you these questions** (2026-12-25: a rebase and an `update-ref` went through). The agent then asks in chat first.
- Tested against 44 commands, and `scripts/lib/gitGuard.test.ts` covers history rewriting. It isn't a sandbox: a determined script could still get around it, which is why reviews and CI exist too.

## Branches and pull requests (the app is live)

Every push to `main` deploys to the live site; Cloudflare itself does not wait for CI. So, since 2026-12-24 (the user's decision):

- Never commit to or push `main` directly. Start each piece of work on a branch from an up-to-date `main` (`feat/…`, `fix/…`, `docs/…`).
- Pushing that branch and opening its pull request is part of the work. CI runs the checks, build and e2e on it (e2e in three parallel parts); its last job, `check`, passes only if all of them did.
- **Merging is a deploy:** ask first, and only when CI is green. Then run the live smoke test and update local `main`.
- **Enforced by GitHub** since 2026-12-25: `main` takes changes only through a pull request whose `check` job passed, for the owner too; no force-push or deletion. Asking before a merge is still only an instruction.

## Merging into local main

<!-- Pick one. /review-integrate reads this. -->

- [x] Ask me before merging (default). Local `main` only follows GitHub's: finished work gets there through a merged pull request.
- [ ] Merge task branches into **local** main without asking when every review says ship and all checks, build and e2e pass. Never push. _(To stop the permission prompt as well, move `Bash(git merge:*)` from `ask` to `allow` in .claude/settings.json.)_

You can also approve a single run with `/review-integrate merge`.

## Instructions only (not enforced)

- File ownership in parallel mode. Worktrees keep checkouts separate, and review-integrate checks each diff against its owned paths. Agents could still edit other files.
- "Ask before major changes." Rely on reviewing plans and diffs.

## Rules of thumb

- Review permission and hook changes before adding them. Don't add hooks you haven't tested.
- Never give agents production credentials. Use local or test services.
- Worktrees aren't sandboxes: they share your machine. Give each one its own port and test database (task files have an Environment section).
- CI (added by bootstrap) runs lint, typecheck, unit tests, build and e2e on every pull request, so "it passed" means something.
