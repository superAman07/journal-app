import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateRequiredTrades,
  generateCompoundingSchedule,
  buildGoalChecklistAndMetrics,
  validateGoalParameters,
  formatGoalMoney,
  formatGoalProgressPct,
  type RecordedGoalTrade,
} from "../lib/utils/compounding.ts";

function assertClose(actual: number, expected: number, tolerance = 0.015, label = "") {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label ? label + ": " : ""}Expected ~${expected}, got ${actual}`
  );
}

test("Acceptance Test: ₹15,000 -> ₹1,00,00,000 at 5% compounding requires 134 trades", () => {
  const input = {
    startingCapital: 15000,
    targetCapital: 10000000,
    profitPercent: 5,
    compoundingEnabled: true,
  };

  const required = calculateRequiredTrades(input);
  assert.equal(required, 134);

  const schedule = generateCompoundingSchedule(input);
  assert.equal(schedule.requiredTrades, 134);
  assert.equal(schedule.rows.length, 134);
  assert.equal(schedule.isTruncated, false);

  const t1 = schedule.rows[0];
  assert.equal(t1.stepNumber, 1);
  assertClose(t1.plannedStartingCapital, 15000, 0.001, "Trade 1 Start");
  assertClose(t1.expectedProfit, 750, 0.001, "Trade 1 Profit");
  assertClose(t1.plannedEndingCapital, 15750, 0.001, "Trade 1 End");

  const t2 = schedule.rows[1];
  assert.equal(t2.stepNumber, 2);
  assertClose(t2.plannedStartingCapital, 15750, 0.001, "Trade 2 Start");
  assertClose(t2.expectedProfit, 787.5, 0.001, "Trade 2 Profit");
  assertClose(t2.plannedEndingCapital, 16537.5, 0.001, "Trade 2 End");

  const t3 = schedule.rows[2];
  assert.equal(t3.stepNumber, 3);
  assertClose(t3.plannedStartingCapital, 16537.5, 0.001, "Trade 3 Start");
  assert.equal(formatGoalMoney(t3.expectedProfit, "INR"), "₹826.88");
  assert.equal(formatGoalMoney(t3.plannedEndingCapital, "INR"), "₹17,364.38");

  const t40 = schedule.rows[39];
  assertClose(t40.plannedStartingCapital, 100571.27, 0.02, "Trade 40 Start");

  const t100 = schedule.rows[99];
  assertClose(t100.plannedStartingCapital, 1878589.4, 0.02, "Trade 100 Start");

  const t134 = schedule.rows[133];
  assertClose(t134.plannedStartingCapital, 9868883.8, 0.02, "Trade 134 Start");
  assertClose(t134.plannedEndingCapital, 10362327.99, 0.02, "Capital after Trade 134");
  assert.ok(t134.plannedEndingCapital >= 10000000);
});

test("Handles non-compounding linear goals cleanly", () => {
  const input = {
    startingCapital: 10000,
    targetCapital: 25000,
    profitPercent: 10, // ₹1,000 flat per win
    compoundingEnabled: false,
  };

  const required = calculateRequiredTrades(input);
  assert.equal(required, 15);

  const schedule = generateCompoundingSchedule(input);
  assert.equal(schedule.rows[0].expectedProfit, 1000);
  assert.equal(schedule.rows[14].expectedProfit, 1000);
  assert.equal(schedule.rows[14].plannedEndingCapital, 25000);
});

test("Handles edge cases: target already reached, invalid inputs, and large capital", () => {
  assert.equal(
    calculateRequiredTrades({
      startingCapital: 50000,
      targetCapital: 25000,
      profitPercent: 5,
      compoundingEnabled: true,
    }),
    0
  );

  assert.equal(validateGoalParameters({ name: "", startingCapital: 1000, targetCapital: 2000, profitPercent: 5 }).valid, false);
  assert.equal(validateGoalParameters({ name: "Zero", startingCapital: 0, targetCapital: 2000, profitPercent: 5 }).valid, false);
  assert.equal(validateGoalParameters({ name: "Bad%", startingCapital: 1000, targetCapital: 2000, profitPercent: -2 }).valid, false);
  assert.equal(validateGoalParameters({ name: "Over%", startingCapital: 1000, targetCapital: 2000, profitPercent: 1500 }).valid, false);

  // Large capital accuracy (10 Crore -> 100 Crore at 5%)
  const largeReq = calculateRequiredTrades({
    startingCapital: 100000000,
    targetCapital: 1000000000,
    profitPercent: 5,
    compoundingEnabled: true,
  });
  assert.equal(largeReq, 48);
});

test("Reconciliation: losing trades reduce actual capital without counting as successful compounding steps", () => {
  const goal = {
    startingCapital: 15000,
    targetCapital: 10000000,
    profitPercent: 5,
    compoundingEnabled: true,
    milestoneInterval: 10,
  };

  const logs: RecordedGoalTrade[] = [
    {
      id: "log1",
      goalId: "g1",
      stepNumber: 1,
      tradeId: "t1",
      entryType: "WIN",
      countsAsSuccessfulStep: true,
      plannedStartingCapital: 15000,
      plannedProfit: 750,
      plannedEndingCapital: 15750,
      actualPnl: 900,
      actualClosingCapital: 15900,
      notes: "Clean A+ breakout",
      executedAt: "2026-12-10T10:00:00.000Z",
    },
    {
      id: "log2",
      goalId: "g1",
      stepNumber: 2,
      tradeId: "t2",
      entryType: "LOSS",
      countsAsSuccessfulStep: false,
      plannedStartingCapital: 15750,
      plannedProfit: 787.5,
      plannedEndingCapital: 16537.5,
      actualPnl: -500,
      actualClosingCapital: 15400,
      notes: "Stopped out on SL",
      executedAt: "2026-12-11T10:00:00.000Z",
    },
  ];

  const result = buildGoalChecklistAndMetrics(goal, logs);

  // Actual capital: 15000 + 900 - 500 = 15400
  assertClose(result.summary.currentActualCapital, 15400, 0.001, "Actual capital");
  assertClose(result.summary.totalActualPnl, 400, 0.001, "Actual PnL");
  // Only 1 winning trade counts toward the 134 successful compounding steps!
  assert.equal(result.summary.successfulCompletedTrades, 1);
  assert.equal(result.summary.lossesLoggedCount, 1);
  assert.equal(result.summary.remainingPlannedTrades, 133);
  // Step 2 remains IN_PROGRESS_RECOVERY (not Completed) so losing trade never completes the step
  assert.equal(result.checklistRows[0].status, "COMPLETED");
  assert.equal(result.checklistRows[1].status, "IN_PROGRESS_RECOVERY");
  // Behind Step 1's planned capital of 15750 by 15400 - 15750 = -350
  assertClose(result.summary.aheadBehindPlanDelta, -350, 0.001, "Ahead/Behind delta");
  // Small positive percentages never collapse to 0.0%
  assert.equal(formatGoalProgressPct(0.015398), "0.02%");
  assert.equal(formatGoalProgressPct(1.5), "1.5%");
});
