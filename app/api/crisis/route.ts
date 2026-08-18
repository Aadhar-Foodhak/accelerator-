import { NextRequest, NextResponse } from "next/server";
import { getGameState, triggerCrisis, resolveCrisis, getCommitments } from "@/lib/store";

// Pool of possible crisis events — picked based on context
const CRISIS_POOL = [
  {
    id: "competitor-launch",
    type: "competitor" as const,
    title: "A competitor just launched.",
    description: "A well-funded team shipped almost exactly what you're building. Tech Twitter is talking about them. Your Investor Partner just texted asking if you saw.",
    trustImpact: { investor: -8 },
  },
  {
    id: "key-user-churned",
    type: "churn" as const,
    title: "Your best user just cancelled.",
    description: "The user you've been referencing in every session — the one who gave you your best testimonial — just cancelled their account. No explanation.",
    trustImpact: { operator: -10 },
  },
  {
    id: "tech-outage",
    type: "tech-fail" as const,
    title: "Production is down.",
    description: "Your product has been down for 6 hours. Three users emailed. You've been debugging since 2am and still haven't found the root cause.",
    trustImpact: { operator: -6 },
  },
  {
    id: "bad-press",
    type: "pr-disaster" as const,
    title: "A critical post is going viral.",
    description: "Someone wrote a detailed thread about why your approach is fundamentally flawed. It has 400 retweets. Two journalists have DMed you.",
    trustImpact: { investor: -6, "batch-partner": -4 },
  },
];

export async function GET() {
  const state = getGameState();
  const commitments = getCommitments();

  // Determine if a crisis should trigger
  const triggered = state.crisisEvents.map(e => e.id);
  const available = CRISIS_POOL.filter(c => !triggered.includes(c.id));
  if (available.length === 0) return NextResponse.json({ crisis: null });

  const missedCount = commitments.filter(c => c.grade === "missed").length;
  const act = state.currentAct;

  // Conditions for each crisis type
  let candidate = null;

  if (!triggered.includes("competitor-launch") && act >= 3) {
    candidate = available.find(c => c.id === "competitor-launch") ?? null;
  } else if (!triggered.includes("key-user-churned") && act >= 2 && missedCount >= 1) {
    candidate = available.find(c => c.id === "key-user-churned") ?? null;
  } else if (!triggered.includes("tech-outage") && act >= 2) {
    // 20% random chance after act 2
    if (Math.random() < 0.2) {
      candidate = available.find(c => c.id === "tech-outage") ?? null;
    }
  } else if (!triggered.includes("bad-press") && act >= 4) {
    candidate = available.find(c => c.id === "bad-press") ?? null;
  }

  if (!candidate) return NextResponse.json({ crisis: null });

  const newState = triggerCrisis(candidate);
  const crisis = newState.crisisEvents.find(e => e.id === candidate!.id);
  return NextResponse.json({ crisis });
}

export async function POST(req: NextRequest) {
  const { id } = await req.json();
  const state = resolveCrisis(id);
  return NextResponse.json(state);
}
