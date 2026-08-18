"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  TrendingUp, Settings, Clock, Send, X, ChevronRight, ChevronDown,
  Phone, RotateCcw, FileText, CheckSquare, Square, Map, Brain,
  AlertTriangle, Zap, Minus, SkipForward, Flame, Coffee, Meh,
  CheckCircle, XCircle, Circle, Trophy, Users, BarChart2,
} from "lucide-react";
import { AGENTS, AgentId, SESSION_TRIGGER } from "@/lib/agents";
import { ACTS, SCENES, getScene, getAct, getNextScene, type SceneDef } from "@/lib/scenes";
import type { GameState, CommitmentGrade, CrisisEvent } from "@/lib/store";

// ── constants ─────────────────────────────────────────────────────────────────

const AGENT_META: Record<AgentId, { Icon: React.ElementType; hex: string; bg: string; border: string; abbr: string; shortName: string }> = {
  investor:        { Icon: TrendingUp, hex: "#00c8ff", bg: "rgba(0,200,255,0.06)", border: "rgba(0,200,255,0.25)", abbr: "IP", shortName: "Investor" },
  operator:        { Icon: Settings,   hex: "#00e87a", bg: "rgba(0,232,122,0.06)", border: "rgba(0,232,122,0.25)", abbr: "OP", shortName: "Operator" },
  "batch-partner": { Icon: Clock,      hex: "#ff8c00", bg: "rgba(255,140,0,0.06)", border: "rgba(255,140,0,0.25)", abbr: "BP", shortName: "Batch Partner" },
};

const SCENE_TYPE_META: Record<string, { label: string; color: string }> = {
  dialogue:      { label: "DIALOGUE",      color: "#4a9eff" },
  mission:       { label: "MISSION",       color: "#22c55e" },
  confrontation: { label: "CONFRONTATION", color: "#ef4444" },
  reflection:    { label: "REFLECT",       color: "#a855f7" },
  demo:          { label: "DEMO DAY",      color: "#eab308" },
  transition:    { label: "TRANSITION",    color: "#94a3b8" },
};

// ── agent mood logic ──────────────────────────────────────────────────────────

interface AgentMood {
  label: string;
  color: string;
  note: string;
  icon: React.ElementType;
  positives: string[];
  concerns: string[];
}

function deriveAgentMood(agentId: AgentId, trust: number, sceneMemory: { sceneId: string; summary: string }[]): AgentMood {
  const agentMemories = sceneMemory.filter(m => {
    const scene = SCENES.find(s => s.id === m.sceneId);
    return scene?.agentId === agentId;
  });

  const recentSummary = agentMemories[agentMemories.length - 1]?.summary ?? "";

  // Derive positives from context
  const positives: string[] = [];
  const concerns: string[] = [];

  if (agentId === "investor") {
    if (trust > 65) positives.push("Sees market potential");
    if (trust > 75) positives.push("Believes in founder-market fit");
    if (agentMemories.length > 0) positives.push("Engaged across sessions");
    if (trust < 50) concerns.push("No demand evidence yet");
    if (trust < 35) concerns.push("Skeptical of market size claims");
    if (agentMemories.length === 0) concerns.push("Haven't had a real session yet");
  } else if (agentId === "operator") {
    if (trust > 65) positives.push("Impressed by shipping velocity");
    if (trust > 75) positives.push("Metrics are moving");
    if (agentMemories.length > 1) positives.push("Consistent check-ins");
    if (trust < 50) concerns.push("Product still not real");
    if (trust < 35) concerns.push("No evidence of shipping");
    if (agentMemories.length === 0) concerns.push("No product updates shared");
  } else {
    if (trust > 65) positives.push("Commitments being kept");
    if (trust > 75) positives.push("Showing up every week");
    if (agentMemories.length > 2) positives.push("Strong accountability pattern");
    if (trust < 50) concerns.push("Missed commitments");
    if (trust < 35) concerns.push("Pattern of not following through");
    if (agentMemories.length === 0) concerns.push("No commitments set yet");
  }

  // Mood label
  let label: string, color: string, note: string, icon: React.ElementType;
  if (trust < 25)      { label = "Frustrated"; color = "#ef4444"; note = "You're losing their confidence."; icon = AlertTriangle; }
  else if (trust < 40) { label = "Skeptical";  color = "#f97316"; note = "Actions need to match words.";   icon = Minus; }
  else if (trust < 55) { label = "Neutral";    color = "#94a3b8"; note = "Watching. Not yet convinced.";   icon = Minus; }
  else if (trust < 70) { label = "Interested"; color = "#4a9eff"; note = "You have their attention.";      icon = Zap; }
  else if (trust < 85) { label = "Impressed";  color = "#22c55e"; note = "You're delivering.";             icon = Zap; }
  else                 { label = "Invested";   color = "#eab308"; note = "They believe in you.";           icon = Zap; }

  return { label, color, note, icon, positives, concerns };
}

// ── components ────────────────────────────────────────────────────────────────

function AgentPortrait({ agentId, size = 80, pulse = false }: { agentId: AgentId; size?: number; pulse?: boolean }) {
  const { Icon, hex, bg, border } = AGENT_META[agentId];
  return (
    <div style={{
      width: size, height: size, background: bg, border: `1px solid ${border}`,
      borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center",
      boxShadow: pulse ? `0 0 32px ${hex}44, 0 0 8px ${hex}22` : `0 0 16px ${hex}22`,
      position: "relative", flexShrink: 0,
    }}>
      <Icon size={size * 0.42} style={{ color: hex }} strokeWidth={1.5} />
      {pulse && (
        <div style={{
          position: "absolute", inset: -4, border: `1px solid ${hex}44`,
          borderRadius: 6, animation: "ping 2s cubic-bezier(0,0,0.2,1) infinite",
        }} />
      )}
    </div>
  );
}

// ── grade meta ────────────────────────────────────────────────────────────────

const GRADE_META: Record<NonNullable<CommitmentGrade>, { label: string; color: string; Icon: React.ElementType }> = {
  shipped:  { label: "Shipped",  color: "#22c55e", Icon: CheckCircle },
  partial:  { label: "Partial",  color: "#eab308", Icon: Circle },
  missed:   { label: "Missed",   color: "#ef4444", Icon: XCircle },
};

// ── streaming hook ────────────────────────────────────────────────────────────

function useStream() {
  const [text, setText] = useState("");
  const [streaming, setStreaming] = useState(false);

  const run = useCallback(async (agentId: AgentId, message: string, sceneContext?: string) => {
    setStreaming(true);
    setText("");
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId, message, sceneContext }),
    });
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = "", full = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const p = line.slice(6);
        if (p === "[DONE]") continue;
        try { const { text: t } = JSON.parse(p); full += t; setText(full); } catch { /**/ }
      }
    }
    setStreaming(false);
    return full;
  }, []);

  return { text, streaming, run, setText };
}

// ══════════════════════════════════════════════════════════════════════════════
// LEFT PANEL: Story Timeline
// ══════════════════════════════════════════════════════════════════════════════

