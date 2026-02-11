-- CreateTable
CREATE TABLE "VoiceProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "content" TEXT NOT NULL,
    "samples" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Theme" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "narrative" TEXT NOT NULL,
    "supportingCalls" TEXT NOT NULL DEFAULT '[]',
    "angle" TEXT NOT NULL DEFAULT '',
    "tags" TEXT NOT NULL DEFAULT '[]',
    "qualityScore" INTEGER NOT NULL DEFAULT 3,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Call" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "grainId" TEXT,
    "title" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "participants" TEXT NOT NULL DEFAULT '',
    "rawTranscript" TEXT NOT NULL DEFAULT '',
    "digest" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Call" ("createdAt", "date", "grainId", "id", "participants", "rawTranscript", "status", "title", "updatedAt") SELECT "createdAt", "date", "grainId", "id", "participants", "rawTranscript", "status", "title", "updatedAt" FROM "Call";
DROP TABLE "Call";
ALTER TABLE "new_Call" RENAME TO "Call";
CREATE UNIQUE INDEX "Call_grainId_key" ON "Call"("grainId");
CREATE TABLE "new_PostDraft" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT,
    "themeId" TEXT,
    "tone" TEXT NOT NULL DEFAULT 'default',
    "content" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PostDraft_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "Idea" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PostDraft_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "Theme" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_PostDraft" ("content", "createdAt", "id", "ideaId", "tone") SELECT "content", "createdAt", "id", "ideaId", "tone" FROM "PostDraft";
DROP TABLE "PostDraft";
ALTER TABLE "new_PostDraft" RENAME TO "PostDraft";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
