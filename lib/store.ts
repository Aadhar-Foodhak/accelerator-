import fs from "fs";
import path from "path";

// On Vercel the project root is read-only; /tmp is writable per-instance.
// Locally we keep data/ next to the project so state survives restarts.
const DATA_DIR = process.env.VERCEL
  ? "/tmp/accelerator-data"
  : path.join(process.cwd(), "data");

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson<T>(file: string, fallback: T): T {
  const p = path.join(DATA_DIR, file);
  if (!fs.existsSync(p)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
  } catch {
    return fallback;
  }
}

function writeJson(file: string, data: unknown) {
  ensureDir();
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
}

// Startup context
export function getStartupContext(): string {
  return readJson<{ context: string }>("startup.json", { context: "" }).context;
}
export function setStartupContext(context: string) {
  writeJson("startup.json", { context });
}

// Commitments
export type CommitmentGrade = "shipped" | "partial" | "missed" | null;

export interface Commitment {
  id: string;
  text: string;
  createdAt: string;
  done: boolean;
  grade: CommitmentGrade;
}
export function getCommitments(): Commitment[] {
  return readJson<Commitment[]>("commitments.json", []);
}
export function addCommitment(text: string): Commitment {
  const commitments = getCommitments();
  const c: Commitment = {
    id: Date.now().toString(),
    text,
    createdAt: new Date().toISOString(),
    done: false,
    grade: null,
  };
  commitments.push(c);
  writeJson("commitments.json", commitments);
  return c;
}
export function toggleCommitment(id: string): Commitment[] {
  const commitments = getCommitments();
  const updated = commitments.map((c) =>
    c.id === id ? { ...c, done: !c.done } : c
  );
  writeJson("commitments.json", updated);
  return updated;
}
export function gradeCommitment(id: string, grade: CommitmentGrade): Commitment[] {
  const commitments = getCommitments();
  const updated = commitments.map((c) =>
    c.id === id ? { ...c, grade, done: grade === "shipped" || grade === "partial" } : c
  );
  writeJson("commitments.json", updated);
  return updated;
}

// Game state
export type FounderMood = "energized" | "stuck" | "burned-out" | null;

export interface CrisisEvent {
  id: string;
  type: "competitor" | "churn" | "missed-commits" | "tech-fail" | "pr-disaster";
  title: string;
  description: string;
  triggeredAt: string; // sceneId when triggered
  resolved: boolean;
  trustImpact: Partial<GameState["trust"]>;
}

export interface GameState {
  phase: "splash" | "onboarding" | "playing" | "debate" | "report";
  currentAct: number;
  currentDay: number;
  completedScenes: string[];
  trust: { investor: number; operator: number; "batch-partner": number };
  sceneMemory: { sceneId: string; summary: string }[];
  onboardingStep: number;
  founderMood: FounderMood;
  crisisEvents: CrisisEvent[];
  debateVerdict: { verdict: "invest" | "conditional" | "pass"; reasoning: string } | null;
  consecutiveMissedCommits: number;
  cohortSeed: number;
}

const DEFAULT_GAME: GameState = {
  phase: "splash",
  currentAct: 1,
  currentDay: 1,
  completedScenes: [],
  trust: { investor: 50, operator: 50, "batch-partner": 50 },
  sceneMemory: [],
  onboardingStep: 0,
  founderMood: null,
  crisisEvents: [],
  debateVerdict: null,
  consecutiveMissedCommits: 0,
  cohortSeed: Math.floor(Math.random() * 10000),
};

export function getGameState(): GameState {
  return readJson<GameState>("game.json", DEFAULT_GAME);
}
export function setGameState(state: Partial<GameState>) {
  const current = getGameState();
  writeJson("game.json", { ...current, ...state });
  return getGameState();
}
export function completeScene(sceneId: string, summary: string, trustDeltas: Partial<GameState["trust"]> = {}) {
  const state = getGameState();
  const completedScenes = [...new Set([...state.completedScenes, sceneId])];
  const trust = {
    investor: Math.max(0, Math.min(100, state.trust.investor + (trustDeltas.investor ?? 0))),
    operator: Math.max(0, Math.min(100, state.trust.operator + (trustDeltas.operator ?? 0))),
    "batch-partner": Math.max(0, Math.min(100, state.trust["batch-partner"] + (trustDeltas["batch-partner"] ?? 0))),
  };
  const sceneMemory = [...state.sceneMemory.filter(m => m.sceneId !== sceneId), { sceneId, summary }];
  writeJson("game.json", { ...state, completedScenes, trust, sceneMemory });
  return getGameState();
}

export function triggerCrisis(event: Omit<CrisisEvent, "triggeredAt" | "resolved">): GameState {
  const state = getGameState();
  const already = state.crisisEvents.find(e => e.id === event.id);
  if (already) return state;
  const crisis: CrisisEvent = { ...event, triggeredAt: `a${state.currentAct}d${state.currentDay}`, resolved: false };
  const trust = {
    investor: Math.max(0, Math.min(100, state.trust.investor + (event.trustImpact.investor ?? 0))),
    operator: Math.max(0, Math.min(100, state.trust.operator + (event.trustImpact.operator ?? 0))),
    "batch-partner": Math.max(0, Math.min(100, state.trust["batch-partner"] + (event.trustImpact["batch-partner"] ?? 0))),
  };
  writeJson("game.json", { ...state, crisisEvents: [...state.crisisEvents, crisis], trust });
  return getGameState();
}

export function resolveCrisis(id: string): GameState {
  const state = getGameState();
  const crisisEvents = state.crisisEvents.map(e => e.id === id ? { ...e, resolved: true } : e);
  writeJson("game.json", { ...state, crisisEvents });
  return getGameState();
}

// Week notes — what the founder reported per agent per week
export interface WeekNote {
  week: number;          // act number = simulated week
  agentId: string;
  recap: string;         // what happened this session (founder's words)
  commitment: string;    // what they committed to next
  createdAt: string;
}
export function getWeekNotes(week?: number): WeekNote[] {
  const all = readJson<WeekNote[]>("week-notes.json", []);
  return week !== undefined ? all.filter(n => n.week === week) : all;
}
export function addWeekNote(note: Omit<WeekNote, "createdAt">): WeekNote[] {
  const all = getWeekNotes();
  const filtered = all.filter(n => !(n.week === note.week && n.agentId === note.agentId));
  const entry: WeekNote = { ...note, createdAt: new Date().toISOString() };
  filtered.push(entry);
  writeJson("week-notes.json", filtered);
  return filtered;
}

// Metrics
export interface WeekMetric {
  week: number;
  revenue: number | null;
  users: number | null;
  note: string;
  recordedAt: string;
}
export function getMetrics(): WeekMetric[] {
  return readJson<WeekMetric[]>("metrics.json", []);
}
export function upsertMetric(metric: Omit<WeekMetric, "recordedAt">): WeekMetric[] {
  const all = getMetrics();
  const idx = all.findIndex(m => m.week === metric.week);
  const entry: WeekMetric = { ...metric, recordedAt: new Date().toISOString() };
  if (idx >= 0) all[idx] = entry; else all.push(entry);
  all.sort((a, b) => a.week - b.week);
  writeJson("metrics.json", all);
  return all;
}

// Chat history per agent
export interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}
export function getHistory(agentId: string): Message[] {
  return readJson<Message[]>(`history-${agentId}.json`, []);
}
export function appendMessage(agentId: string, msg: Message) {
  const history = getHistory(agentId);
  history.push(msg);
  // Keep last 100 messages per agent
  const trimmed = history.slice(-100);
  writeJson(`history-${agentId}.json`, trimmed);
}
