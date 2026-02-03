import { computeMetrics } from "../src/index";
import type { TokenLogProb } from "../src/types";

const tokens: TokenLogProb[] = [
  {
    token: "Paris",
    logprob: -0.05,
    topAlternatives: [
      { token: "Lyon", logprob: -3.2 },
      { token: "Marseille", logprob: -3.6 },
    ],
  },
  {
    token: "is",
    logprob: -0.2,
    topAlternatives: [
      { token: "was", logprob: -1.8 },
      { token: "be", logprob: -2.2 },
    ],
  },
  {
    token: "the",
    logprob: -0.1,
    topAlternatives: [
      { token: "a", logprob: -1.5 },
      { token: "this", logprob: -2.1 },
    ],
  },
  {
    token: "capital",
    logprob: -0.3,
    topAlternatives: [
      { token: "city", logprob: -1.9 },
      { token: "center", logprob: -2.4 },
    ],
  },
];

const metrics = computeMetrics(tokens, {
  granularity: ["token", "window", "response"],
  windowSize: 2,
});

console.log("Response metrics:", metrics.responseLevel);
console.log("First token metrics:", metrics.tokenLevel[0]);
console.log("First window metrics:", metrics.windowLevel[0]);

