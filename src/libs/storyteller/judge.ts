import type { StoryIssue, StoryVerdict } from './types';

const PENALTY = { major: 3, minor: 0.3, notable: 1.5 } as const;
const CONTRADICTION_PENALTY = 3.3;

const penalty = (issue: StoryIssue) =>
  issue.severity === 'major' && issue.contradiction
    ? CONTRADICTION_PENALTY
    : PENALTY[issue.severity];

const oneDecimal = (n: number) => Math.round(n * 10) / 10;

export const scoreVerdict = (input: {
  idea: number[];
  issues: StoryIssue[];
  retelling: string;
}): StoryVerdict => {
  const score = (kind: StoryIssue['kind']) =>
    oneDecimal(
      Math.max(
        0,
        10 - input.issues.filter((i) => i.kind === kind).reduce((sum, i) => sum + penalty(i), 0),
      ),
    );
  const idea = input.idea.map((n) => Math.min(2, Math.max(0, n)));
  return {
    continuity: score('continuity'),
    idea: idea.length ? oneDecimal((idea.reduce((a, b) => a + b, 0) / (idea.length * 2)) * 10) : 0,
    issues: input.issues,
    logic: score('logic'),
    retelling: input.retelling,
  };
};

/** A fix counts only when the story reads better and the idea didn't get blander. */
export const isBetterVerdict = (next: StoryVerdict, previous: StoryVerdict) =>
  next.logic + next.continuity > previous.logic + previous.continuity &&
  next.idea >= previous.idea - 1;

export const actionableIssues = (verdict?: StoryVerdict) =>
  (verdict?.issues ?? []).filter((i) => i.severity !== 'minor');
