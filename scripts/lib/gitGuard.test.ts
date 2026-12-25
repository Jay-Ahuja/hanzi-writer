import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, it } from "vitest";

/** What the git-guard hook answers for a Bash command; undefined when it has nothing to say. */
function decision(command: string): string | undefined {
  const out = execFileSync("node", [resolve(".claude/hooks/git-guard.mjs")], {
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
    encoding: "utf8",
  });
  return out ? JSON.parse(out).hookSpecificOutput.permissionDecision : undefined;
}

it("asks before a branch's history is replaced, however the command is written", () => {
  expect(decision("GIT_SEQUENCE_EDITOR=true git rebase -i abc123")).toBe("ask");
  // Moved a branch without a question on 2026-12-25 (retro).
  expect(decision("git diff --quiet $p HEAD && git update-ref refs/heads/feat/x $p")).toBe("ask");
  expect(decision("git update-ref --stdin")).toBe("ask");
});

it("still blocks deleting a ref, and lets everyday commands through", () => {
  expect(decision("git update-ref -d refs/heads/feat/x")).toBe("deny");
  expect(decision("git status && git log --oneline")).toBeUndefined();
  expect(decision("git commit -m 'docs: how update-ref is guarded'")).toBeUndefined();
});
