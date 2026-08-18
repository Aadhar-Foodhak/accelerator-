import { NextResponse } from "next/server";
import { getGameState, setGameState, completeScene } from "@/lib/store";

export function GET() {
  return NextResponse.json(getGameState());
}

export async function POST(req: Request) {
  const body = await req.json();

  if (body.action === "advance") {
    const { nextAct, nextDay } = body;
    const state = setGameState({ currentAct: nextAct, currentDay: nextDay });
    return NextResponse.json(state);
  }

  if (body.action === "completeScene") {
    const { sceneId, summary, trustDeltas } = body;
    const state = completeScene(sceneId, summary, trustDeltas ?? {});
    return NextResponse.json(state);
  }

  if (body.action === "setPhase") {
    const state = setGameState({ phase: body.phase });
    return NextResponse.json(state);
  }

  if (body.action === "onboardingStep") {
    const state = setGameState({ onboardingStep: body.step, phase: body.step >= 4 ? "playing" : "onboarding" });
    return NextResponse.json(state);
  }

  if (body.action === "patch") {
    const state = setGameState(body.patch);
    return NextResponse.json(state);
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
