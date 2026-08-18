import { NextRequest, NextResponse } from "next/server";
import { getStartupContext, setStartupContext } from "@/lib/store";

export async function GET() {
  return NextResponse.json({ context: getStartupContext() });
}

export async function POST(req: NextRequest) {
  const { context } = (await req.json()) as { context: string };
  setStartupContext(context ?? "");
  return NextResponse.json({ ok: true });
}
