import { NextResponse } from "next/server";
import { getDataRepository } from "@/lib/data/provider";
import { isPublicPortalEnabled } from "@/lib/public-portal";

export const dynamic = "force-dynamic";

/**
 * Portal 1 Public API — Anonymous safe.
 * Strictly returns PublicCaddieCard[] (ZERO PII, ZERO internal EDP score).
 * Gated behind NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL until Phase 7.
 */
export async function GET() {
  if (!isPublicPortalEnabled()) {
    return NextResponse.json(
      {
        error: "Cổng công khai (Phase 7) hiện đang tạm khóa.",
        code: "PUBLIC_PORTAL_DISABLED",
      },
      {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const data = await getDataRepository().listPublicCaddies();
  return NextResponse.json({ data, total: data.length });
}
