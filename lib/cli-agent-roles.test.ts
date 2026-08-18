import { describe, it, expect } from "vitest";
import { createRole, buildSystemPrompt } from "./cli-agent-roles";

describe("createRole", () => {
  it("creates a role with a slugified id", () => {
    const role = createRole("Meta Ads Optimization", "campaign setup, targeting, bid strategy");
    expect(role.name).toBe("Meta Ads Optimization");
    expect(role.description).toBe("campaign setup, targeting, bid strategy");
    expect(role.id).toBe("meta-ads-optimization");
  });

  it("trims whitespace from name and description", () => {
    const role = createRole("  Cost  ", "  budget, CAC targets  ");
    expect(role.name).toBe("Cost");
    expect(role.description).toBe("budget, CAC targets");
  });

  it("throws on empty name", () => {
    expect(() => createRole("", "some description")).toThrow("Role name cannot be empty");
  });

  it("throws on whitespace-only name", () => {
    expect(() => createRole("   ", "some description")).toThrow("Role name cannot be empty");
  });

  it("throws on empty description", () => {
    expect(() => createRole("Strategy", "")).toThrow("Role description cannot be empty");
  });

  it("throws on whitespace-only description", () => {
    expect(() => createRole("Strategy", "   ")).toThrow("Role description cannot be empty");
  });
});

describe("buildSystemPrompt", () => {
  it("includes the role name and description", () => {
    const role = createRole("Strategy", "positioning, messaging pillars, channel mix");
    const prompt = buildSystemPrompt(role);
    expect(prompt).toContain("Strategy");
    expect(prompt).toContain("positioning, messaging pillars, channel mix");
  });

  it("does not reference a fixed script or workflow", () => {
    const role = createRole("Cost", "budget");
    const prompt = buildSystemPrompt(role);
    expect(prompt.toLowerCase()).toContain("not following a fixed script");
  });
});