function TimelinePanel({
  gameState, onClose, onSkipDay, commitments, onToggleCommitment, onGradeCommitment,
}: {
  gameState: GameState;
  onClose: () => void;
  onSkipDay: () => void;
  commitments: { id: string; text: string; done: boolean; grade: CommitmentGrade }[];
  onToggleCommitment: (id: string) => void;
  onGradeCommitment: (id: string, grade: CommitmentGrade) => void;
}) {
  const [expandedActs, setExpandedActs] = useState<Set<number>>(new Set([gameState.currentAct]));
  const [notesText, setNotesText] = useState(() => {
    if (typeof window !== "undefined") return localStorage.getItem("founder-notes") ?? "";
    return "";
  });
  const [showNotes, setShowNotes] = useState(false);

  function toggleAct(actId: number) {
    setExpandedActs(prev => {
      const next = new Set(prev);
      next.has(actId) ? next.delete(actId) : next.add(actId);
      return next;
    });
  }

  function saveNotes(v: string) {
    setNotesText(v);
    localStorage.setItem("founder-notes", v);
  }

  const openCommitments = commitments.filter(c => !c.grade);

  return (
    <div style={{
      width: 220, flexShrink: 0, background: "rgba(6,6,6,0.95)",
      borderRight: "1px solid #111", display: "flex", flexDirection: "column",
      height: "100vh", overflow: "hidden", position: "relative", zIndex: 20,
    }}>
      {/* header */}
      <div style={{
        padding: "14px 16px", borderBottom: "1px solid #111",
        display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Map size={13} style={{ color: "#444" }} />
          <span style={{ fontFamily: "monospace", fontSize: 10, color: "#444", letterSpacing: "0.15em", textTransform: "uppercase" }}>
            Journey
          </span>
        </div>
        <button onClick={onClose} style={{ background: "none", border: "none", color: "#333", cursor: "pointer", padding: 2 }}>
          <X size={13} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", scrollbarWidth: "none" }}>

        {/* commitments */}
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #0e0e0e" }}>
          <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#333", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 8 }}>
            Commitments · {openCommitments.length} open
          </div>
          {commitments.length === 0 && (
            <div style={{ fontSize: 11, color: "#222", fontStyle: "italic" }}>None set yet</div>
          )}
          {commitments.map(c => {
            const gradeMeta = c.grade ? GRADE_META[c.grade] : null;
            return (
              <div key={c.id} style={{ marginBottom: 8 }}>
                <div style={{ display: "flex", gap: 7, alignItems: "flex-start" }}>
                  {gradeMeta ? (
                    <gradeMeta.Icon size={11} style={{ color: gradeMeta.color, marginTop: 2, flexShrink: 0 }} />
                  ) : (
                    <Square size={11} style={{ color: "#ff8c00", marginTop: 2, flexShrink: 0 }} />
                  )}
                  <span style={{ fontSize: 11, color: c.grade === "missed" ? "#555" : "#777", lineHeight: 1.5, textDecoration: c.grade === "missed" ? "line-through" : "none", flex: 1 }}>{c.text}</span>
                </div>
                {!c.grade && (
                  <div style={{ display: "flex", gap: 4, marginTop: 4, marginLeft: 18 }}>
                    {(["shipped", "partial", "missed"] as CommitmentGrade[]).map(g => (
                      <button key={g} onClick={() => onGradeCommitment(c.id, g!)}
                        style={{ fontSize: 9, fontFamily: "JetBrains Mono, monospace", letterSpacing: "0.08em", padding: "2px 6px", borderRadius: 2, border: `1px solid ${GRADE_META[g!].color}44`, color: GRADE_META[g!].color, background: "transparent", cursor: "pointer", opacity: 0.7, textTransform: "uppercase" }}>
                        {g}
                      </button>
                    ))}
                  </div>
                )}
                {c.grade && (
                  <div style={{ marginLeft: 18, marginTop: 2 }}>
                    <span style={{ fontSize: 9, fontFamily: "JetBrains Mono, monospace", color: gradeMeta!.color, opacity: 0.6, textTransform: "uppercase", letterSpacing: "0.1em" }}>{gradeMeta!.label}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* acts */}
        {ACTS.map(act => {
          const scenes = SCENES.filter(s => s.act === act.id).sort((a, b) => a.day - b.day);
          const isCurrentAct = act.id === gameState.currentAct;
          const isPastAct = act.id < gameState.currentAct;
          const isFutureAct = act.id > gameState.currentAct;
          const isExpanded = expandedActs.has(act.id);
          const completedCount = scenes.filter(s => gameState.completedScenes.includes(s.id)).length;

          return (
            <div key={act.id} style={{ borderBottom: "1px solid #0c0c0c" }}>
              <div
                style={{
                  padding: "10px 16px", cursor: "pointer", display: "flex",
                  alignItems: "center", justifyContent: "space-between",
                  background: isCurrentAct ? `${act.accentColor}08` : "transparent",
                  transition: "background 0.2s",
                }}
                onClick={() => !isFutureAct && toggleAct(act.id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {/* act indicator */}
                  <div style={{
                    width: 6, height: 6, borderRadius: "50%",
                    background: isPastAct ? "#22c55e" : isCurrentAct ? act.accentColor : "#1e1e1e",
                    flexShrink: 0,
                    boxShadow: isCurrentAct ? `0 0 8px ${act.accentColor}88` : "none",
                    animation: isCurrentAct ? "pulseDot 2s ease-in-out infinite" : "none",
                  }} />
                  <div>
                    <div style={{
                      fontSize: 11, fontWeight: 600,
                      color: isPastAct ? "#444" : isCurrentAct ? "#fff" : "#222",
                    }}>
                      {act.title}
                    </div>
                    <div style={{ fontFamily: "monospace", fontSize: 9, color: "#2a2a2a", letterSpacing: "0.1em" }}>
                      Wk {act.id}
                      {!isFutureAct && scenes.length > 0 && ` · ${completedCount}/${scenes.length} sessions`}
                    </div>
                  </div>
                </div>
                {!isFutureAct && scenes.length > 0 && (
                  <ChevronDown
                    size={11}
                    style={{
                      color: "#2a2a2a",
                      transform: isExpanded ? "rotate(0deg)" : "rotate(-90deg)",
                      transition: "transform 0.2s",
                    }}
                  />
                )}
              </div>

              {isExpanded && !isFutureAct && (
                <div style={{ paddingLeft: 28, paddingRight: 12, paddingBottom: 8 }}>
                  {scenes.map(scene => {
                    const isCompleted = gameState.completedScenes.includes(scene.id);
                    const isCurrent = scene.act === gameState.currentAct && scene.day === gameState.currentDay;
                    const typeMeta = SCENE_TYPE_META[scene.type] ?? SCENE_TYPE_META.dialogue;
                    const agentMeta = scene.agentId ? AGENT_META[scene.agentId] : null;

                    return (
                      <div key={scene.id} style={{
                        display: "flex", alignItems: "flex-start", gap: 8,
                        padding: "5px 0", opacity: !isCompleted && !isCurrent ? 0.4 : 1,
                      }}>
                        {/* day line */}
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 12, paddingTop: 4 }}>
                          <div style={{
                            width: 8, height: 8, borderRadius: "50%",
                            background: isCompleted ? "#22c55e" : isCurrent ? act.accentColor : "#1a1a1a",
                            border: `1px solid ${isCompleted ? "#22c55e44" : isCurrent ? act.accentColor + "88" : "#1e1e1e"}`,
                            flexShrink: 0,
                            animation: isCurrent ? "pulseDot 2s ease-in-out infinite" : "none",
                          }} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 11, color: isCurrent ? "#fff" : isCompleted ? "#555" : "#333", lineHeight: 1.3 }}>
                            {scene.title}
                          </div>
                          <div style={{ display: "flex", gap: 4, marginTop: 3, flexWrap: "wrap" }}>
                            <span style={{
                              fontFamily: "monospace", fontSize: 8, letterSpacing: "0.1em",
                              color: typeMeta.color, opacity: 0.7,
                            }}>
                              {typeMeta.label}
                            </span>
                            {agentMeta && (
                              <span style={{ fontFamily: "monospace", fontSize: 8, color: agentMeta.hex, opacity: 0.6 }}>
                                {AGENT_META[scene.agentId!].abbr}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* scene memory log */}
        {gameState.sceneMemory.length > 0 && (
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #0c0c0c" }}>
            <div style={{ fontFamily: "monospace", fontSize: 9, color: "#333", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 8 }}>
              Scene Log
            </div>
            {[...gameState.sceneMemory].reverse().slice(0, 5).map((m, i) => (
              <div key={i} style={{ marginBottom: 8, paddingBottom: 8, borderBottom: i < 4 ? "1px solid #0c0c0c" : "none" }}>
                <div style={{ fontFamily: "monospace", fontSize: 8, color: "#2a2a2a", marginBottom: 3 }}>{m.sceneId}</div>
                <div style={{ fontSize: 11, color: "#444", lineHeight: 1.5 }}>{m.summary}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* footer: notes + skip */}
      <div style={{ borderTop: "1px solid #111", flexShrink: 0 }}>
        <button
          onClick={() => setShowNotes(v => !v)}
          style={{
            width: "100%", padding: "10px 16px", background: "transparent",
            border: "none", borderBottom: "1px solid #0e0e0e", color: "#333",
            fontFamily: "monospace", fontSize: 10, letterSpacing: "0.12em",
            textTransform: "uppercase", cursor: "pointer", display: "flex",
            alignItems: "center", gap: 7, textAlign: "left",
          }}
        >
          <FileText size={11} /> Founder Notes
        </button>
        {showNotes && (
          <textarea
            style={{
              width: "100%", background: "#080808", border: "none", borderBottom: "1px solid #0e0e0e",
              color: "#666", fontSize: 11, fontFamily: "monospace", padding: "10px 16px",
              resize: "none", outline: "none", lineHeight: 1.7, boxSizing: "border-box",
            }}
            rows={5}
            placeholder="Private notes. Only you can see these."
            value={notesText}
            onChange={e => saveNotes(e.target.value)}
          />
        )}
        <button
          onClick={onSkipDay}
          style={{
            width: "100%", padding: "9px 16px", background: "transparent",
            border: "none", color: "#2a2a2a", fontFamily: "monospace", fontSize: 10,
            letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer",
            display: "flex", alignItems: "center", gap: 7, textAlign: "left",
            transition: "color 0.2s",
          }}
          onMouseEnter={e => (e.currentTarget.style.color = "#f97316")}
          onMouseLeave={e => (e.currentTarget.style.color = "#2a2a2a")}
        >
          <SkipForward size={11} /> Skip This Day
        </button>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// RIGHT PANEL: Agent Feelings
// ══════════════════════════════════════════════════════════════════════════════

function FeelingsPanel({ gameState, onClose, onFreePlay }: {
  gameState: GameState;
  onClose: () => void;
  onFreePlay: (id: AgentId) => void;
}) {
  const agentIds: AgentId[] = ["investor", "operator", "batch-partner"];

  return (
    <div style={{
      width: 230, flexShrink: 0, background: "rgba(6,6,6,0.95)",
      borderLeft: "1px solid #111", display: "flex", flexDirection: "column",
      height: "100vh", overflow: "hidden", position: "relative", zIndex: 20,
    }}>
      <div style={{
        padding: "14px 16px", borderBottom: "1px solid #111",
        display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Brain size={13} style={{ color: "#444" }} />
          <span style={{ fontFamily: "monospace", fontSize: 10, color: "#444", letterSpacing: "0.15em", textTransform: "uppercase" }}>
            Partner State
          </span>
        </div>
        <button onClick={onClose} style={{ background: "none", border: "none", color: "#333", cursor: "pointer", padding: 2 }}>
          <X size={13} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", scrollbarWidth: "none", padding: "8px 0" }}>
        {agentIds.map(id => {
          const mood = deriveAgentMood(id, gameState.trust[id], gameState.sceneMemory);
          const { hex, bg, border, Icon, shortName } = { ...AGENT_META[id], Icon: AGENT_META[id].Icon };
          const MoodIcon = mood.icon;
          const trust = gameState.trust[id];

          return (
            <div key={id} style={{
              margin: "8px 12px",
              background: "rgba(255,255,255,0.02)", border: "1px solid #111",
              borderRadius: 6, overflow: "hidden",
            }}>
              {/* agent header */}
              <div style={{ padding: "10px 12px", background: bg, borderBottom: "1px solid #111" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{
                      width: 28, height: 28, background: bg, border: `1px solid ${border}`,
                      borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <Icon size={14} style={{ color: hex }} strokeWidth={1.5} />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#ccc" }}>{shortName}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => onFreePlay(id)}
                    title="Open 1-on-1"
                    style={{
                      width: 24, height: 24, background: "transparent",
                      border: "1px solid #1e1e1e", borderRadius: 4, cursor: "pointer",
                      display: "flex", alignItems: "center", justifyContent: "center", color: "#2a2a2a",
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = "#888"; (e.currentTarget as HTMLElement).style.borderColor = "#444"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = "#2a2a2a"; (e.currentTarget as HTMLElement).style.borderColor = "#1e1e1e"; }}
                  >
                    <Phone size={10} />
                  </button>
                </div>

                {/* mood row */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                  <MoodIcon size={11} style={{ color: mood.color }} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: mood.color }}>{mood.label}</span>
                </div>
                <div style={{ fontSize: 11, color: "#555", lineHeight: 1.5, marginBottom: 8 }}>{mood.note}</div>

                {/* trust bar */}
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ flex: 1, height: 3, background: "#111", borderRadius: 2, overflow: "hidden" }}>
                    <div style={{
                      height: "100%", width: `${trust}%`,
                      background: trust < 40 ? "#ef4444" : trust < 65 ? hex : "#22c55e",
                      borderRadius: 2, transition: "width 1s",
                    }} />
                  </div>
                  <span style={{ fontFamily: "monospace", fontSize: 9, color: "#333", minWidth: 24, textAlign: "right" }}>
                    {trust}
                  </span>
                </div>
              </div>

              {/* positives */}
              {mood.positives.length > 0 && (
                <div style={{ padding: "8px 12px", borderBottom: mood.concerns.length > 0 ? "1px solid #0e0e0e" : "none" }}>
                  {mood.positives.map((p, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 6, marginBottom: 3 }}>
                      <span style={{ color: "#22c55e", fontSize: 10, marginTop: 1, flexShrink: 0 }}>+</span>
                      <span style={{ fontSize: 11, color: "#555", lineHeight: 1.4 }}>{p}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* concerns */}
              {mood.concerns.length > 0 && (
                <div style={{ padding: "8px 12px" }}>
                  {mood.concerns.map((c, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 6, marginBottom: 3 }}>
                      <span style={{ color: "#ef4444", fontSize: 10, marginTop: 1, flexShrink: 0 }}>−</span>
                      <span style={{ fontSize: 11, color: "#555", lineHeight: 1.4 }}>{c}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {/* program progress */}
        <div style={{ margin: "8px 12px", padding: "10px 12px", background: "rgba(255,255,255,0.02)", border: "1px solid #111", borderRadius: 6 }}>
          <div style={{ fontFamily: "monospace", fontSize: 9, color: "#333", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 8 }}>
            Week {gameState.currentAct} of 7
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {ACTS.map(act => {
              const scenes = SCENES.filter(s => s.act === act.id);
              const completed = scenes.filter(s => gameState.completedScenes.includes(s.id)).length;
              const isCurrent = act.id === gameState.currentAct;
              const isPast = act.id < gameState.currentAct;
              return (
                <div key={act.id} title={`Week ${act.id}: ${act.title}`} style={{
                  flex: 1, height: 4, borderRadius: 2,
                  background: isPast ? "#22c55e44" : isCurrent ? act.accentColor + "88" : "#111",
                  position: "relative", overflow: "hidden",
                }}>
                  {isCurrent && scenes.length > 0 && (
                    <div style={{
                      position: "absolute", left: 0, top: 0, bottom: 0,
                      width: `${(completed / scenes.length) * 100}%`,
                      background: act.accentColor,
                    }} />
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ fontFamily: "monospace", fontSize: 9, color: "#333", marginTop: 6 }}>
            {gameState.completedScenes.length} sessions complete · simulated timeline
          </div>
        </div>

        {/* cohort feed */}
        <div style={{ margin: "8px 12px 12px", flexShrink: 0 }}>
          <div style={{ fontFamily: "monospace", fontSize: 9, color: "#222", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
            <Users size={10} style={{ color: "#222" }} />
            Cohort · Batch 001
          </div>
          {getCohortEvents(gameState.currentAct, gameState.cohortSeed ?? 42).map((e, i) => (
            <div key={i} style={{ marginBottom: 8, padding: "8px 10px", background: "rgba(255,255,255,0.015)", border: "1px solid #0d0d0d", borderRadius: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 3 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: "#555" }}>{e.founder.name}</span>
                <span style={{ fontFamily: "monospace", fontSize: 8, color: "#2a2a2a" }}>{e.weeksAgo === 0 ? "this week" : "last week"}</span>
              </div>
              <div style={{ fontSize: 11, color: "#333", lineHeight: 1.5 }}>
                <span style={{ color: "#444" }}>{e.founder.startup}</span> {e.event}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// RESTART CONFIRM DIALOG
// ══════════════════════════════════════════════════════════════════════════════

function RestartDialog({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 200,
      display: "flex", alignItems: "center", justifyContent: "center",
      backdropFilter: "blur(4px)",
    }}>
      <div style={{
        background: "#0a0a0a", border: "1px solid #1e1e1e", borderRadius: 6,
        padding: "32px 36px", maxWidth: 360, textAlign: "center",
      }}>
        <RotateCcw size={24} style={{ color: "#333", marginBottom: 16 }} />
        <h3 style={{ color: "#fff", margin: "0 0 8px", fontSize: 18, fontWeight: 700 }}>New Game?</h3>
        <p style={{ color: "#555", fontSize: 13, lineHeight: 1.7, margin: "0 0 24px" }}>
          This will erase your entire program — all scenes, commitments, metrics, agent history, and trust scores. This cannot be undone.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <button
            onClick={onCancel}
            style={{
              padding: "10px 24px", background: "transparent", border: "1px solid #1e1e1e",
              color: "#555", borderRadius: 4, cursor: "pointer", fontSize: 13, fontFamily: "inherit",
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            style={{
              padding: "10px 24px", background: "#ef444414", border: "1px solid #ef444444",
              color: "#ef4444", borderRadius: 4, cursor: "pointer", fontSize: 13, fontFamily: "inherit",
              fontWeight: 600,
            }}
          >
            Reset Everything
          </button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SPLASH SCREEN
// ══════════════════════════════════════════════════════════════════════════════

const ONBOARDING_STEPS = [
  { agent: null as AgentId | null, heading: "You've been accepted.", body: "The Accelerator is a 12-week program designed to push your startup from idea to investment-ready.\n\nThree partners will work with you. They are not here to encourage you. They are here to make you better.", cta: "Meet your partners" },
  { agent: "investor" as AgentId, heading: "Investor Partner", body: "Market size. Demand evidence. Defensibility. Fundraise readiness.\n\nI've seen 1,000 startups. Most of them failed because founders confused interest with demand. I'll push you until you can prove people actually want what you're building.", cta: "Next" },
  { agent: "operator" as AgentId, heading: "Operator Partner", body: "Execution. Metrics. Product-market fit.\n\nI don't care what you're planning to build. I care what users can do right now. Every session ends with one concrete action. No exceptions.", cta: "Next" },
  { agent: "batch-partner" as AgentId, heading: "Batch Partner", body: "Accountability. Commitments. That's it.\n\nI'm not a coach. I'm not here to motivate you. I open every week by asking if you did what you said you'd do. I write your commitments. I hold you to them.", cta: "Next" },
  { agent: null, heading: "One last thing.", body: "Tell us what you're building. This context is shared with all three partners. Be honest — they'll find the gaps.", cta: "Enter the program" },
];

function SplashScreen({ onStart }: { onStart: () => void }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => { setTimeout(() => setVisible(true), 100); }, []);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#030303", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", transition: "opacity 0.8s", opacity: visible ? 1 : 0 }}>
      <div style={{ position: "absolute", inset: 0, opacity: 0.04, backgroundImage: "linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)", backgroundSize: "40px 40px" }} />
      <div style={{ display: "flex", gap: 24, marginBottom: 48, position: "relative" }}>
        {(["investor", "operator", "batch-partner"] as AgentId[]).map((id, i) => (
          <div key={id} style={{ opacity: 0, animation: `fadeUp 0.6s ${0.3 + i * 0.15}s forwards` }}>
            <AgentPortrait agentId={id} size={48} />
          </div>
        ))}
      </div>
      <div style={{ textAlign: "center", position: "relative" }}>
        <div style={{ fontFamily: "monospace", fontSize: 11, letterSpacing: "0.3em", color: "#333", textTransform: "uppercase", marginBottom: 16, opacity: 0, animation: "fadeUp 0.6s 0.7s forwards" }}>Batch 001</div>
        <h1 style={{ fontSize: 52, fontWeight: 900, color: "#fff", margin: 0, letterSpacing: "-0.03em", lineHeight: 1, opacity: 0, animation: "fadeUp 0.6s 0.9s forwards" }}>The Accelerator</h1>
        <p style={{ marginTop: 16, color: "#555", fontSize: 13, fontFamily: "JetBrains Mono, monospace", opacity: 0, animation: "fadeUp 0.6s 1.1s forwards" }}>12 weeks. 3 partners. One shot.</p>
      </div>
      <button onClick={onStart} style={{ marginTop: 64, padding: "14px 40px", background: "transparent", border: "1px solid #2a2a2a", color: "#666", fontFamily: "monospace", fontSize: 12, letterSpacing: "0.2em", textTransform: "uppercase", cursor: "pointer", transition: "all 0.2s", opacity: 0, animation: "fadeUp 0.6s 1.4s forwards", borderRadius: 2 }}
        onMouseEnter={e => { (e.target as HTMLElement).style.borderColor = "#fff"; (e.target as HTMLElement).style.color = "#fff"; }}
        onMouseLeave={e => { (e.target as HTMLElement).style.borderColor = "#2a2a2a"; (e.target as HTMLElement).style.color = "#666"; }}>
        Begin
      </button>
    </div>
  );
}

function OnboardingScreen({ step, onNext, onContextSave }: { step: number; onNext: () => void; onContextSave: (ctx: string) => void }) {
  const [visible, setVisible] = useState(false);
  const [context, setContext] = useState("");
  useEffect(() => { setVisible(false); const t = setTimeout(() => setVisible(true), 80); return () => clearTimeout(t); }, [step]);
  const s = ONBOARDING_STEPS[step] ?? ONBOARDING_STEPS[0];
  const isLast = step === ONBOARDING_STEPS.length - 1;
  function handleNext() { if (isLast && context.trim()) onContextSave(context.trim()); onNext(); }
  return (
    <div style={{ position: "fixed", inset: 0, background: "#060606", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", inset: 0, opacity: 0.03, backgroundImage: "linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)", backgroundSize: "40px 40px" }} />
      <div style={{ position: "absolute", top: 32, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 6 }}>
        {ONBOARDING_STEPS.map((_, i) => (<div key={i} style={{ width: i === step ? 20 : 6, height: 6, borderRadius: 3, background: i === step ? "#fff" : "#222", transition: "all 0.3s" }} />))}
      </div>
      <div style={{ maxWidth: 560, width: "90%", transition: "opacity 0.4s, transform 0.4s", opacity: visible ? 1 : 0, transform: visible ? "translateY(0)" : "translateY(16px)" }}>
        {s.agent && (<div style={{ display: "flex", justifyContent: "center", marginBottom: 32 }}><AgentPortrait agentId={s.agent} size={72} pulse /></div>)}
        <h2 style={{ fontSize: 28, fontWeight: 800, color: "#fff", marginBottom: 20, lineHeight: 1.2, letterSpacing: "-0.02em" }}>{s.heading}</h2>
        {s.agent && (<div style={{ marginBottom: 8 }}><span style={{ fontFamily: "monospace", fontSize: 10, letterSpacing: "0.2em", color: AGENT_META[s.agent].hex, textTransform: "uppercase" }}>{AGENTS[s.agent].name}</span></div>)}
        <p style={{ color: "#888", lineHeight: 1.85, fontSize: 16, whiteSpace: "pre-line", marginBottom: 32 }}>{s.body}</p>
        {isLast && (<textarea autoFocus style={{ width: "100%", background: "#0e0e0e", border: "1px solid #1e1e1e", borderRadius: 4, padding: "12px 16px", color: "#ccc", fontSize: 15, fontFamily: "Inter, sans-serif", resize: "none", outline: "none", marginBottom: 16, lineHeight: 1.7, boxSizing: "border-box" }} rows={5} placeholder="What are you building? Who is it for? What stage are you at?" value={context} onChange={e => setContext(e.target.value)} />)}
        <button onClick={handleNext} disabled={isLast && !context.trim()} style={{ display: "flex", alignItems: "center", gap: 8, background: "transparent", border: "1px solid #2a2a2a", color: "#888", fontFamily: "monospace", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", cursor: isLast && !context.trim() ? "not-allowed" : "pointer", padding: "12px 24px", borderRadius: 2, transition: "all 0.2s", opacity: isLast && !context.trim() ? 0.3 : 1 }}
          onMouseEnter={e => { if (!(isLast && !context.trim())) { (e.currentTarget as HTMLElement).style.borderColor = "#fff"; (e.currentTarget as HTMLElement).style.color = "#fff"; } }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "#2a2a2a"; (e.currentTarget as HTMLElement).style.color = "#888"; }}>
          {s.cta} <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SCENE VIEW
// ══════════════════════════════════════════════════════════════════════════════

interface Message { role: "agent" | "user"; content: string }

function SceneView({ scene, gameState, onComplete, onOpenFreePlay }: {
  scene: SceneDef; gameState: GameState;
  onComplete: (summary: string) => void; onOpenFreePlay: (agentId: AgentId) => void;
}) {
  const act = getAct(scene.act);
  const agentId = scene.agentId!;
  const { hex, border } = AGENT_META[agentId];
  const agent = AGENTS[agentId];
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sceneStarted, setSceneStarted] = useState(false);
  const [canComplete, setCanComplete] = useState(false);
  const [visible, setVisible] = useState(false);
  const { text: streamText, streaming, run } = useStream();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setTimeout(() => setVisible(true), 100); }, [scene.id]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, streamText]);
  useEffect(() => { if (messages.filter(m => m.role === "user").length >= 1) setCanComplete(true); }, [messages]);

  async function startScene() {
    setSceneStarted(true);
    const moodNote = gameState.founderMood
      ? `\n\nFOUNDER MOOD TODAY: The founder checked in as "${gameState.founderMood}" before this session. Let this subtly colour your opening — don't name it explicitly, but let it inform your tone and what you push on.`
      : "";
    const full = await run(agentId, SESSION_TRIGGER, scene.triggerContext + moodNote);
    setMessages([{ role: "agent", content: full }]);
  }
  async function sendReply() {
    if (!input.trim() || streaming) return;
    const userMsg = input.trim(); setInput("");
    setMessages(prev => [...prev, { role: "user", content: userMsg }]);
    const full = await run(agentId, userMsg, scene.triggerContext);
    setMessages(prev => [...prev, { role: "agent", content: full }]);
  }
  function completeScene() {
    const summary = `Act ${scene.act} Day ${scene.day} "${scene.title}": ` +
      (messages.filter(m => m.role === "user").map(m => m.content.slice(0, 60)).join("; ") || "no response");
    onComplete(summary);
  }

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", background: act.bgGradient, transition: "opacity 0.6s", opacity: visible ? 1 : 0, minWidth: 0, position: "relative" }}>
      <div style={{ position: "absolute", inset: 0, opacity: 0.025, backgroundImage: "linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)", backgroundSize: "32px 32px", pointerEvents: "none" }} />

      {/* scene content */}
      {!sceneStarted ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 40px", position: "relative", zIndex: 1 }}>
          <div style={{ maxWidth: 480, textAlign: "center" }}>
            <AgentPortrait agentId={agentId} size={72} pulse />
            <div style={{ height: 24 }} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 8 }}>
              <span style={{ fontFamily: "monospace", fontSize: 10, color: hex, letterSpacing: "0.2em", textTransform: "uppercase" }}>{agent.name}</span>
              <span style={{ fontFamily: "monospace", fontSize: 8, letterSpacing: "0.1em", color: SCENE_TYPE_META[scene.type]?.color ?? "#666", padding: "2px 6px", border: `1px solid ${SCENE_TYPE_META[scene.type]?.color ?? "#666"}33`, borderRadius: 2 }}>
                {SCENE_TYPE_META[scene.type]?.label}
              </span>
              <span style={{ fontFamily: "monospace", fontSize: 8, color: "#2a2a2a", letterSpacing: "0.1em" }}>
                WK {scene.act}
              </span>
            </div>
            <div style={{ color: "#999", fontSize: 15, lineHeight: 1.8, marginBottom: 24 }}>{scene.missionBrief}</div>
            <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid #1a1a1a", borderRadius: 4, padding: "8px 14px", marginBottom: 24, display: "inline-block" }}>
              <span style={{ fontFamily: "monospace", fontSize: 10, color: "#333" }}>{scene.completionCue}</span>
            </div>
            <div>
              <button onClick={startScene} style={{ padding: "12px 32px", background: `${hex}14`, border: `1px solid ${border}`, borderRadius: 2, color: hex, fontFamily: "monospace", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", cursor: "pointer", boxShadow: `0 0 24px ${hex}1a` }}>
                Enter Scene
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div style={{ flex: 1, overflowY: "auto", padding: "24px 0", scrollbarWidth: "thin", scrollbarColor: "#1e1e1e transparent", position: "relative", zIndex: 1 }}>
            <div style={{ maxWidth: 680, margin: "0 auto", padding: "0 24px", display: "flex", flexDirection: "column", gap: 16 }}>
              {messages.map((m, i) => (
                <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start", justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
                  {m.role === "agent" && <AgentPortrait agentId={agentId} size={36} />}
                  <div style={{ maxWidth: "76%" }}>
                    {m.role === "agent" && (<div style={{ fontFamily: "monospace", fontSize: 9, color: hex, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 5 }}>{agent.name}</div>)}
                    <div style={{ background: m.role === "agent" ? AGENT_META[agentId].bg : "rgba(255,255,255,0.04)", border: `1px solid ${m.role === "agent" ? border : "#1a1a1a"}`, borderRadius: m.role === "agent" ? "4px 12px 12px 12px" : "12px 4px 12px 12px", padding: "12px 16px", position: "relative", overflow: "hidden" }}>
                      {m.role === "agent" && (<div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1, background: `linear-gradient(90deg, ${hex}88, transparent)` }} />)}
                      <p style={{ color: "#d4d4d4", fontSize: 15, lineHeight: 1.8, margin: 0, whiteSpace: "pre-wrap" }}>{m.content}</p>
                    </div>
                  </div>
                </div>
              ))}
              {streaming && (
                <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <AgentPortrait agentId={agentId} size={36} pulse />
                  <div style={{ maxWidth: "76%" }}>
                    <div style={{ fontFamily: "monospace", fontSize: 9, color: hex, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 5 }}>{agent.name}</div>
                    <div style={{ background: AGENT_META[agentId].bg, border: `1px solid ${border}`, borderRadius: "4px 12px 12px 12px", padding: "12px 16px", position: "relative", overflow: "hidden" }}>
                      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1, background: `linear-gradient(90deg, ${hex}88, transparent)` }} />
                      {streamText ? (<p style={{ color: "#d4d4d4", fontSize: 15, lineHeight: 1.8, margin: 0, whiteSpace: "pre-wrap" }}>{streamText}<span style={{ display: "inline-block", width: 2, height: 14, background: hex, marginLeft: 2, verticalAlign: "middle", animation: "blink 1s step-end infinite" }} /></p>) : (<div style={{ display: "flex", gap: 5, padding: "4px 0" }}>{[0,150,300].map(d => (<div key={d} style={{ width: 6, height: 6, borderRadius: "50%", background: hex, animation: `bounce 1.4s ${d}ms ease-in-out infinite` }} />))}</div>)}
                    </div>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          </div>
          <div style={{ borderTop: "1px solid #111", padding: "14px 24px", flexShrink: 0, background: "rgba(6,6,6,0.85)", backdropFilter: "blur(8px)", position: "relative", zIndex: 1 }}>
            <div style={{ maxWidth: 680, margin: "0 auto", display: "flex", gap: 10, alignItems: "flex-end" }}>
              <textarea style={{ flex: 1, background: "#0a0a0a", border: "1px solid #1c1c1c", borderRadius: 4, padding: "10px 14px", color: "#d4d4d4", fontSize: 15, fontFamily: "Inter, sans-serif", resize: "none", outline: "none", lineHeight: 1.6, minHeight: 48, maxHeight: 110 }} placeholder="Your response..." rows={2} value={input} onChange={e => setInput(e.target.value)}
                onFocus={e => { e.target.style.borderColor = border; }} onBlur={e => { e.target.style.borderColor = "#1c1c1c"; }}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendReply(); } }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <button onClick={sendReply} disabled={streaming || !input.trim()} style={{ width: 40, height: 40, background: input.trim() && !streaming ? `${hex}18` : "transparent", border: `1px solid ${input.trim() && !streaming ? border : "#1a1a1a"}`, borderRadius: 4, cursor: input.trim() && !streaming ? "pointer" : "not-allowed", display: "flex", alignItems: "center", justifyContent: "center", color: input.trim() && !streaming ? hex : "#333", transition: "all 0.2s" }}>
                  <Send size={14} strokeWidth={1.5} />
                </button>
                {canComplete && !streaming && (
                  <button onClick={completeScene} title="Complete scene" style={{ width: 40, height: 40, background: "transparent", border: "1px solid #1e1e1e", borderRadius: 4, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#444", fontSize: 9, fontFamily: "monospace", letterSpacing: "0.08em", textTransform: "uppercase", transition: "all 0.2s" }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = "#444"; (e.currentTarget as HTMLElement).style.color = "#aaa"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "#1e1e1e"; (e.currentTarget as HTMLElement).style.color = "#444"; }}>
                    End
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// ACT TRANSITION
// ══════════════════════════════════════════════════════════════════════════════

function ActTransition({ act, onContinue }: { act: typeof ACTS[0]; onContinue: () => void }) {
  const [phase, setPhase] = useState<"in" | "hold">("in");
  useEffect(() => { const t = setTimeout(() => setPhase("hold"), 800); return () => clearTimeout(t); }, []);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#030303", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", transition: "opacity 0.8s", opacity: phase === "in" ? 0 : 1, zIndex: 50 }}>
      <div style={{ textAlign: "center", maxWidth: 480, padding: "0 32px" }}>
        <div style={{ fontFamily: "monospace", fontSize: 11, color: "#333", letterSpacing: "0.3em", textTransform: "uppercase", marginBottom: 20, opacity: phase === "hold" ? 1 : 0, transition: "opacity 0.6s 0.2s" }}>Act {act.id} · {act.weeks}</div>
        <h2 style={{ fontSize: 42, fontWeight: 900, color: act.accentColor, marginBottom: 24, letterSpacing: "-0.02em", opacity: phase === "hold" ? 1 : 0, transition: "opacity 0.6s 0.4s" }}>{act.title}</h2>
        <p style={{ color: "#666", fontSize: 16, lineHeight: 1.9, whiteSpace: "pre-line", fontStyle: "italic", marginBottom: 48, opacity: phase === "hold" ? 1 : 0, transition: "opacity 0.6s 0.6s" }}>{act.narrative}</p>
        <button onClick={onContinue} style={{ background: "transparent", border: `1px solid ${act.accentColor}44`, color: act.accentColor, fontFamily: "monospace", fontSize: 11, letterSpacing: "0.2em", textTransform: "uppercase", padding: "12px 28px", borderRadius: 2, cursor: "pointer", opacity: phase === "hold" ? 1 : 0, transition: "opacity 0.6s 0.8s" }}>
          {act.subtitle} →
        </button>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// FREE PLAY OVERLAY
// ══════════════════════════════════════════════════════════════════════════════

function FreePlayOverlay({ initialAgent, onClose }: { initialAgent: AgentId; onClose: () => void }) {
  const [selectedAgent, setSelectedAgent] = useState<AgentId>(initialAgent);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const { text: streamText, streaming, run } = useStream();
  const bottomRef = useRef<HTMLDivElement>(null);
  const { hex, border } = AGENT_META[selectedAgent];

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, streamText]);

  async function send() {
    if (!input.trim() || streaming) return;
    const msg = input.trim(); setInput("");
    setMessages(prev => [...prev, { role: "user", content: msg }]);
    const full = await run(selectedAgent, msg);
    setMessages(prev => [...prev, { role: "agent", content: full }]);
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 100, display: "flex", alignItems: "flex-end", justifyContent: "center", backdropFilter: "blur(4px)" }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ width: "100%", maxWidth: 680, height: "75vh", background: "#0a0a0a", border: "1px solid #1a1a1a", borderBottom: "none", borderRadius: "8px 8px 0 0", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: "1px solid #141414", flexShrink: 0 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {(Object.keys(AGENT_META) as AgentId[]).map(id => {
              const { hex: h, border: b } = AGENT_META[id];
              const active = id === selectedAgent;
              return (<button key={id} onClick={() => { setSelectedAgent(id); setMessages([]); }} style={{ display: "flex", alignItems: "center", gap: 7, padding: "6px 12px", borderRadius: 4, cursor: "pointer", background: active ? `${h}12` : "transparent", border: `1px solid ${active ? b : "transparent"}`, color: active ? h : "#444", fontFamily: "monospace", fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase", transition: "all 0.2s" }}>
                {AGENT_META[id].shortName}
              </button>);
            })}
          </div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", color: "#444", cursor: "pointer", display: "flex" }}><X size={16} /></button>
        </div>
        {messages.length === 0 && (<div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><div style={{ textAlign: "center" }}><AgentPortrait agentId={selectedAgent} size={48} /><div style={{ marginTop: 14, fontFamily: "monospace", fontSize: 10, color: "#2a2a2a" }}>1-on-1 · Outside program structure</div></div></div>)}
        {messages.length > 0 && (<div style={{ flex: 1, overflowY: "auto", padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
          {messages.map((m, i) => (<div key={i} style={{ display: "flex", gap: 10, justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
            {m.role === "agent" && <AgentPortrait agentId={selectedAgent} size={30} />}
            <div style={{ maxWidth: "76%", background: m.role === "agent" ? AGENT_META[selectedAgent].bg : "rgba(255,255,255,0.04)", border: `1px solid ${m.role === "agent" ? border : "#1a1a1a"}`, borderRadius: 8, padding: "10px 14px" }}>
              <p style={{ color: "#d4d4d4", fontSize: 15, lineHeight: 1.8, margin: 0, whiteSpace: "pre-wrap" }}>{m.content}</p>
            </div>
          </div>))}
          {streaming && (<div style={{ display: "flex", gap: 10 }}><AgentPortrait agentId={selectedAgent} size={30} pulse /><div style={{ background: AGENT_META[selectedAgent].bg, border: `1px solid ${border}`, borderRadius: 8, padding: "10px 14px" }}><p style={{ color: "#d4d4d4", fontSize: 15, lineHeight: 1.8, margin: 0, whiteSpace: "pre-wrap" }}>{streamText || "..."}<span style={{ display: "inline-block", width: 2, height: 14, background: hex, marginLeft: 2, verticalAlign: "middle", animation: "blink 1s step-end infinite" }} /></p></div></div>)}
          <div ref={bottomRef} />
        </div>)}
        <div style={{ padding: "12px 20px", borderTop: "1px solid #141414", flexShrink: 0, display: "flex", gap: 8 }}>
          <input style={{ flex: 1, background: "#0e0e0e", border: "1px solid #1c1c1c", borderRadius: 4, padding: "10px 14px", color: "#d4d4d4", fontSize: 15, fontFamily: "Inter, sans-serif", outline: "none" }} placeholder="Ask anything..." value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") send(); }} onFocus={e => { e.target.style.borderColor = border; }} onBlur={e => { e.target.style.borderColor = "#1c1c1c"; }} autoFocus />
          <button onClick={send} disabled={streaming || !input.trim()} style={{ width: 40, height: 40, background: "transparent", border: `1px solid ${input.trim() ? border : "#1a1a1a"}`, borderRadius: 4, cursor: "pointer", color: input.trim() ? hex : "#333", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.2s" }}><Send size={14} strokeWidth={1.5} /></button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// COHORT SIMULATION DATA
// ══════════════════════════════════════════════════════════════════════════════

const COHORT_FOUNDERS = [
  { name: "Priya M.", startup: "Kora", idea: "AI nutrition coach" },
  { name: "Marcus T.", startup: "Verlo", idea: "B2B sales tooling" },
  { name: "Sarah K.", startup: "Delphi", idea: "legal document AI" },
  { name: "James O.", startup: "Flint", idea: "dev observability" },
  { name: "Anika R.", startup: "Bloom", idea: "SMB hiring platform" },
  { name: "Tom B.", startup: "Latch", idea: "enterprise auth" },
  { name: "Yuki N.", startup: "Canopy", idea: "climate data API" },
  { name: "Dele A.", startup: "Stride", idea: "freight logistics" },
  { name: "Clara V.", startup: "Mesh", idea: "design-to-code" },
  { name: "Rohan S.", startup: "Archon", idea: "AI research assistant" },
  { name: "Nadia L.", startup: "Tempo", idea: "async team comms" },
  { name: "Chris W.", startup: "Foundry", idea: "no-code ML pipelines" },
];

const COHORT_EVENTS_BY_WEEK = [
  // week 1
  ["just shipped their first landing page", "got their first customer call booked", "set their Week 1 commitment"],
  // week 2
  ["shipped a working prototype", "landed 3 customer interviews", "missed their Week 1 goal but reset"],
  // week 3
  ["hit 50 waitlist signups", "got their first paying user", "pivoted after user feedback — starting over"],
  // week 4
  ["crossed $1k MRR", "found product-market fit signal", "lost their co-founder. Still pushing."],
  // week 5
  ["shipped 5 features this week", "got a YC interview invite", "dropped out of the batch"],
  // week 6
  ["reached 200 active users", "closed their first enterprise deal", "is 2 weeks behind on shipping"],
  // week 7+
  ["raised a pre-seed", "hit 10% week-over-week growth", "is preparing their Demo Day pitch"],
];

function getCohortEvents(week: number, seed: number): { founder: (typeof COHORT_FOUNDERS)[0]; event: string; weeksAgo: number }[] {
  const events: { founder: (typeof COHORT_FOUNDERS)[0]; event: string; weeksAgo: number }[] = [];
  const weekIdx = Math.min(week - 1, COHORT_EVENTS_BY_WEEK.length - 1);
  // Generate 4 events deterministically from seed + week
  for (let i = 0; i < 4; i++) {
    const founderIdx = (seed + week * 3 + i * 7) % COHORT_FOUNDERS.length;
    const eventIdx = (seed + i * 5 + week) % COHORT_EVENTS_BY_WEEK[weekIdx].length;
    const weeksAgo = i === 0 ? 0 : (seed + i) % 2 === 0 ? 0 : 1;
    events.push({ founder: COHORT_FOUNDERS[founderIdx], event: COHORT_EVENTS_BY_WEEK[weekIdx][eventIdx], weeksAgo });
  }
  return events;
}

// ══════════════════════════════════════════════════════════════════════════════
// FOUNDER MOOD PICKER
// ══════════════════════════════════════════════════════════════════════════════

const MOOD_OPTIONS = [
  { value: "energized" as const, label: "Energized", emoji: "⚡", color: "#22c55e", note: "Partners will match your momentum." },
  { value: "stuck" as const,     label: "Stuck",     emoji: "🧱", color: "#eab308", note: "Expect harder questions today." },
  { value: "burned-out" as const, label: "Burned out", emoji: "🪫", color: "#ef4444", note: "They'll notice. They'll ask why." },
];

function MoodPicker({ scene, onSelect }: { scene: { title: string; agentId: string | null }; onSelect: (mood: "energized" | "stuck" | "burned-out") => void }) {
  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 32 }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#333", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 12 }}>Before you begin</div>
        <div style={{ fontSize: 22, fontWeight: 700, color: "#fff", letterSpacing: "-0.02em" }}>How are you showing up today?</div>
        <div style={{ fontSize: 14, color: "#555", marginTop: 8 }}>{scene.title}</div>
      </div>
      <div style={{ display: "flex", gap: 12 }}>
        {MOOD_OPTIONS.map(m => (
          <button key={m.value} onClick={() => onSelect(m.value)}
            style={{ width: 140, padding: "20px 16px", background: "rgba(255,255,255,0.02)", border: `1px solid #1e1e1e`, borderRadius: 6, cursor: "pointer", textAlign: "center", transition: "all 0.2s", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = m.color + "88"; (e.currentTarget as HTMLElement).style.background = m.color + "0a"; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "#1e1e1e"; (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.02)"; }}>
            <span style={{ fontSize: 28 }}>{m.emoji}</span>
            <span style={{ fontSize: 13, fontWeight: 600, color: m.color }}>{m.label}</span>
            <span style={{ fontSize: 11, color: "#444", lineHeight: 1.5 }}>{m.note}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// CRISIS OVERLAY
// ══════════════════════════════════════════════════════════════════════════════

function CrisisOverlay({ crisis, onDismiss }: { crisis: CrisisEvent; onDismiss: () => void }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => { setTimeout(() => setVisible(true), 50); }, []);

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 150, display: "flex", alignItems: "center", justifyContent: "center", backdropFilter: "blur(6px)", transition: "opacity 0.4s", opacity: visible ? 1 : 0 }}>
      <div style={{ maxWidth: 480, width: "90%", background: "#080808", border: "1px solid #ef444444", borderRadius: 8, overflow: "hidden" }}>
        <div style={{ height: 3, background: "linear-gradient(90deg, #ef4444, #f97316)" }} />
        <div style={{ padding: "32px 36px" }}>
          <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#ef4444", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 16 }}>
            ⚠ Crisis Event
          </div>
          <h3 style={{ fontSize: 22, fontWeight: 800, color: "#fff", margin: "0 0 16px", letterSpacing: "-0.02em" }}>{crisis.title}</h3>
          <p style={{ fontSize: 15, color: "#777", lineHeight: 1.8, margin: "0 0 32px" }}>{crisis.description}</p>
          <div style={{ display: "flex", gap: 10, marginBottom: 24 }}>
            {Object.entries(crisis.trustImpact).map(([agent, delta]) => (
              <div key={agent} style={{ padding: "6px 12px", background: "#ef444414", border: "1px solid #ef444433", borderRadius: 4 }}>
                <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#ef4444" }}>
                  {agent === "batch-partner" ? "BP" : agent.slice(0, 2).toUpperCase()} {(delta as number) > 0 ? "+" : ""}{delta as number} trust
                </span>
              </div>
            ))}
          </div>
          <p style={{ fontSize: 13, color: "#555", lineHeight: 1.7, margin: "0 0 24px", fontStyle: "italic" }}>
            Your partners know. How you handle this is part of the program.
          </p>
          <button onClick={onDismiss} style={{ padding: "12px 28px", background: "transparent", border: "1px solid #ef444488", color: "#ef4444", fontFamily: "JetBrains Mono, monospace", fontSize: 11, letterSpacing: "0.15em", textTransform: "uppercase", borderRadius: 4, cursor: "pointer", transition: "all 0.2s" }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "#ef444414"; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}>
            Face it →
          </button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// DEBATE SCENE
// ══════════════════════════════════════════════════════════════════════════════

interface DebateMessage { agentId: string; content: string; round: number; }

function DebateScene({ onComplete }: { onComplete: (verdict: "invest" | "conditional" | "pass") => void }) {
  const [round, setRound] = useState(0); // 0 = intro, 1-3 = debate rounds
  const [messages, setMessages] = useState<DebateMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [verdict, setVerdict] = useState<"invest" | "conditional" | "pass" | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  async function runRound(r: number) {
    setLoading(true);
    setRound(r);
    const res = await fetch("/api/debate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ round: r, messages }),
    }).then(x => x.json());

    const newMsgs: DebateMessage[] = res.responses.map((m: { agentId: string; content: string }) => ({ ...m, round: r }));
    setMessages(prev => [...prev, ...newMsgs]);

    if (r === 3 && res.verdict) {
      setVerdict(res.verdict);
    }
    setLoading(false);
  }

  const verdictStyle = verdict === "invest"
    ? { color: "#22c55e", label: "INVEST", glow: "#22c55e" }
    : verdict === "conditional"
    ? { color: "#eab308", label: "CONDITIONAL", glow: "#eab308" }
    : { color: "#ef4444", label: "PASS", glow: "#ef4444" };

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "radial-gradient(ellipse at 50% 50%, #0d0d0d 0%, #060606 100%)", position: "relative" }}>
      <div style={{ position: "absolute", inset: 0, opacity: 0.02, backgroundImage: "linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)", backgroundSize: "32px 32px", pointerEvents: "none" }} />

      {round === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 24, position: "relative", zIndex: 1, padding: "0 40px", textAlign: "center" }}>
          <div style={{ display: "flex", gap: 20, marginBottom: 8 }}>
            {(["investor", "operator", "batch-partner"] as AgentId[]).map(id => (
              <AgentPortrait key={id} agentId={id} size={52} />
            ))}
          </div>
          <h2 style={{ fontSize: 28, fontWeight: 800, color: "#fff", margin: 0, letterSpacing: "-0.02em" }}>The Decision Room</h2>
          <p style={{ fontSize: 15, color: "#666", lineHeight: 1.8, maxWidth: 440, margin: 0 }}>
            The program is over. Your three partners step into a private room with everything they know about you — every session, every commitment, every metric. They debate. Then they decide.
          </p>
          <button onClick={() => runRound(1)} style={{ padding: "14px 36px", background: "transparent", border: "1px solid #333", color: "#aaa", fontFamily: "JetBrains Mono, monospace", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", borderRadius: 4, cursor: "pointer", transition: "all 0.2s" }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = "#fff"; (e.currentTarget as HTMLElement).style.color = "#fff"; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "#333"; (e.currentTarget as HTMLElement).style.color = "#aaa"; }}>
            Begin deliberation
          </button>
        </div>
      ) : (
        <>
          <div style={{ flex: 1, overflowY: "auto", padding: "24px", scrollbarWidth: "thin", scrollbarColor: "#1e1e1e transparent", position: "relative", zIndex: 1 }}>
            {[1, 2, 3].map(r => {
              const roundMsgs = messages.filter(m => m.round === r);
              if (roundMsgs.length === 0 && r > round) return null;
              return (
                <div key={r} style={{ marginBottom: 32 }}>
                  <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#333", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 16, display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ flex: 1, height: 1, background: "#111" }} />
                    {r === 1 ? "Opening Statements" : r === 2 ? "Rebuttal" : "Final Verdict"}
                    <div style={{ flex: 1, height: 1, background: "#111" }} />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 680, margin: "0 auto" }}>
                    {roundMsgs.map((msg, i) => {
                      const agentId = msg.agentId as AgentId;
                      const { hex, bg, border } = AGENT_META[agentId];
                      return (
                        <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                          <AgentPortrait agentId={agentId} size={36} />
                          <div style={{ flex: 1 }}>
                            <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: hex, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 5 }}>{AGENTS[agentId].name}</div>
                            <div style={{ background: bg, border: `1px solid ${border}`, borderRadius: "4px 12px 12px 12px", padding: "12px 16px", position: "relative", overflow: "hidden" }}>
                              <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1, background: `linear-gradient(90deg, ${hex}88, transparent)` }} />
                              <p style={{ color: "#d4d4d4", fontSize: 15, lineHeight: 1.8, margin: 0 }}>{msg.content}</p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div style={{ maxWidth: 680, margin: "0 auto", display: "flex", gap: 16, alignItems: "center", padding: "16px 0" }}>
                <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#333", letterSpacing: "0.15em" }}>Partners deliberating</div>
                {[0, 150, 300].map(d => (<div key={d} style={{ width: 5, height: 5, borderRadius: "50%", background: "#333", animation: `bounce 1.4s ${d}ms ease-in-out infinite` }} />))}
              </div>
            )}

            {verdict && (
              <div style={{ maxWidth: 680, margin: "32px auto 0", textAlign: "center" }}>
                <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#444", letterSpacing: "0.2em", marginBottom: 16 }}>THE DECISION</div>
                <div style={{ fontSize: 52, fontWeight: 900, color: verdictStyle.color, letterSpacing: "-0.02em", textShadow: `0 0 40px ${verdictStyle.glow}44`, marginBottom: 32 }}>
                  {verdictStyle.label}
                </div>
                <button onClick={() => onComplete(verdict)} style={{ padding: "14px 36px", background: `${verdictStyle.color}14`, border: `1px solid ${verdictStyle.color}66`, color: verdictStyle.color, fontFamily: "JetBrains Mono, monospace", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", borderRadius: 4, cursor: "pointer" }}>
                  View full report →
                </button>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {!verdict && !loading && round < 3 && (
            <div style={{ borderTop: "1px solid #111", padding: "16px 24px", flexShrink: 0, background: "rgba(6,6,6,0.9)", backdropFilter: "blur(8px)", zIndex: 1, position: "relative" }}>
              <div style={{ maxWidth: 680, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 11, color: "#444" }}>
                  {round === 1 ? "Round 1 of 3 — Opening statements complete" : "Round 2 of 3 — Rebuttals complete"}
                </span>
                <button onClick={() => runRound(round + 1)} style={{ padding: "10px 24px", background: "transparent", border: "1px solid #2a2a2a", color: "#888", fontFamily: "JetBrains Mono, monospace", fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", borderRadius: 4, cursor: "pointer", transition: "all 0.2s" }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = "#fff"; (e.currentTarget as HTMLElement).style.color = "#fff"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "#2a2a2a"; (e.currentTarget as HTMLElement).style.color = "#888"; }}>
                  {round === 1 ? "Rebuttal round →" : "Final verdict →"}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// BATCH REPORT
// ══════════════════════════════════════════════════════════════════════════════

function BatchReport({ gameState, commitments, onRestart }: {
  gameState: GameState;
  commitments: { text: string; grade: CommitmentGrade }[];
  onRestart: () => void;
}) {
  const verdict = gameState.debateVerdict;
  const verdictStyle = !verdict ? { color: "#94a3b8", label: "INCOMPLETE" }
    : verdict.verdict === "invest" ? { color: "#22c55e", label: "INVEST" }
    : verdict.verdict === "conditional" ? { color: "#eab308", label: "CONDITIONAL" }
    : { color: "#ef4444", label: "PASS" };

  const shipped = commitments.filter(c => c.grade === "shipped").length;
  const partial = commitments.filter(c => c.grade === "partial").length;
  const missed = commitments.filter(c => c.grade === "missed").length;
  const total = commitments.length;

  const avgTrust = Math.round((gameState.trust.investor + gameState.trust.operator + gameState.trust["batch-partner"]) / 3);

  return (
    <div style={{ flex: 1, overflowY: "auto", background: "#060606", scrollbarWidth: "thin", scrollbarColor: "#1e1e1e transparent" }}>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "48px 24px" }}>
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#333", letterSpacing: "0.25em", textTransform: "uppercase", marginBottom: 16 }}>Batch 001 · Final Report</div>
          <div style={{ fontSize: 13, color: "#333", marginBottom: 8 }}>The Decision</div>
          <div style={{ fontSize: 56, fontWeight: 900, color: verdictStyle.color, letterSpacing: "-0.03em", textShadow: `0 0 48px ${verdictStyle.color}33` }}>
            {verdictStyle.label}
          </div>
        </div>

        {/* Trust scores */}
        <div style={{ marginBottom: 40 }}>
          <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#333", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 16 }}>Partner Trust</div>
          {(["investor", "operator", "batch-partner"] as AgentId[]).map(id => {
            const trust = gameState.trust[id];
            const { hex, shortName } = AGENT_META[id];
            return (
              <div key={id} style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                  <span style={{ fontSize: 13, color: "#888" }}>{shortName}</span>
                  <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 12, color: trust >= 65 ? "#22c55e" : trust >= 40 ? hex : "#ef4444" }}>{trust}/100</span>
                </div>
                <div style={{ height: 4, background: "#111", borderRadius: 2, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${trust}%`, background: trust >= 65 ? "#22c55e" : trust >= 40 ? hex : "#ef4444", borderRadius: 2, transition: "width 1.5s" }} />
                </div>
              </div>
            );
          })}
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #111", display: "flex", justifyContent: "space-between" }}>
            <span style={{ fontSize: 13, color: "#555" }}>Average</span>
            <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 12, color: "#888" }}>{avgTrust}/100</span>
          </div>
        </div>

        {/* Commitments breakdown */}
        <div style={{ marginBottom: 40 }}>
          <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#333", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 16 }}>Commitments ({total} total)</div>
          <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
            {[
              { label: "Shipped", count: shipped, color: "#22c55e" },
              { label: "Partial", count: partial, color: "#eab308" },
              { label: "Missed",  count: missed,  color: "#ef4444" },
            ].map(s => (
              <div key={s.label} style={{ flex: 1, padding: "14px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid #111", borderRadius: 6, textAlign: "center" }}>
                <div style={{ fontSize: 24, fontWeight: 800, color: s.color, marginBottom: 4 }}>{s.count}</div>
                <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#444", letterSpacing: "0.1em", textTransform: "uppercase" }}>{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Scene memory / journey */}
        {gameState.sceneMemory.length > 0 && (
          <div style={{ marginBottom: 40 }}>
            <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#333", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 16 }}>Your Journey</div>
            {gameState.sceneMemory.map((m, i) => (
              <div key={i} style={{ paddingBottom: 14, marginBottom: 14, borderBottom: i < gameState.sceneMemory.length - 1 ? "1px solid #0e0e0e" : "none" }}>
                <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 8, color: "#2a2a2a", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.12em" }}>{m.sceneId}</div>
                <div style={{ fontSize: 13, color: "#666", lineHeight: 1.7 }}>{m.summary}</div>
              </div>
            ))}
          </div>
        )}

        {/* Crisis events */}
        {gameState.crisisEvents.length > 0 && (
          <div style={{ marginBottom: 40 }}>
            <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#333", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 16 }}>Crises Faced</div>
            {gameState.crisisEvents.map((e, i) => (
              <div key={i} style={{ padding: "12px 16px", background: "#ef444408", border: "1px solid #ef444422", borderRadius: 6, marginBottom: 8 }}>
                <div style={{ fontSize: 13, color: "#ef4444", fontWeight: 600, marginBottom: 4 }}>{e.title}</div>
                <div style={{ fontSize: 12, color: "#555" }}>{e.description.slice(0, 100)}...</div>
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <div style={{ textAlign: "center", paddingTop: 32, borderTop: "1px solid #0e0e0e" }}>
          <p style={{ fontSize: 13, color: "#444", lineHeight: 1.8, marginBottom: 24 }}>
            {verdict?.verdict === "invest"
              ? "You did it. The partners believe in you. Now go build."
              : verdict?.verdict === "conditional"
              ? "Close. The partners see potential, but you have work to do. Come back when the numbers move."
              : "Not this time. The partners pass. Learn from what they told you and come back stronger."}
          </p>
          <button onClick={onRestart} style={{ padding: "12px 32px", background: "transparent", border: "1px solid #2a2a2a", color: "#555", fontFamily: "JetBrains Mono, monospace", fontSize: 11, letterSpacing: "0.15em", textTransform: "uppercase", borderRadius: 4, cursor: "pointer", transition: "all 0.2s" }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = "#fff"; (e.currentTarget as HTMLElement).style.color = "#fff"; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "#2a2a2a"; (e.currentTarget as HTMLElement).style.color = "#555"; }}>
            ↺ New Game
          </button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SESSION RECAP INPUT
// ══════════════════════════════════════════════════════════════════════════════

interface RecapResult { recap: string; commitment: string; }

function SessionRecapInput({
  scene,
  gameState,
  onSubmit,
}: {
  scene: SceneDef;
  gameState: GameState;
  onSubmit: (result: RecapResult) => void;
}) {
  const [recap, setRecap] = useState("");
  const [commitment, setCommitment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const agentId = scene.agentId as AgentId | null;
  const { hex } = agentId ? AGENT_META[agentId] : { hex: "#fff" };

  async function handleSubmit() {
    if (!recap.trim()) return;
    setSubmitting(true);
    await fetch("/api/week-recap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ week: gameState.currentAct, agentId, recap, commitment }),
    });
    onSubmit({ recap, commitment });
  }

  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 40px" }}>
      <div style={{ maxWidth: 560, width: "100%" }}>
        <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: hex, letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 12 }}>
          Week {gameState.currentAct} · Session complete
        </div>
        <h3 style={{ fontSize: 22, fontWeight: 700, color: "#fff", margin: "0 0 8px", letterSpacing: "-0.02em" }}>
          What actually happened?
        </h3>
        <p style={{ fontSize: 14, color: "#555", margin: "0 0 28px", lineHeight: 1.7 }}>
          This feeds into the other partners' sessions. Be honest — they'll compare notes.
        </p>

        <label style={{ display: "block", fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#444", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 8 }}>
          What did you build / do / learn this session?
        </label>
        <textarea
          value={recap}
          onChange={e => setRecap(e.target.value)}
          placeholder="e.g. Showed the Batch Partner our prototype. She pushed hard on why users would switch. We don't have a good answer yet..."
          style={{ width: "100%", background: "rgba(255,255,255,0.03)", border: "1px solid #1e1e1e", borderRadius: 4, padding: "14px 16px", color: "#d4d4d4", fontSize: 14, lineHeight: 1.7, resize: "vertical", minHeight: 110, fontFamily: "inherit", outline: "none", boxSizing: "border-box", transition: "border-color 0.2s" }}
          onFocus={e => { e.currentTarget.style.borderColor = hex + "55"; }}
          onBlur={e => { e.currentTarget.style.borderColor = "#1e1e1e"; }}
        />

        <label style={{ display: "block", fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "#444", letterSpacing: "0.15em", textTransform: "uppercase", margin: "20px 0 8px" }}>
          What are you committing to before the next session?
        </label>
        <input
          value={commitment}
          onChange={e => setCommitment(e.target.value)}
          placeholder="e.g. Ship the onboarding flow and get 3 users to try it"
          style={{ width: "100%", background: "rgba(255,255,255,0.03)", border: "1px solid #1e1e1e", borderRadius: 4, padding: "12px 16px", color: "#d4d4d4", fontSize: 14, fontFamily: "inherit", outline: "none", boxSizing: "border-box", transition: "border-color 0.2s" }}
          onFocus={e => { e.currentTarget.style.borderColor = hex + "55"; }}
          onBlur={e => { e.currentTarget.style.borderColor = "#1e1e1e"; }}
        />

        <div style={{ marginTop: 28 }}>
          <button
            onClick={handleSubmit}
            disabled={!recap.trim() || submitting}
            style={{ padding: "12px 32px", background: recap.trim() ? hex + "14" : "transparent", border: `1px solid ${recap.trim() ? hex + "66" : "#222"}`, color: recap.trim() ? hex : "#333", fontFamily: "JetBrains Mono, monospace", fontSize: 11, letterSpacing: "0.15em", textTransform: "uppercase", borderRadius: 4, cursor: recap.trim() ? "pointer" : "default", transition: "all 0.2s" }}>
            {submitting ? "Saving..." : "Lock it in →"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// NARRATIVE PAYOFF CARD
// ══════════════════════════════════════════════════════════════════════════════

function NarrativePayoffCard({
  gameState,
  scene,
  recap,
  nextScene,
  onContinue,
}: {
  gameState: GameState;
  scene: SceneDef;
  recap: RecapResult;
  nextScene: SceneDef | undefined;
  onContinue: () => void;
}) {
  const agentId = scene.agentId as AgentId | null;
  const trust = agentId ? gameState.trust[agentId] : null;
  const { hex } = agentId ? AGENT_META[agentId] : { hex: "#888" };

  // Pick a story beat based on trust trend and commitment
  const hasCommitment = !!recap.commitment.trim();
  const trustHigh = trust !== null && trust >= 65;
  const trustLow = trust !== null && trust < 40;

  const storyBeat = trustLow
    ? `You can feel the shift. The room got a little colder.`
    : trustHigh
    ? `Something clicked today. They're watching you differently now.`
    : hasCommitment
    ? `You set a commitment. That matters more than it sounds.`
    : `Another session done. The story is still being written.`;

  const nextLabel = nextScene
    ? nextScene.agentId
      ? `Next: ${AGENT_META[nextScene.agentId as AgentId].shortName} · "${nextScene.title}"`
      : `Next: "${nextScene.title}"`
    : "All sessions complete — entering the Decision Room";

  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 40px" }}>
      <div style={{ maxWidth: 480, width: "100%", textAlign: "center" }}>
        {/* Week indicator */}
        <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#2a2a2a", letterSpacing: "0.25em", textTransform: "uppercase", marginBottom: 32 }}>
          Week {gameState.currentAct} · Complete
        </div>

        {/* Story beat */}
        <p style={{ fontSize: 22, fontWeight: 600, color: "#ccc", lineHeight: 1.5, margin: "0 0 32px", letterSpacing: "-0.01em" }}>
          {storyBeat}
        </p>

        {/* Trust status */}
        {agentId && trust !== null && (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid #111", borderRadius: 20, marginBottom: 32 }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: trustHigh ? "#22c55e" : trustLow ? "#ef4444" : "#eab308" }} />
            <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#555", letterSpacing: "0.1em" }}>
              {AGENT_META[agentId].shortName} trust: {trust}/100
            </span>
          </div>
        )}

        {/* Commitment echo */}
        {recap.commitment && (
          <div style={{ padding: "16px 20px", background: hex + "08", border: `1px solid ${hex}22`, borderRadius: 6, marginBottom: 32, textAlign: "left" }}>
            <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: hex, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 8 }}>Your commitment</div>
            <div style={{ fontSize: 14, color: "#888", lineHeight: 1.6, fontStyle: "italic" }}>"{recap.commitment}"</div>
          </div>
        )}

        {/* Next up */}
        <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "#333", letterSpacing: "0.12em", marginBottom: 24 }}>
          {nextLabel}
        </div>

        <button onClick={onContinue} style={{ padding: "12px 32px", background: "transparent", border: "1px solid #2a2a2a", color: "#666", fontFamily: "JetBrains Mono, monospace", fontSize: 11, letterSpacing: "0.15em", textTransform: "uppercase", borderRadius: 4, cursor: "pointer", transition: "all 0.2s" }}
          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = "#fff"; (e.currentTarget as HTMLElement).style.color = "#fff"; }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "#2a2a2a"; (e.currentTarget as HTMLElement).style.color = "#666"; }}>
          Continue →
        </button>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// ROOT GAME CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

export default function Home() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [showTransition, setShowTransition] = useState(false);
  const [pendingAct, setPendingAct] = useState<number>(1);
  const [freePlayAgent, setFreePlayAgent] = useState<AgentId | null>(null);
  const [showTimeline, setShowTimeline] = useState(true);
  const [showFeelings, setShowFeelings] = useState(true);
  const [showRestart, setShowRestart] = useState(false);
  const [commitments, setCommitments] = useState<{ id: string; text: string; done: boolean; grade: CommitmentGrade }[]>([]);
  const [pendingMood, setPendingMood] = useState(false);
  const [activeCrisis, setActiveCrisis] = useState<CrisisEvent | null>(null);
  const [pendingRecap, setPendingRecap] = useState(false);
  const [pendingPayoff, setPendingPayoff] = useState<RecapResult | null>(null);
  const [completedScene, setCompletedScene] = useState<SceneDef | null>(null);

  useEffect(() => {
    fetch("/api/game").then(r => r.json()).then(setGameState);
    fetch("/api/commitments").then(r => r.json()).then(setCommitments);
  }, []);

  async function patchGame(patch: Partial<GameState>) {
    const updated = await fetch("/api/game", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "patch", patch }) }).then(r => r.json());
    setGameState(updated);
    return updated;
  }

  async function handleToggleCommitment(id: string) {
    const updated = await fetch("/api/commitments", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).then(r => r.json());
    setCommitments(updated);
  }

  async function handleGradeCommitment(id: string, grade: CommitmentGrade) {
    const updated = await fetch("/api/commitments", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, grade }) }).then(r => r.json());
    setCommitments(updated);
  }

  async function checkForCrisis() {
    const res = await fetch("/api/crisis").then(r => r.json());
    if (res.crisis) setActiveCrisis(res.crisis);
  }

  async function dismissCrisis() {
    if (!activeCrisis) return;
    await fetch("/api/crisis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: activeCrisis.id }) });
    const updated = await fetch("/api/game").then(r => r.json());
    setGameState(updated);
    setActiveCrisis(null);
  }

  async function handleSplashStart() { await patchGame({ phase: "onboarding", onboardingStep: 0 }); }

  async function handleOnboardingNext() {
    if (!gameState) return;
    const nextStep = (gameState.onboardingStep ?? 0) + 1;
    const done = nextStep >= ONBOARDING_STEPS.length;
    await patchGame({ onboardingStep: nextStep, phase: done ? "playing" : "onboarding" });
  }

  async function handleContextSave(ctx: string) {
    await fetch("/api/startup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ context: ctx }) });
  }

  async function handleSceneComplete(summary: string) {
    if (!gameState) return;
    // Show recap input first (for non-transition/debate scenes with an agent)
    if (currentScene?.agentId && currentScene.type !== "transition") {
      setCompletedScene(currentScene);
      setPendingRecap(true);
      // Store the summary optimistically for scene memory
      const sceneId = `a${gameState.currentAct}d${gameState.currentDay}`;
      const agentId = currentScene.agentId;
      const trustDeltas = agentId ? { [agentId]: 5 } : {};
      await fetch("/api/game", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "completeScene", sceneId, summary, trustDeltas }) });
      const updated = await fetch("/api/game").then(r => r.json());
      setGameState(updated);
    } else {
      await advanceScene(summary, currentScene ?? null);
    }
  }

  async function advanceScene(summary: string, scene: SceneDef | null) {
    if (!gameState) return;
    await patchGame({ founderMood: null });
    await checkForCrisis();

    const next = getNextScene(gameState.currentAct, gameState.currentDay);
    if (!next) {
      await patchGame({ phase: "debate" });
      const updated = await fetch("/api/game").then(r => r.json());
      setGameState(updated);
      return;
    }
    if (next.act !== gameState.currentAct) {
      setPendingAct(next.act);
      setShowTransition(true);
      await patchGame({ currentAct: next.act, currentDay: next.day });
    } else {
      const updated = await patchGame({ currentDay: next.day });
      setGameState(updated);
      if (next.type !== "transition" && next.type !== "debate" && next.agentId) {
        setPendingMood(true);
      }
    }
  }

  async function handleRecapSubmit(result: RecapResult) {
    setPendingRecap(false);
    setPendingPayoff(result);
  }

  async function handlePayoffContinue() {
    const recap = pendingPayoff;
    const scene = completedScene;
    setPendingPayoff(null);
    setCompletedScene(null);
    await advanceScene(recap?.recap ?? "", scene);
  }

  async function handleMoodSelect(mood: "energized" | "stuck" | "burned-out") {
    await patchGame({ founderMood: mood });
    const updated = await fetch("/api/game").then(r => r.json());
    setGameState(updated);
    setPendingMood(false);
  }

  async function handleDebateComplete(verdict: "invest" | "conditional" | "pass") {
    const updated = await fetch("/api/game").then(r => r.json());
    setGameState(updated);
  }

  async function handleSkipDay() {
    if (!gameState) return;
    // dock trust with batch partner, advance
    await fetch("/api/game", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "completeScene", sceneId: `a${gameState.currentAct}d${gameState.currentDay}`, summary: `Act ${gameState.currentAct} Day ${gameState.currentDay}: SKIPPED`, trustDeltas: { "batch-partner": -8 } }) });
    const next = getNextScene(gameState.currentAct, gameState.currentDay);
    if (!next) return;
    const updated = await patchGame({ currentAct: next.act, currentDay: next.day });
    setGameState(updated);
  }

  async function handleRestart() {
    // Reset all data
    await fetch("/api/game", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "patch", patch: { phase: "splash", currentAct: 1, currentDay: 1, completedScenes: [], trust: { investor: 50, operator: 50, "batch-partner": 50 }, sceneMemory: [], onboardingStep: 0 } }) });
    await fetch("/api/startup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ context: "" }) });
    await fetch("/api/commitments", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) });
    setCommitments([]);
    localStorage.removeItem("founder-notes");
    const updated = await fetch("/api/game").then(r => r.json());
    setGameState(updated);
    setShowRestart(false);
  }

  async function handleTransitionContinue() {
    setShowTransition(false);
    const updated = await fetch("/api/game").then(r => r.json());
    setGameState(updated);
  }

  if (!gameState) {
    return (
      <div style={{ position: "fixed", inset: 0, background: "#030303", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ fontFamily: "monospace", fontSize: 11, color: "#222", letterSpacing: "0.2em" }}>LOADING...</div>
      </div>
    );
  }

  const currentScene = getScene(gameState.currentAct, gameState.currentDay);
  const currentAct = getAct(gameState.currentAct);
  const isPlaying = gameState.phase === "playing" && !showTransition;
  const isDebate = gameState.phase === "debate" || (currentScene?.type === "debate");
  const isReport = gameState.phase === "report";

  return (
    <>
      {gameState.phase === "splash" && <SplashScreen onStart={handleSplashStart} />}
      {gameState.phase === "onboarding" && <OnboardingScreen step={gameState.onboardingStep ?? 0} onNext={handleOnboardingNext} onContextSave={handleContextSave} />}
      {showTransition && <ActTransition act={ACTS.find(a => a.id === pendingAct)!} onContinue={handleTransitionContinue} />}

      {/* Full-screen report */}
      {isReport && (
        <div style={{ position: "fixed", inset: 0, zIndex: 60 }}>
          <BatchReport gameState={gameState} commitments={commitments} onRestart={() => setShowRestart(true)} />
        </div>
      )}

      {/* Main game layout */}
      {isPlaying && (
        <div style={{ display: "flex", height: "100vh", width: "100vw", overflow: "hidden", position: "fixed", inset: 0 }}>

          {/* Left: Timeline */}
          {showTimeline && !isReport && (
            <TimelinePanel
              gameState={gameState}
              onClose={() => setShowTimeline(false)}
              onSkipDay={handleSkipDay}
              commitments={commitments}
              onToggleCommitment={handleToggleCommitment}
              onGradeCommitment={handleGradeCommitment}
            />
          )}

          {/* Center: Scene + top bar */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, position: "relative" }}>

            {/* top bar */}
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "12px 20px", borderBottom: "1px solid #111", flexShrink: 0,
              background: "rgba(6,6,6,0.9)", backdropFilter: "blur(8px)", zIndex: 10, position: "relative",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                {/* timeline toggle */}
                <button
                  onClick={() => setShowTimeline(v => !v)}
                  style={{ background: "transparent", border: "1px solid #1a1a1a", borderRadius: 4, padding: "5px 10px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, color: showTimeline ? "#aaa" : "#444", transition: "all 0.2s", fontSize: 11, fontFamily: "monospace" }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = "#333")}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = "#1a1a1a")}
                >
                  <Map size={11} /> Journey
                </button>

                {/* act/day */}
                {currentScene && (
                  <div>
                    <div style={{ fontFamily: "monospace", fontSize: 9, color: "#333", letterSpacing: "0.2em", textTransform: "uppercase" }}>
                      Act {currentScene.act} · Day {currentScene.day}
                    </div>
                    <div style={{ color: "#aaa", fontWeight: 600, fontSize: 14, letterSpacing: "-0.01em" }}>
                      {currentScene.title}
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {/* partner feelings toggle */}
                <button
                  onClick={() => setShowFeelings(v => !v)}
                  style={{ background: "transparent", border: "1px solid #1a1a1a", borderRadius: 4, padding: "5px 10px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, color: showFeelings ? "#aaa" : "#444", transition: "all 0.2s", fontSize: 11, fontFamily: "monospace" }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = "#333")}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = "#1a1a1a")}
                >
                  <Brain size={11} /> Partners
                </button>

                {/* 1-on-1 button */}
                <button
                  onClick={() => setFreePlayAgent(currentScene?.agentId ?? "batch-partner")}
                  style={{ background: "transparent", border: "1px solid #1a1a1a", borderRadius: 4, padding: "5px 10px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, color: "#444", transition: "all 0.2s", fontSize: 11, fontFamily: "monospace" }}
                  onMouseEnter={e => (e.currentTarget.style.borderColor = "#333")}
                  onMouseLeave={e => (e.currentTarget.style.borderColor = "#1a1a1a")}
                >
                  <Phone size={11} /> 1-on-1
                </button>

                {/* restart */}
                <button
                  onClick={() => setShowRestart(true)}
                  style={{ background: "transparent", border: "1px solid #1a1a1a", borderRadius: 4, padding: "5px 10px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, color: "#333", transition: "all 0.2s", fontSize: 11, fontFamily: "monospace" }}
                  onMouseEnter={e => { (e.currentTarget.style.borderColor = "#ef444466"); (e.currentTarget.style.color = "#ef4444"); }}
                  onMouseLeave={e => { (e.currentTarget.style.borderColor = "#1a1a1a"); (e.currentTarget.style.color = "#333"); }}
                >
                  <RotateCcw size={11} /> New Game
                </button>
              </div>
            </div>

            {/* Scene content */}
            {pendingRecap && completedScene ? (
              <SessionRecapInput scene={completedScene} gameState={gameState} onSubmit={handleRecapSubmit} />
            ) : pendingPayoff && completedScene ? (
              <NarrativePayoffCard
                gameState={gameState}
                scene={completedScene}
                recap={pendingPayoff}
                nextScene={getNextScene(gameState.currentAct, gameState.currentDay)}
                onContinue={handlePayoffContinue}
              />
            ) : pendingMood && currentScene ? (
              <MoodPicker scene={currentScene} onSelect={handleMoodSelect} />
            ) : isDebate ? (
              <DebateScene onComplete={handleDebateComplete} />
            ) : currentScene ? (
              <SceneView
                key={`${currentScene.act}-${currentScene.day}`}
                scene={currentScene}
                gameState={gameState}
                onComplete={handleSceneComplete}
                onOpenFreePlay={setFreePlayAgent}
              />
            ) : (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
                <div style={{ color: "#ef4444", fontFamily: "JetBrains Mono, monospace", fontSize: 10, letterSpacing: "0.2em" }}>
                  WEEK {gameState.currentAct} · SESSION {gameState.currentDay}
                </div>
                <div style={{ color: "#333", fontSize: 13 }}>No scene defined for this day.</div>
                <button onClick={() => setFreePlayAgent("batch-partner")} style={{ padding: "10px 24px", background: "transparent", border: "1px solid #2a2a2a", color: "#555", cursor: "pointer", fontFamily: "JetBrains Mono, monospace", fontSize: 10, letterSpacing: "0.15em", textTransform: "uppercase", borderRadius: 2 }}>
                  Open 1-on-1 →
                </button>
              </div>
            )}
          </div>

          {/* Right: Agent feelings */}
          {showFeelings && (
            <FeelingsPanel
              gameState={gameState}
              onClose={() => setShowFeelings(false)}
              onFreePlay={setFreePlayAgent}
            />
          )}
        </div>
      )}

      {/* Overlays */}
      {freePlayAgent && <FreePlayOverlay initialAgent={freePlayAgent} onClose={() => setFreePlayAgent(null)} />}
      {showRestart && <RestartDialog onConfirm={handleRestart} onCancel={() => setShowRestart(false)} />}
      {activeCrisis && <CrisisOverlay crisis={activeCrisis} onDismiss={dismissCrisis} />}

      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        @keyframes bounce { 0%,100%{transform:translateY(0);opacity:.4} 50%{transform:translateY(-4px);opacity:1} }
        @keyframes fadeUp { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
        @keyframes ping { 75%,100%{transform:scale(1.5);opacity:0} }
        @keyframes pulseDot { 0%,100%{opacity:1} 50%{opacity:0.4} }
      `}</style>
    </>
  );
}
