import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { getInventorySnapshot, getInventoryEntries, getInventoryValuation } from '../lib/inventory.js';
import { toISO } from '../lib/date.js';

const router = Router();

router.get('/snapshot', async (req, res) => {
  const { projectId, itemCode } = req.query;
  const rows = await getInventorySnapshot({ projectId, itemCode });
  res.json(rows);
});

// 재고 변동 원장 드릴다운 (S-HPWLTV)
router.get('/snapshot/:projectId/:itemCode/entries', async (req, res) => {
  const { projectId, itemCode } = req.params;
  const entries = await getInventoryEntries(projectId, itemCode);
  res.json(entries);
});

// 묶음(품목 분류)별 평균단가 — 보고 고친다(요청 2026-11-13).
// 품목마다 단가를 넣기 어려워, 묶음 하나로 그 안의 품목을 모두 평가하는 길이다.
router.get('/group-prices', async (_req, res) => {
  const rows = await prisma.itemGroupPrice.findMany({ orderBy: { category: 'asc' } });
  res.json(rows.map((r) => ({ ...r, price: Number(r.price) })));
});

router.put('/group-prices/:category', async (req, res) => {
  const price = Number(req.body?.price);
  if (!Number.isFinite(price) || price < 0) {
    return res.status(400).json({ error: '단가는 0 이상의 숫자로 적어 주세요.' });
  }
  const row = await prisma.itemGroupPrice.upsert({
    where: { category: req.params.category },
    update: { price, memo: req.body?.memo ?? null },
    create: { category: req.params.category, price, memo: req.body?.memo ?? null },
  });
  res.json({ ...row, price: Number(row.price) });
});

// 품목 기준단가를 재고평가 화면에서 바로 고친다 —
// 「보이는 데이터에서 기준단가를 누르면 쓰는 란이 뜨면 좋겠다」는 말씀에 따른 것이다.
router.put('/item-price/:itemCode', async (req, res) => {
  const raw = req.body?.basePrice;
  const price = raw === null || raw === '' ? null : Number(raw);
  if (price !== null && (!Number.isFinite(price) || price < 0)) {
    return res.status(400).json({ error: '단가는 0 이상의 숫자로 적어 주세요.' });
  }
  try {
    const row = await prisma.itemMaster.update({
      where: { itemCode: req.params.itemCode },
      data: { basePrice: price },
      select: { itemCode: true, itemName: true, basePrice: true },
    });
    res.json({ ...row, basePrice: row.basePrice == null ? null : Number(row.basePrice) });
  } catch {
    res.status(404).json({ error: '품목을 찾지 못했습니다.' });
  }
});

router.get('/valuation', async (req, res) => {
  const { projectId, asOf } = req.query;
  const result = await getInventoryValuation({ projectId, asOf });
  res.json(result);
});

// 품목 단가 등록 (전체 적용 또는 특정 차수 적용) — S-YZTHIZ
router.post('/prices', async (req, res) => {
  const { itemCode, price, projectId, effectiveDate } = req.body;
  if (!itemCode || price == null || !effectiveDate) {
    return res.status(400).json({ error: 'itemCode, price, effectiveDate는 필수입니다.' });
  }
  const entry = await prisma.itemPriceHistory.create({
    data: { itemCode, price, projectId: projectId || null, effectiveDate: toISO(effectiveDate) },
  });
  res.status(201).json(entry);
});

router.get('/prices', async (req, res) => {
  const { itemCode } = req.query;
  const rows = await prisma.itemPriceHistory.findMany({
    where: itemCode ? { itemCode } : undefined,
    include: { project: true },
    orderBy: { effectiveDate: 'desc' },
  });
  res.json(rows);
});

// 프로젝트별 진행 — 들어온 양 대비 나간 양과 진행률(리뷰 12/17 #1).
// 품목별 대조는 실제와 안 맞아(덩어리로 사서 해체, 여러 현장 것이 섞여 출고) 프로젝트 단위로만 본다.
// 재고 원장에서 읽는다. 출고 분할은 원장에 프로젝트별로 나뉘어 들어가 있어 그대로 맞는다.
// 폐기물은 재고와 따로 관리하므로 뺀다. 이동·조정·선별은 「기타」로 묶어 남은 양에만 더한다.
// 마이너스 남은 양은 이 방식에서 정상 결과다 — 그대로 보여 준다.
router.get('/project-progress', async (req, res) => {
  const { from, to, status } = req.query;
  const ledgerDate = {};
  if (from) ledgerDate.gte = new Date(`${from}T00:00:00+09:00`);
  if (to) ledgerDate.lt = new Date(new Date(`${to}T00:00:00+09:00`).getTime() + 86400000);
  const rows = await prisma.inventoryLedger.groupBy({
    by: ['projectId', 'refType', 'direction'],
    where: {
      ...(from || to ? { ledgerDate } : {}),
      // 출처가 빈 줄까지 빠지지 않게 OR로 둔다(NOT IN은 빈 값도 함께 빼 버린다).
      OR: [{ refType: null }, { refType: { notIn: ['waste_inbound', 'waste_outbound'] } }],
      ...(status ? { project: { status } } : {}),
    },
    _sum: { weight: true },
  });
  const ids = [...new Set(rows.map((r) => r.projectId))];
  const projects = await prisma.project.findMany({
    where: { id: { in: ids } },
    select: { id: true, roundName: true, siteName: true, status: true, startDate: true, endDate: true },
  });
  const byId = new Map(
    projects.map((p) => [p.id, { ...p, inbound: 0, outbound: 0, other: 0 }]),
  );
  for (const r of rows) {
    const p = byId.get(r.projectId);
    if (!p) continue;
    const w = Number(r._sum.weight ?? 0);
    const signed = r.direction === 'OUT' ? -w : w;
    if (r.refType === 'inbound' && r.direction === 'IN') p.inbound += w;
    else if (r.refType === 'outbound_sale' && r.direction === 'OUT') p.outbound += w;
    else p.other += signed;
  }
  const list = [...byId.values()]
    .map((p) => ({
      projectId: p.id,
      projectName: p.roundName,
      siteName: p.siteName,
      status: p.status,
      startDate: p.startDate,
      endDate: p.endDate,
      inbound: p.inbound,
      outbound: p.outbound,
      other: p.other,
      remaining: p.inbound - p.outbound + p.other,
      rate: p.inbound > 0 ? (p.outbound / p.inbound) * 100 : null,
    }))
    .sort((a, b) => b.inbound - a.inbound);
  const sum = (k) => list.reduce((a, r) => a + r[k], 0);
  const totals = { inbound: sum('inbound'), outbound: sum('outbound'), other: sum('other'), remaining: sum('remaining') };
  totals.rate = totals.inbound > 0 ? (totals.outbound / totals.inbound) * 100 : null;
  res.json({ rows: list, totals });
});

export default router;
