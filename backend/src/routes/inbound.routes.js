import { Router } from 'express';
import { randomUUID } from 'crypto';
import { prisma } from '../lib/prisma.js';
import { postInboundLedger } from '../lib/ledger.js';
import { syncTransport } from '../lib/transportSync.js';
import { toISO } from '../lib/date.js';
import { rememberCodes } from '../lib/rememberCodes.js';
import { rememberDriver } from '../lib/rememberDriver.js';

const router = Router();

// 폼에서 온 값만 반영한다. 관계·시스템 컬럼은 덮어쓰지 않는다.
const OMIT = ['id', 'createdAt', 'deletedAt', 'project', 'item', 'buyer', 'attachments', 'splitGroupId'];
const editable = (body) => Object.fromEntries(Object.entries(body).filter(([k]) => !OMIT.includes(k)));

router.get('/', async (req, res) => {
  const { projectId, from, to, vehicleType, vehicleNo, driverName, itemCode } = req.query;
  // 임시저장만 보거나(true), 정상등록만 보거나(false). 없으면 둘 다 본다.
  const draft = req.query.draft;
  const range = {};
  if (from) range.gte = new Date(from);
  if (to) range.lte = new Date(to);

  const inbounds = await prisma.inbound.findMany({
    where: {
      deletedAt: null,
      ...(draft === 'true' ? { isDraft: true } : draft === 'false' ? { isDraft: false } : {}),
      ...(projectId ? { projectId } : {}),
      ...(Object.keys(range).length ? { inboundDate: range } : {}),
      ...(vehicleType ? { vehicleType } : {}),
      ...(vehicleNo ? { vehicleNo } : {}),
      ...(driverName ? { driverName } : {}),
      ...(itemCode ? { itemCode } : {}),
    },
    include: { project: true, item: true, attachments: true },
    // 등록한 차례대로 본다(요청 2026-11-13). 같은 날 여러 건이 섞이지 않게
    // 날짜가 아니라 등록 시각을 기준으로 둔다.
    orderBy: { createdAt: 'desc' },
  });
  res.json(inbounds);
});

// 소프트 삭제. 재고원장은 파생 데이터라 참조 행을 지워 재고가 부풀지 않게 한다.
router.delete('/:id', async (req, res) => {
  const deleted = await prisma.$transaction(async (tx) => {
    await tx.inventoryLedger.deleteMany({ where: { refType: 'inbound', refId: req.params.id } });
    return tx.inbound.update({ where: { id: req.params.id }, data: { deletedAt: new Date() } });
  });
  res.json(deleted);
});

router.post('/', async (req, res) => {
  const { projectId, inboundDate, grossWeight, tareWeight, lossWeight, stockWeight } = req.body;

  if (!projectId || !inboundDate || grossWeight == null || tareWeight == null) {
    return res.status(400).json({ error: 'projectId, inboundDate, grossWeight, tareWeight는 필수입니다.' });
  }
  if (Number(grossWeight) < 0 || Number(tareWeight) < 0 || Number(lossWeight ?? 0) < 0) {
    return res.status(400).json({ error: '중량은 0 이상이어야 합니다.' });
  }
  if (Number(grossWeight) < Number(tareWeight)) {
    return res.status(400).json({ error: '만차중량은 공차중량보다 작을 수 없습니다.' });
  }

  // 입고량 = 총중량 - 공차중량 - 감량 (원본 엑셀 `스크랩입고량` 시트 / ecount 구매입력 기준)
  const netWeight = Number(grossWeight) - Number(tareWeight) - Number(lossWeight ?? 0);
  if (netWeight < 0) {
    return res.status(400).json({ error: '감량이 과다합니다. 입고량이 음수가 됩니다.' });
  }

  // 재고반영중량은 ecount 필수 항목 — 미입력 시 입고량과 동기화한다. (S-KZSNZB)
  const stock = stockWeight ?? netWeight;

  const inbound = await prisma.$transaction(async (tx) => {
    const created = await tx.inbound.create({
      data: { ...req.body, createdById: req.appUser?.id ?? null, netWeight, stockWeight: stock, inboundDate: toISO(inboundDate) },
    });
    // 재고 = 입고 - 출고 (갑지 기준). 품목 미선택 건은 미분류 품목으로 계상해 누락을 막는다.
    await postInboundLedger(
      {
        projectId,
        itemCode: req.body.itemCode,
        weight: stock,
        ledgerDate: toISO(inboundDate),
        refType: 'inbound',
        refId: created.id,
      },
      tx,
    );
    // 이 건에 적은 운반비를 운반비 표에 한 줄로 남긴다(리뷰회의 5-6).
    await syncTransport(tx, 'inboundId', created, {
      date: created.inboundDate,
      origin: created.loadingPoint ?? null,
      destination: created.unloadingPoint ?? null,
      weight: netWeight,
      cost: created.transportCost,
      tax: created.transportTax,
    });
    return created;
  });

  await rememberCodes([['하차지', req.body.unloadingPoint]]);
  await rememberDriver(req.body.driverName, req.body.driverPhone);
  res.status(201).json(inbound);
});

