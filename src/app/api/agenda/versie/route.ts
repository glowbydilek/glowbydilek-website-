import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let buildId: string | null = null;

/**
 * Id of the build that is running now. The installed Agenda app compares it
 * with the id it started with and reloads itself after a new deploy, so a phone
 * never keeps showing an old version. Contains no data.
 */
export function GET() {
  if (buildId === null) {
    try {
      buildId = readFileSync(join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim().slice(0, 64);
    } catch {
      buildId = "";
    }
  }
  return NextResponse.json({ v: buildId }, { headers: { "Cache-Control": "no-store" } });
}
