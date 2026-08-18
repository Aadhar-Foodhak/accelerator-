import { NextRequest, NextResponse } from "next/server";
import { addWeekNote, getWeekNotes } from "@/lib/store";

export async function POST(req: NextRequest) {
  const { week, agentId, recap, commitment } = await req.json() as {
    week: number;
    agentId: string;
    recap: string;
    commitment: string;
  };

  if (!recap?.trim()) {
    return NextResponse.json({ error: "recap required" }, { status: 400 });
  }

  const notes = addWeekNote({ week, agentId, recap: recap.trim(), commitment: commitment?.trim() ?? "" });
  return NextResponse.json(notes);
}

export async function GET(req: NextRequest) {
  const week = Number(new URL(req.url).searchParams.get("week") ?? "0");
  return NextResponse.json(getWeekNotes(week || undefined));
}
