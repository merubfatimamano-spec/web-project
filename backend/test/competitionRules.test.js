import test from "node:test";
import assert from "node:assert/strict";
import {
  assessTeamEligibility,
  calculateRankings,
  roundScoreForDisplay,
  validateScore
} from "../utils/competitionRules.js";

test("competition scores require whole numbers from zero through one hundred", () => {
  assert.equal(validateScore(0), true);
  assert.equal(validateScore(100), true);
  assert.equal(validateScore(50.5), false);
  assert.equal(validateScore(101), false);
});

test("team qualification requires a present captain and three quarters of its roster", () => {
  const roster = [
    { user: "a", present: true },
    { user: "b", present: true },
    { user: "c", present: true },
    { user: "d", present: false }
  ];
  assert.equal(assessTeamEligibility({ captain: "a", members: roster }).eligible, true);
  assert.equal(assessTeamEligibility({ captain: "d", members: roster }).eligible, false);
  assert.equal(assessTeamEligibility({
    captain: "a",
    members: [
      { user: "a", present: true },
      { user: "b", present: true },
      { user: "c", present: false }
    ]
  }).eligible, false);
});

test("rankings use unrounded weighted totals and deterministic tie-breaks", () => {
  const ranked = calculateRankings([
    {
      entryId: "later",
      teamName: "Later",
      captain: "c",
      members: [],
      submittedAt: "2025-01-02T00:00:00Z",
      scores: [{ design: 80, execution: 80, impact: 80 }, { design: 80, execution: 80, impact: 80 }, { design: 80, execution: 80, impact: 80 }]
    },
    {
      entryId: "earlier",
      teamName: "Earlier",
      captain: "a",
      members: [],
      submittedAt: "2025-01-01T00:00:00Z",
      scores: [{ design: 80, execution: 80, impact: 80 }, { design: 80, execution: 80, impact: 80 }, { design: 80, execution: 80, impact: 80 }]
    }
  ]);
  assert.deepEqual(ranked.map((team) => team.entryId), ["earlier", "later"]);
  assert.deepEqual(ranked.map((team) => team.rank), [1, 2]);
});

test("impact has the highest weight and design breaks unrounded-total ties", () => {
  const teams = [
    {
      entryId: "design",
      teamName: "Design",
      captain: "a",
      members: [],
      submittedAt: "2025-01-02T00:00:00Z",
      scores: [{ design: 100, execution: 0, impact: 0 }, { design: 100, execution: 0, impact: 0 }, { design: 100, execution: 0, impact: 0 }]
    },
    {
      entryId: "impact",
      teamName: "Impact",
      captain: "b",
      members: [],
      submittedAt: "2025-01-01T00:00:00Z",
      scores: [{ design: 0, execution: 0, impact: 100 }, { design: 0, execution: 0, impact: 100 }, { design: 0, execution: 0, impact: 100 }]
    }
  ];
  assert.deepEqual(calculateRankings(teams).map((team) => team.entryId), ["impact", "design"]);

  const tied = calculateRankings([
    {
      ...teams[0],
      entryId: "higher-design",
      submittedAt: "2025-01-02T00:00:00Z",
      scores: [{ design: 70, execution: 15, impact: 50 }, { design: 70, execution: 15, impact: 50 }, { design: 70, execution: 15, impact: 50 }]
    },
    {
      ...teams[1],
      entryId: "higher-impact",
      submittedAt: "2025-01-01T00:00:00Z",
      scores: [{ design: 50, execution: 50, impact: 50 }, { design: 50, execution: 50, impact: 50 }, { design: 50, execution: 50, impact: 50 }]
    }
  ]);
  assert.equal(tied[0].entryId, "higher-design");
});

test("an accepted criterion override replaces the average in recalculated rankings", () => {
  const ranked = calculateRankings([{
    entryId: "team",
    teamName: "Team",
    captain: "captain",
    members: [],
    submittedAt: "2025-01-01T00:00:00Z",
    scores: [
      { design: 50, execution: 50, impact: 50 },
      { design: 60, execution: 60, impact: 60 },
      { design: 70, execution: 70, impact: 70 }
    ]
  }], [{ entryId: "team", criterion: "design", score: 90 }]);
  assert.equal(ranked[0].scores.design, 90);
  assert.equal(ranked[0].unrounded.design, 90);
});

test("score display uses halves-up rounding", () => {
  assert.equal(roundScoreForDisplay(1.235), 1.24);
  assert.equal(roundScoreForDisplay(1.005), 1.01);
});
