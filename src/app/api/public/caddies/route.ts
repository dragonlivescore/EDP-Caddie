import { NextResponse } from "next/server";
import { listPublicCaddies } from "@/lib/data/repository";

/**
 * Portal 1 Public API — Anonymous safe.
 * Strictly returns PublicCaddieCard[] (ZERO PII, ZERO internal EDP score).
 */
export async function GET() {
  const data = listPublicCaddies();
  return NextResponse.json({ data, total: data.length });
}
