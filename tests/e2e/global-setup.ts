import { execSync } from "node:child_process";
import { config } from "dotenv";

/** Seeds the test database (never the dev one) with the demo organization. */
export default function globalSetup() {
  const env = config({ path: ".env.test", processEnv: {} }).parsed ?? {};
  if (!env.DATABASE_URL?.includes("51219")) throw new Error("Refusing to seed: .env.test does not point at the test database");
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit", env: { ...process.env, ...env } });
}
