import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import {
  getCommitments,
  addCommitment,
  toggleCommitment,
  gradeCommitment,
  type CommitmentGrade,
} from "@/lib/store";

export async function GET() {
  return NextResponse.json(getCommitments());
}

export async function POST(req: NextRequest) {
  const { text } = (await req.json()) as { text: string };
  if (!text?.trim()) {
    return NextResponse.json({ error: "text required" }, { status: 400 });
  }
  const c = addCommitment(text.trim());
  return NextResponse.json(c);
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as { id: string; grade?: CommitmentGrade };
  if (body.grade !== undefined) {
    const updated = gradeCommitment(body.id, body.grade);
    return NextResponse.json(updated);
  }
  const updated = toggleCommitment(body.id);
  return NextResponse.json(updated);
}

export async function DELETE(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (body?.all) {
    // wipe all commitments
    const p = path.join(process.cwd(), "data", "commitments.json");
    fs.writeFileSync(p, "[]");
    return NextResponse.json([]);
  }
  const { id } = body as { id: string };
  const updated = getCommitments().filter(c => c.id !== id);
  fs.writeFileSync(path.join(process.cwd(), "data", "commitments.json"), JSON.stringify(updated, null, 2));
  return NextResponse.json(updated);
}
