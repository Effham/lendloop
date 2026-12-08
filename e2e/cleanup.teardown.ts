import { test as teardown } from "@playwright/test";
import { execFileSync } from "node:child_process";

// After every run: delete what the test users created, so the admin page and the
// loan lists show only real (and demo) data.
teardown("delete the test users' listings and requests", () => {
  execFileSync("npx", ["convex", "run", "seed:clearTestData"], { stdio: "inherit" });
});