// 계량증명서 한 장을 여러 프로젝트로 나눠 넣는다(리뷰회의 12/17 #2).
// 화면이 프로젝트별 입고량(kg)을 정해 보내면, 총중량·공차·감량·재고반영중량·운반비·세액을
// 같은 비율로 나눠 프로젝트 수만큼 입고 기록을 만든다. 끝수는 마지막 줄에 붙인다.
// 모두 같은 splitGroupId 를 갖고, 하나라도 실패하면 전부 되돌린다.
router.post('/split', async (req, res) => {
  const { shares, ...base } = req.body;
  const { inboundDate, grossWeight, tareWeight, lossWeight, stockWeight } = base;

  if (!Array.isArray(shares) || shares.length < 2) {
    return res.status(400).json({ error: '분배할 프로젝트를 두 곳 이상 정하세요.' });
  }
  if (!inboundDate || grossWeight == null || tareWeight == null) {
    return res.status(400).json({ error: 'inboundDate, grossWeight, tareWeight는 필수입니다.' });
  }
  if (Number(grossWeight) < 0 || Number(tareWeight) < 0 || Number(lossWeight ?? 0) < 0) {
    return res.status(400).json({ error: '중량은 0 이상이어야 합니다.' });
  }
  if (Number(grossWeight) < Number(tareWeight)) {
    return res.status(400).json({ error: '만차중량은 공차중량보다 작을 수 없습니다.' });
  }
  const net = Number(grossWeight) - Number(tareWeight) - Number(lossWeight ?? 0);
  if (net <= 0) {
    return res.status(400).json({ error: '입고량이 0보다 커야 나눌 수 있습니다.' });
  }
  const ids = shares.map((x) => x?.projectId);
  if (ids.some((x) => !x)) return res.status(400).json({ error: '분배할 프로젝트를 모두 고르세요.' });
  if (new Set(ids).size !== ids.length) return res.status(400).json({ error: '같은 프로젝트가 두 번 들어 있습니다.' });
  const parts = shares.map((x) => Number(x.netWeight));
  if (parts.some((w) => !Number.isFinite(w) || w <= 0)) {
    return res.status(400).json({ error: '프로젝트마다 0보다 큰 양을 정하세요.' });
  }
  const partSum = parts.reduce((a, b) => a + b, 0);
  if (Math.abs(partSum - net) > 0.0005) {
    return res.status(400).json({ error: `나눈 양의 합(${partSum})이 입고량(${net})과 다릅니다.` });
  }

  // 정수로 들어온 중량은 정수로 나눈다. 소수가 섞이면 소수 셋째 자리까지.
  const wholeKg = [grossWeight, tareWeight, lossWeight ?? 0, ...parts].every((v) => Number.isInteger(Number(v)));
  const roundW = (v) => (wholeKg ? Math.round(v) : Math.round(v * 1000) / 1000);
  const roundWon = (v) => Math.round(v);
  // 전체 값을 입고량 비율대로 나누고, 끝수는 마지막 줄이 받는다.
  const divide = (total, round) => {
    if (total == null || total === '') return parts.map(() => undefined);
    const t = Number(total);
    const out = parts.map((w) => round((t * w) / net));
    out[out.length - 1] = round(t - out.slice(0, -1).reduce((a, b) => a + b, 0));
    return out;
  };
  const tares = divide(tareWeight, roundW);
  const losses = divide(lossWeight, roundW);
  const stocks = stockWeight != null && stockWeight !== '' ? divide(stockWeight, roundW) : parts;
  const costs = divide(base.transportCost, roundWon);
  const taxes = divide(base.transportTax, roundWon);

  const splitGroupId = randomUUID();
  const rows = await prisma.$transaction(async (tx) => {
    const made = [];
    for (let i = 0; i < parts.length; i += 1) {
      const tare = tares[i];
      const loss = losses[i];
      // 총중량 = 입고량 + 공차 + 감량 — 줄마다 계산식이 맞고, 합계도 원래 총중량과 같다.
      const gross = roundW(parts[i] + tare + (loss ?? 0));
      const created = await tx.inbound.create({
        data: {
          ...base,
          projectId: shares[i].projectId,
          grossWeight: gross,
          tareWeight: tare,
          lossWeight: loss,
          netWeight: parts[i],
          stockWeight: stocks[i],
          transportCost: costs[i],
          transportTax: taxes[i],
          splitGroupId,
          createdById: req.appUser?.id ?? null,
          inboundDate: toISO(inboundDate),
        },
      });
      await postInboundLedger(
        {
          projectId: created.projectId,
          itemCode: created.itemCode,
          weight: stocks[i],
          ledgerDate: created.inboundDate,
          refType: 'inbound',
          refId: created.id,
        },
        tx,
      );
      await syncTransport(tx, 'inboundId', created, {
        date: created.inboundDate,
        origin: created.loadingPoint ?? null,
        destination: created.unloadingPoint ?? null,
        weight: parts[i],
        cost: created.transportCost,
        tax: created.transportTax,
      });
      made.push(created);
    }
    return made;
  });

  await rememberCodes([['하차지', base.unloadingPoint]]);
  await rememberDriver(base.driverName, base.driverPhone);
  res.status(201).json({ splitGroupId, rows });
});

