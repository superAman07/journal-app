-- AlterTable
ALTER TABLE "ai_insights" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "trading_goals" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "startingCapital" DOUBLE PRECISION NOT NULL,
    "targetCapital" DOUBLE PRECISION NOT NULL,
    "profitPercent" DOUBLE PRECISION NOT NULL,
    "compoundingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "milestoneInterval" INTEGER NOT NULL DEFAULT 10,
    "customStyleJson" JSONB,
    "deadline" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trading_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goal_trades" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stepNumber" INTEGER NOT NULL,
    "tradeId" TEXT,
    "entryType" TEXT NOT NULL DEFAULT 'WIN',
    "countsAsSuccessfulStep" BOOLEAN NOT NULL DEFAULT true,
    "plannedStartingCapital" DOUBLE PRECISION NOT NULL,
    "plannedProfit" DOUBLE PRECISION NOT NULL,
    "plannedEndingCapital" DOUBLE PRECISION NOT NULL,
    "actualPnl" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "actualClosingCapital" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "goal_trades_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trading_goals_userId_status_idx" ON "trading_goals"("userId", "status");

-- CreateIndex
CREATE INDEX "goal_trades_goalId_stepNumber_idx" ON "goal_trades"("goalId", "stepNumber");

-- CreateIndex
CREATE INDEX "goal_trades_userId_idx" ON "goal_trades"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "goal_trades_goalId_tradeId_key" ON "goal_trades"("goalId", "tradeId");

-- AddForeignKey
ALTER TABLE "trading_goals" ADD CONSTRAINT "trading_goals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_trades" ADD CONSTRAINT "goal_trades_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "trading_goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_trades" ADD CONSTRAINT "goal_trades_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
