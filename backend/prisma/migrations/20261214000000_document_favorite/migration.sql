-- 즐겨찾기 — 자주 보는 문서를 사람마다 따로 표시해 둔다. 추가만 하고 기존 자료는 건드리지 않는다.
CREATE TABLE "document_favorite" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_favorite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_favorite_document_id_user_id_key" ON "document_favorite"("document_id", "user_id");
CREATE INDEX "document_favorite_user_id_idx" ON "document_favorite"("user_id");

ALTER TABLE "document_favorite" ADD CONSTRAINT "document_favorite_document_id_fkey"
    FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_favorite" ADD CONSTRAINT "document_favorite_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
