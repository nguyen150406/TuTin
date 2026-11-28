// pnpm eval [--split dev|holdout|all] [--only e01,e02] [--gap 20000]
// Nạp .env.local (không ghi đè biến đã có), rồi chạy scripts/eval/run.eval.ts bằng vitest. docs/04-danh-gia.md mục 3.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { split: { type: "string", default: "dev" }, only: { type: "string" }, gap: { type: "string" } },
});
if (!["dev", "holdout", "all"].includes(values.split)) {
  console.error("--split phải là dev | holdout | all");
  process.exit(2);
}
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const env = { ...process.env, EVAL_SPLIT: values.split, EVAL_ONLY: values.only ?? "", ...(values.gap ? { EVAL_GAP_MS: values.gap } : {}) };
const r = spawnSync("pnpm", ["exec", "vitest", "run", "--config", "vitest.eval.config.ts", "--silent=false"], { stdio: "inherit", env });
process.exit(r.status ?? 1);
