-- 계량증명서 한 장을 여러 프로젝트로 나눈 입고 건을 묶는 칸. 기존 행은 비워 둔다.
ALTER TABLE "inbound" ADD COLUMN "split_group_id" TEXT;
