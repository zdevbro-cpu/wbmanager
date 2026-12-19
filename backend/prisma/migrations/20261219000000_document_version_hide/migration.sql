-- 이전 버전 숨기기 — 목록에서만 빼고 기록은 남긴다. 칸만 추가하고 기존 자료는 건드리지 않는다.
ALTER TABLE "document_version" ADD COLUMN "deleted_at" TIMESTAMP(3);
ALTER TABLE "document_version" ADD COLUMN "deleted_by" TEXT;
