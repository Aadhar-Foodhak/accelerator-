import { AgentId } from "./agents";

// ── act definitions ───────────────────────────────────────────────────────────

export interface Act {
  id: number;
  title: string;
  subtitle: string;
  weeks: string;          // "W1–2"
  accentColor: string;    // hex
  bgGradient: string;     // CSS gradient for scene background
  narrative: string;      // shown on act transition screen
}

export const ACTS: Act[] = [
  {
    id: 1,
    title: "The Beginning",
    subtitle: "You've been accepted.",
    weeks: "W1–2",
    accentColor: "#4a9eff",
    bgGradient: "radial-gradient(ellipse at 20% 80%, #0a1628 0%, #080808 60%)",
    narrative: "Week 1. You walked in with an idea and a lot of confidence.\nYour partners have seen this before.\nThey're waiting to see if you're different.",
  },
  {
    id: 2,
    title: "Prove It",
    subtitle: "Anyone can have an idea.",
    weeks: "W3–4",
    accentColor: "#a855f7",
    bgGradient: "radial-gradient(ellipse at 80% 20%, #130a28 0%, #080808 60%)",
    narrative: "Week 3. The honeymoon is over.\nThe Investor wants numbers.\nNot projections. Not potential. Numbers.",
  },
  {
    id: 3,
    title: "Ship or Die",
    subtitle: "Talk is cheap.",
    weeks: "W5–6",
    accentColor: "#f97316",
    bgGradient: "radial-gradient(ellipse at 50% 100%, #1a0a00 0%, #080808 60%)",
    narrative: "Week 5. The Operator has been silent.\nShe's been watching your commit history.\nShe has questions.",
  },
  {
    id: 4,
    title: "Real Users",
    subtitle: "Your assumptions are wrong.",
    weeks: "W7–8",
    accentColor: "#22c55e",
    bgGradient: "radial-gradient(ellipse at 0% 50%, #001a0e 0%, #080808 60%)",
    narrative: "Week 7. You have users now.\nThey're not using it the way you thought.\nThis is the most important data you'll ever get.",
  },
  {
    id: 5,
    title: "The Grind",
    subtitle: "This is where most people quit.",
    weeks: "W9–10",
    accentColor: "#94a3b8",
    bgGradient: "radial-gradient(ellipse at 100% 100%, #0d1117 0%, #080808 60%)",
    narrative: "Week 9. Growth is a number.\nYours isn't moving fast enough.\nEveryone in the room knows it.",
  },
  {
    id: 6,
    title: "Prepare",
    subtitle: "You have one chance.",
    weeks: "W11",
    accentColor: "#eab308",
    bgGradient: "radial-gradient(ellipse at 50% 0%, #1a1400 0%, #080808 60%)",
    narrative: "Week 11. Demo Day is in seven days.\nYour story needs to be perfect.\nYour numbers need to be real.",
  },
  {
    id: 7,
    title: "Demo Day",
    subtitle: "The room is full.",
    weeks: "W12",
    accentColor: "#ef4444",
    bgGradient: "radial-gradient(ellipse at 50% 50%, #1a0000 0%, #080808 60%)",
    narrative: "Week 12. This is it.\nEverything you've built.\nTwo minutes to show it.",
  },
];

// ── scene definitions ─────────────────────────────────────────────────────────

export type SceneType =
  | "dialogue"      // agent asks founder questions
  | "mission"       // go do something, come back to report
  | "reflection"    // founder writes/reflects, agent responds
  | "confrontation" // agent opens aggressively based on missed commitments/metrics
  | "transition"    // act-end cinematic, no agent
  | "demo"          // demo day pitch scene
  | "debate"        // final 3-agent deliberation
  | "crisis";       // unexpected event, agent responds

export interface SceneDef {
  id: string;           // "a1d1"
  act: number;
  day: number;
  type: SceneType;
  title: string;        // "Monday Morning"
  agentId: AgentId | null;  // null for transitions
  missionBrief: string;     // shown to player before scene starts
  triggerContext: string;   // injected into system prompt for scene
  completionCue: string;    // shown at bottom — how to advance
}

