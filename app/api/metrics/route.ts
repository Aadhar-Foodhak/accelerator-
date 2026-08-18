import { NextResponse } from "next/server";
import { getMetrics, upsertMetric } from "@/lib/store";

export function GET() {
  return NextResponse.json(getMetrics());
}

export async function POST(req: Request) {
  const { week, revenue, users, note } = await req.json();
  const all = upsertMetric({ week, revenue: revenue ?? null, users: users ?? null, note: note ?? "" });
  return NextResponse.json(all);
}
