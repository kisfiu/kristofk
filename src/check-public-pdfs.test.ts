import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

let repo: string;
const check = () => spawnSync("sh", ["tools/check-public-pdfs.sh"], { cwd: repo, encoding: "utf8" });
const track = (name: string, text: string) => {
  writeFileSync(join(repo, name), text);
  execFileSync("git", ["add", "."], { cwd: repo });
};
const NUMBER = ["+36", "30", "123", "4567"].join(" "); // in pieces, so the check doesn't flag this file

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "kk-check-"));
  mkdirSync(join(repo, "tools"));
  mkdirSync(join(repo, "src"));
  cpSync("tools/check-public-pdfs.sh", join(repo, "tools/check-public-pdfs.sh"));
  execFileSync("git", ["init", "-q"], { cwd: repo });
});
afterEach(() => rmSync(repo, { recursive: true }));

it("passes pages without a phone number", () => {
  track("src/my page.md", "Tel: on request");
  expect(check().status).toBe(0);
});

it.each(["src/plain.md", "src/my page.md", "src/Kristóf.md"])("finds a phone number in %s", (name) => {
  track(name, `Tel: ${NUMBER}`);
  const r = check();
  expect(r.status).toBe(1);
  expect(r.stdout).toContain(name);
});

it("fails, rather than skips, when a tracked file is missing", () => {
  track("src/gone.md", "text");
  rmSync(join(repo, "src/gone.md"));
  expect(check().status).toBe(1);
});