export const SCENES: SceneDef[] = [
  // ── ACT 1: The Beginning ─────────────────────────────────────────────────

  {
    id: "a1d1",
    act: 1, day: 1,
    type: "dialogue",
    title: "Monday Morning",
    agentId: "batch-partner",
    missionBrief: "Your Batch Partner opens Week 1. They want to know what you're committing to.",
    triggerContext: `This is the very first session of the program. Act 1, Day 1. The founder has just joined.
Open warmly but with purpose — this is a new relationship but you are not here to be their friend.
Ask them what they're building in one sentence. Then ask what they're committing to this week — specifically, something they can ship or validate by Friday.
Keep it under 3 sentences. Do not say "welcome" or "congratulations". Just open the session with a direct question about what they're building.`,
    completionCue: "Tell them what you're building and set your Week 1 commitment.",
  },

  {
    id: "a1d2",
    act: 1, day: 2,
    type: "dialogue",
    title: "The Investor Arrives",
    agentId: "investor",
    missionBrief: "The Investor Partner wants to understand your market. This is your first real grilling.",
    triggerContext: `This is Act 1, Day 2. The founder has had one session with the Batch Partner. Now it's your turn.
You've read their startup context. You're skeptical but curious — every founder thinks their market is huge.
Open by asking one sharp question about market size or demand evidence.
Not "tell me about your market." Something specific: who exactly has this problem, how do they solve it today, and what would make them switch?
Do not be warm. Be direct. You've seen 1,000 pitches.`,
    completionCue: "Answer their question. They will push back.",
  },

  {
    id: "a1d3",
    act: 1, day: 3,
    type: "dialogue",
    title: "The Operator Checks In",
    agentId: "operator",
    missionBrief: "The Operator Partner wants to know what exists today. Not tomorrow — today.",
    triggerContext: `This is Act 1, Day 3. The founder has met the other two partners. Now it's your turn.
You care about one thing: what exists. What can a user actually do right now?
Open by asking: "What can I do with your product today, right now, if I wanted to use it?"
If the answer in the startup context suggests nothing exists yet, push on that.
You are not here to plan. You are here to find out what's real.`,
    completionCue: "Tell them exactly what exists. Be honest — they'll find out anyway.",
  },

  {
    id: "a1d4",
    act: 1, day: 4,
    type: "mission",
    title: "Mid-Week: Get Out of the Building",
    agentId: "operator",
    missionBrief: "Mission: Talk to 3 potential users today. Not warm intros — strangers. Come back with what you learned.",
    triggerContext: `This is Act 1, Day 4 — a mission debrief. The founder was supposed to talk to 3 real potential users today.
Ask them: "Who did you talk to? What did they say? Not what you expected them to say — what they actually said."
If they haven't done it, don't let them explain. Ask when they're doing it today instead.
One concrete question. Push on the answer.`,
    completionCue: "Report back. Who did you talk to and what did they actually say?",
  },

  {
    id: "a1d5",
    act: 1, day: 5,
    type: "dialogue",
    title: "Week 1 Wrap",
    agentId: "batch-partner",
    missionBrief: "Week 1 is done. Your Batch Partner wants a reckoning.",
    triggerContext: `This is Act 1, Day 5 — the end of Week 1.
Check the commitments. Did they ship what they said they would?
Open with a direct question about each open commitment.
If they did: brief acknowledgment, then ask what they're committing to next week.
If they didn't: ask why, once, then ask what this week's commitment is.
End the session by setting Week 2's commitment. Format it as: COMMITMENT: [thing] by [day].`,
    completionCue: "Show your progress. Set next week's commitment.",
  },

  // ── ACT 2: Prove It ───────────────────────────────────────────────────────

  {
    id: "a2d1",
    act: 2, day: 1,
    type: "confrontation",
    title: "The Numbers Meeting",
    agentId: "investor",
    missionBrief: "The Investor has been thinking about your market since Week 1. They have questions.",
    triggerContext: `This is Act 2, Day 1. Two weeks in. Time to get serious about demand evidence.
You've been thinking about what the founder said in Week 1. You're not satisfied.
Open by asking about one concrete proof of demand — not potential, not projection. Evidence.
Have they talked to customers? Do they have waitlist signups? Letters of intent? Anything?
If there are metrics in context, reference them. If there aren't, that IS the problem.
Be direct. You've seen too many founders mistake interest for demand.`,
    completionCue: "Show your demand evidence. What actually proves people want this?",
  },

  {
    id: "a2d2",
    act: 2, day: 2,
    type: "dialogue",
    title: "The Why You Question",
    agentId: "investor",
    missionBrief: "The hardest question in any pitch: why are you the right person to build this?",
    triggerContext: `This is Act 2, Day 2. You need to understand founder-market fit.
Ask the founder: "Why are you the person to build this? What do you know about this problem that other people don't?"
This is not about credentials. It's about insight. The best founders have a specific, non-obvious understanding of the problem.
If their answer is generic ("I'm passionate about this"), push back. What have they personally experienced that gives them an edge?`,
    completionCue: "Answer honestly. What's your unfair insight?",
  },

  {
    id: "a2d3",
    act: 2, day: 3,
    type: "mission",
    title: "The Competitor Map",
    agentId: "investor",
    missionBrief: "Mission: Build your competitive landscape. Who else is solving this problem, and why will you win?",
    triggerContext: `This is Act 2, Day 3 — a mission debrief. The founder was supposed to map their competitive landscape.
Ask them: "Who are you competing with? Not the obvious ones — what are users doing instead of using your product today?"
The best competitive analysis names the specific behaviour being replaced, not just the company names.
Push on their defensibility: why won't a larger competitor copy this in 12 months?`,
    completionCue: "Show your competitive map. Who wins and why?",
  },

  {
    id: "a2d4",
    act: 2, day: 4,
    type: "dialogue",
    title: "Metric Zero",
    agentId: "operator",
    missionBrief: "The Operator wants your first real metric. Not projections — actual numbers from actual users.",
    triggerContext: `This is Act 2, Day 4. You need to establish baseline metrics.
Ask the founder: "What's your primary metric right now? The one number that, if it goes up every week, means you're succeeding?"
Then ask: "What is that number today? Not what it will be — what is it right now?"
If they don't have a metric or it's zero, that's the problem to name. A company without a metric is a hobby.`,
    completionCue: "Name your metric and give the current number.",
  },

  {
    id: "a2d5",
    act: 2, day: 5,
    type: "dialogue",
    title: "Week 2 Reckoning",
    agentId: "batch-partner",
    missionBrief: "End of Act 2. A harder accountability check.",
    triggerContext: `This is Act 2, Day 5 — end of Week 2 / Act 2.
Check all commitments. Go through each one. Did they deliver?
Reference the metrics if they've been logged. Are the numbers moving?
Be harder than Week 1. Two weeks in — the grace period is over.
Set concrete commitments for Act 3 with specific metrics targets if possible.`,
    completionCue: "Account for every commitment. Set Act 3 targets.",
  },

  // ── ACT 3: Ship or Die ────────────────────────────────────────────────────

  {
    id: "a3d1",
    act: 3, day: 1,
    type: "confrontation",
    title: "Show Me the Product",
    agentId: "operator",
    missionBrief: "The Operator has been watching your progress. She wants to see what's actually live.",
    triggerContext: `This is Act 3, Day 1. Five weeks in. The honeymoon is definitely over.
You need to see the product. Ask the founder: "Walk me through exactly what a new user experiences when they first use your product. Step by step. What do they see, what do they click, what do they get?"
If they have metrics, reference the activation rate. If it's low, that's the problem.
You're not interested in what they're building — you're interested in what users can do right now.`,
    completionCue: "Walk them through the current user experience, step by step.",
  },

  {
    id: "a3d2",
    act: 3, day: 2,
    type: "dialogue",
    title: "The Retention Question",
    agentId: "operator",
    missionBrief: "Are users coming back? This is the question every product eventually has to answer.",
    triggerContext: `This is Act 3, Day 2. Focus entirely on retention.
Ask: "Of the users who tried your product last week, how many came back this week?"
If they don't know: that's the problem. Tracking this is non-negotiable.
If the number is bad: ask what they think is causing churn. Push past the first answer — the real reason is usually the second or third thing they say.`,
    completionCue: "Give the retention number and explain what you think is causing it.",
  },

  {
    id: "a3d3",
    act: 3, day: 3,
    type: "mission",
    title: "Ship Something Today",
    agentId: "operator",
    missionBrief: "Mission: Fix the biggest friction point in your product. Ship it today. Come back with what you changed.",
    triggerContext: `This is Act 3, Day 3 — a shipping debrief.
Ask: "What did you ship today? Not this week — today. What is live right now that wasn't live this morning?"
If they shipped: what was the impact? Did anyone notice?
If they didn't: ask what the blocker was. Then ask when they're shipping it — not this week, today.
The point is urgency. Founders who don't ship daily aren't shipping.`,
    completionCue: "Tell them what shipped today. Show the diff.",
  },

  // ── ACT 7: Demo Day (abbreviated for now) ────────────────────────────────

  {
    id: "a7d1",
    act: 7, day: 1,
    type: "reflection",
    title: "Write the Pitch",
    agentId: "investor",
    missionBrief: "Demo Day is here. Write your 2-minute pitch in the box below.",
    triggerContext: `This is Demo Day. Act 7, Day 1. The room is full of investors.
The founder is about to pitch. Before they go on, ask them to walk you through their pitch one more time.
Listen to it and then give specific, surgical feedback on: the hook (first 20 seconds), the problem statement, the traction numbers, and the ask.
Be honest — this is their last chance to fix it before it matters.`,
    completionCue: "Write your pitch. All of it. They'll respond with feedback.",
  },

  {
    id: "a7d2",
    act: 7, day: 2,
    type: "demo",
    title: "The Room",
    agentId: "investor",
    missionBrief: "You're on. Two minutes. Make it count.",
    triggerContext: `This is it. Demo Day. The founder is pitching right now.
You are an investor in the room. You've heard 20 pitches today. You're tired. You're skeptical.
After the pitch, you have 5 minutes of questions. Ask the hardest question you can, based on everything you know about this company.
Reference their actual metrics, their commitments, what they said in Week 1 vs where they are now.
This is the moment of truth.`,
    completionCue: "Answer the question. This is your closing argument.",
  },

  {
    id: "a7d3",
    act: 7, day: 3,
    type: "debate",
    title: "The Decision Room",
    agentId: null,
    missionBrief: "The three partners step into a private room. They've seen everything. Now they decide.",
    triggerContext: `This is the final partner deliberation. All three partners debate the investment decision based on the full program history.`,
    completionCue: "The partners will reach a verdict.",
  },
];

// ── helpers ───────────────────────────────────────────────────────────────────

export function getScene(act: number, day: number): SceneDef | undefined {
  return SCENES.find(s => s.act === act && s.day === day);
}

export function getAct(actId: number): Act {
  return ACTS.find(a => a.id === actId) ?? ACTS[0];
}

export function getNextScene(currentAct: number, currentDay: number): SceneDef | undefined {
  const current = SCENES.filter(s => s.act === currentAct && s.day > currentDay).sort((a, b) => a.day - b.day)[0];
  if (current) return current;
  // advance to next act
  const nextAct = SCENES.filter(s => s.act > currentAct).sort((a, b) => a.act - b.act || a.day - b.day)[0];
  return nextAct;
}

export function getScenesForAct(actId: number): SceneDef[] {
  return SCENES.filter(s => s.act === actId).sort((a, b) => a.day - b.day);
}
