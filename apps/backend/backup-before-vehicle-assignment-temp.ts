import "dotenv/config";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL not found.");

const db = new URL(connectionString);
const backupDir = "D:/EcoCollect-Backups";
mkdirSync(backupDir, { recursive: true });

const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const output = `${backupDir}/ecocollect_dev_before_vehicle_assignment_${timestamp}.backup`;

const result = spawnSync("pg_dump", [
  "-h", db.hostname,
  "-p", db.port || "5432",
  "-U", decodeURIComponent(db.username),
  "-d", decodeURIComponent(db.pathname.slice(1)),
  "-F", "c",
  "--no-owner",
  "--no-acl",
  "-f", output,
], {
  encoding: "utf8",
  env: {
    ...process.env,
    PGPASSWORD: decodeURIComponent(db.password),
  },
});

if (result.status !== 0) {
  console.error(result.stderr || result.error?.message || "Backup failed.");
  process.exit(1);
}

console.log("BACKUP CREATED:", output);
