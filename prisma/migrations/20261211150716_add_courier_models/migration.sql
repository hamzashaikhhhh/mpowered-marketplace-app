-- CreateTable
CREATE TABLE "CourierRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "condition" TEXT NOT NULL,
    "courier" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "CourierSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "leopardsApiKey" TEXT,
    "leopardsApiPassword" TEXT,
    "traxApiKey" TEXT,
    "postexToken" TEXT,
    "callCourierCode" TEXT,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "CourierSettings_shop_key" ON "CourierSettings"("shop");