// 등록 후 정정. 중량·품목·프로젝트가 바뀌면 재고원장을 다시 계상한다.
router.patch('/:id', async (req, res) => {
  const existing = await prisma.inbound.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!existing) return res.status(404).json({ error: 'not found' });

  const patch = editable(req.body);
  const merged = { ...existing, ...patch };

  if (Number(merged.grossWeight) < 0 || Number(merged.tareWeight) < 0 || Number(merged.lossWeight ?? 0) < 0) {
    return res.status(400).json({ error: '중량은 0 이상이어야 합니다.' });
  }
  if (Number(merged.grossWeight) < Number(merged.tareWeight)) {
    return res.status(400).json({ error: '만차중량은 공차중량보다 작을 수 없습니다.' });
  }

  const netWeight = Number(merged.grossWeight) - Number(merged.tareWeight) - Number(merged.lossWeight ?? 0);
  if (netWeight < 0) {
    return res.status(400).json({ error: '감량이 과다합니다. 입고량이 음수가 됩니다.' });
  }
  const stock = patch.stockWeight ?? netWeight;
  const inboundDate = patch.inboundDate ? toISO(patch.inboundDate) : existing.inboundDate;

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.inbound.update({
      where: { id: req.params.id },
      data: { ...patch, netWeight, stockWeight: stock, inboundDate },
    });
    await tx.inventoryLedger.deleteMany({ where: { refType: 'inbound', refId: row.id } });
    await postInboundLedger(
      {
        projectId: row.projectId,
        itemCode: row.itemCode,
        weight: stock,
        ledgerDate: row.inboundDate,
        refType: 'inbound',
        refId: row.id,
      },
      tx,
    );
    await syncTransport(tx, 'inboundId', row, {
      date: row.inboundDate,
      origin: row.loadingPoint ?? null,
      destination: row.unloadingPoint ?? null,
      weight: netWeight,
      cost: row.transportCost,
      tax: row.transportTax,
    });
    return row;
  });

  await rememberCodes([['하차지', patch.unloadingPoint]]);
  await rememberDriver(patch.driverName, patch.driverPhone);
  res.json(updated);
});

export default router;
