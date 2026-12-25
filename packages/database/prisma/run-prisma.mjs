import { existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, "..", "..", "..", ".env");

if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

const args = process.argv.slice(2);
const prismaCmd = process.platform === "win32" ? "prisma.cmd" : "prisma";
const prismaBin = path.resolve(__dirname, "..", "..", "..", "node_modules", ".bin", prismaCmd);
const command = existsSync(prismaBin) ? prismaBin : prismaCmd;

const result = spawnSync(command, args, {
  stdio: "inherit",
  env: process.env,
  shell: process.platform === "win32"
});

if (result.error) {
  console.error("Failed to launch Prisma CLI:", result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
