import { NextRequest, NextResponse } from "next/server";
import { getHistory } from "@/lib/store";

export async function GET(req: NextRequest) {
  const agentId = req.nextUrl.searchParams.get("agentId") ?? "";
  return NextResponse.json(getHistory(agentId));
}
