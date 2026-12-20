import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SUBSCRIPTION_PLANS,
  FREE_AI_CHAT_LIMIT,
  FREE_AI_WINDOW_MS,
  FREE_MAX_ACTIVE_GOALS,
  FREE_MAX_GOAL_STEPS,
  isSubscriptionActive,
  computeAIQuotaState,
  formatRemainingDuration,
  buildUpiPayUrl,
} from "../lib/config/subscription-plans.ts";
import { isVipFounder, isProUser } from "../lib/auth/permissions.ts";

describe("Subscription Plans & Founder Bypass", () => {
  it("defines exact ₹99 Monthly, ₹549 Half-Yearly, and ₹999 Annual pricing", () => {
    assert.equal(SUBSCRIPTION_PLANS.MONTHLY.priceInr, 99);
    assert.equal(SUBSCRIPTION_PLANS.MONTHLY.durationDays, 30);

    assert.equal(SUBSCRIPTION_PLANS.HALF_YEARLY.priceInr, 549);
    assert.equal(SUBSCRIPTION_PLANS.HALF_YEARLY.durationDays, 180);
    assert.ok(
      SUBSCRIPTION_PLANS.HALF_YEARLY.effectiveMonthlyInr <
        SUBSCRIPTION_PLANS.MONTHLY.effectiveMonthlyInr
    );

    assert.equal(SUBSCRIPTION_PLANS.YEARLY.priceInr, 999);
    assert.equal(SUBSCRIPTION_PLANS.YEARLY.durationDays, 365);
    assert.ok(
      SUBSCRIPTION_PLANS.YEARLY.effectiveMonthlyInr <
        SUBSCRIPTION_PLANS.HALF_YEARLY.effectiveMonthlyInr
    );
  });

  it("grants permanent lifetime VIP Pro ONLY to rivalaman123@gmail.com", () => {
    assert.equal(isVipFounder("rivalaman123@gmail.com"), true);
    assert.equal(isVipFounder("RIVALAMAN123@gmail.com "), true);
    assert.equal(isVipFounder("other@gmail.com"), false);

    assert.equal(isProUser({ email: "rivalaman123@gmail.com" }), true);
    assert.equal(
      isSubscriptionActive(
        { email: "rivalaman123@gmail.com", subscriptionStatus: "FREE" },
        true
      ),
      true
    );
  });

  it("correctly evaluates active vs expired paid subscriptions", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    assert.equal(
      isSubscriptionActive(
        {
          email: "trader@example.com",
          subscriptionStatus: "ACTIVE",
          subscriptionExpiresAt: tomorrow,
        },
        false,
        now
      ),
      true
    );

    assert.equal(
      isSubscriptionActive(
        {
          email: "trader@example.com",
          subscriptionStatus: "ACTIVE",
          subscriptionExpiresAt: yesterday,
        },
        false,
        now
      ),
      false
    );

    assert.equal(
      isSubscriptionActive(
        { email: "trader@example.com", subscriptionStatus: "FREE" },
        false,
        now
      ),
      false
    );
  });
});

describe("AI 24-Hour Free Quota & No-Burn Rules", () => {
  it("tracks 3 -> 2 -> 1 -> 0 cooldown cleanly and resets after 24h", () => {
    const t0 = new Date("2026-12-20T10:00:00Z");

    const qInitial = computeAIQuotaState(
      { aiQuotaUsed: 0, aiQuotaWindowStart: null },
      false,
      t0
    );
    assert.equal(qInitial.limit, FREE_AI_CHAT_LIMIT);
    assert.equal(qInitial.remaining, 3);
    assert.equal(qInitial.isCooldown, false);

    // After 2 valid chats inside window
    const qAfter2 = computeAIQuotaState(
      { aiQuotaUsed: 2, aiQuotaWindowStart: t0 },
      false,
      new Date(t0.getTime() + 60 * 60 * 1000)
    );
    assert.equal(qAfter2.remaining, 1);
    assert.equal(qAfter2.isCooldown, false);

    // After 3rd valid chat -> cooldown active
    const qAfter3 = computeAIQuotaState(
      { aiQuotaUsed: 3, aiQuotaWindowStart: t0 },
      false,
      new Date(t0.getTime() + 2 * 60 * 60 * 1000)
    );
    assert.equal(qAfter3.remaining, 0);
    assert.equal(qAfter3.isCooldown, true);
    assert.equal(formatRemainingDuration(qAfter3.msUntilReset), "22h");

    // Past rolling 24h window -> automatically restored to 3/3
    const qAfter24h = computeAIQuotaState(
      { aiQuotaUsed: 3, aiQuotaWindowStart: t0 },
      false,
      new Date(t0.getTime() + FREE_AI_WINDOW_MS + 1000)
    );
    assert.equal(qAfter24h.used, 0);
    assert.equal(qAfter24h.remaining, 3);
    assert.equal(qAfter24h.isCooldown, false);
  });

  it("never limits Pro or VIP Founder accounts", () => {
    const proQuota = computeAIQuotaState(
      { aiQuotaUsed: 3, aiQuotaWindowStart: new Date() },
      true
    );
    assert.equal(proQuota.isUnlimited, true);
    assert.equal(proQuota.isCooldown, false);
  });

  it("enforces Free Goal limits (1 active goal, first 15 steps) and builds valid UPI URI", () => {
    assert.equal(FREE_MAX_ACTIVE_GOALS, 1);
    assert.equal(FREE_MAX_GOAL_STEPS, 15);

    const uri = buildUpiPayUrl({
      upiId: "aman@okaxis",
      payeeName: "Aman Vishwakarma",
      amountInr: 999,
      note: "TradingOS YEARLY",
    });
    assert.ok(uri.startsWith("upi://pay?"));
    assert.ok(uri.includes("pa=aman%40okaxis"));
    assert.ok(uri.includes("am=999"));
    assert.ok(uri.includes("cu=INR"));
  });
});
