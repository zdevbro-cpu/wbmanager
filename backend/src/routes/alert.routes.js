import { Router } from 'express';
import { prisma } from '../lib/prisma.js';

const router = Router();

// 폐기물 미신고/미기재 건 알림 목록 (S-FPMCPT)
router.get('/waste-unreported', async (req, res) => {
  const { projectId } = req.query;
  const rows = await prisma.wasteOutbound.findMany({
    where: {
      ...(projectId ? { projectId } : {}),
      OR: [{ olbaroReported: false }, { handoverDate: null }],
    },
    include: { project: true, buyer: true, item: true },
    orderBy: { outboundDate: 'desc' },
  });
  res.json(rows);
});

function daysUntil(date) {
  const ms = new Date(date).getTime() - Date.now();
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

// 차량검사/자격증 만료 임박·초과 알림 (S-EXJICM)
router.get('/expiring', async (req, res) => {
  const threshold = Number(req.query.days ?? 30);

  const [vehicles, certs, trainings, assetSchedules] = await Promise.all([
    prisma.vehicle.findMany({ where: { inspectionExpiry: { not: null } } }),
    prisma.employeeCertification.findMany({
      where: { expiryDate: { not: null } },
      include: { employee: true },
    }),
    // 의무·보수 교육의 다음 예정일도 같은 기준으로 알린다.
    prisma.employeeTraining.findMany({
      where: { nextDueDate: { not: null } },
      include: { employee: true },
    }),
    // 자산 일정(보험만료/정기검사/점검/교정/리스만료) — 설계문서상 알림 소스는 asset_schedule 하나로 통합
    prisma.assetSchedule.findMany({ where: { status: { not: '완료' } }, include: { asset: true } }),
  ]);

  // 같은 자격증·같은 교육이 갱신되며 여러 행으로 쌓이므로, 이름별 최신 1건만 알림 대상으로 둔다.
  const latestBy = (rows, keyOf, dateOf) => {
    const map = new Map();
    for (const r of rows) {
      const key = keyOf(r);
      const prev = map.get(key);
      if (!prev || new Date(dateOf(r)) > new Date(dateOf(prev))) map.set(key, r);
    }
    return [...map.values()];
  };

  const latestCerts = latestBy(certs, (c) => `${c.employeeId}|${c.certName}`, (c) => c.expiryDate);
  const latestTrainings = latestBy(trainings, (t) => `${t.employeeId}|${t.trainingName}`, (t) => t.nextDueDate);

  const items = [
    ...vehicles.map((v) => ({
      type: 'vehicle_inspection',
      targetId: v.id,
      targetName: v.vehicleNo,
      expiryDate: v.inspectionExpiry,
      daysLeft: daysUntil(v.inspectionExpiry),
    })),
    ...latestCerts.map((c) => ({
      type: 'certification',
      targetId: c.id,
      targetName: `${c.employee?.name ?? ''} - ${c.certName}`,
      expiryDate: c.expiryDate,
      daysLeft: daysUntil(c.expiryDate),
    })),
    ...latestTrainings.map((t) => ({
      type: 'training',
      targetId: t.id,
      targetName: `${t.employee?.name ?? ''} - ${t.trainingName}${t.trainingType ? ` (${t.trainingType}교육)` : ''}`,
      expiryDate: t.nextDueDate,
      daysLeft: daysUntil(t.nextDueDate),
    })),
    ...assetSchedules.map((s) => ({
      type: 'asset_schedule',
      targetId: s.id,
      targetName: `${s.asset?.assetNo ?? ''} ${s.asset?.name ?? ''} - ${s.scheduleType}`,
      expiryDate: s.dueDate,
      daysLeft: daysUntil(s.dueDate),
    })),
  ]
    .filter((i) => i.daysLeft <= threshold)
    .map((i) => ({ ...i, status: i.daysLeft < 0 ? 'overdue' : 'imminent' }))
    .sort((a, b) => a.daysLeft - b.daysLeft);

  res.json({
    threshold,
    overdue: items.filter((i) => i.status === 'overdue'),
    imminent: items.filter((i) => i.status === 'imminent'),
  });
});

// 오늘의 알림 — 위쪽 종 아이콘과 하루 한 번 팝업에 쓴다(리뷰 12/17 #11).
// 오늘 적용되는 단가 공지, 30일 안에 끝나는 보험, 7일 안의 정비 예정을 모은다. 이미 지난 것도 넣는다.
// 받는 사람은 관리자와 운영자만이다. 다른 계층에는 빈 목록을 준다.
const ALERT_DAYS = { insurance: 30, maintenance: 7 };
const canSeeTodayAlerts = (u) => u?.role === 'admin' || u?.roleKey === 'operator';
const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const dayOf = (d) => new Date(new Date(d).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const daysFrom = (today, d) => Math.round((Date.parse(dayOf(d)) - Date.parse(today)) / 86400000);

router.get('/today', async (req, res) => {
  if (!canSeeTodayAlerts(req.appUser)) return res.json({ allowed: false, today: kstToday(), items: [] });
  const today = kstToday();
  const start = new Date(`${today}T00:00:00+09:00`);
  const end = new Date(start.getTime() + 86400000);
  const until = (days) => new Date(start.getTime() + (days + 1) * 86400000);

  const [notices, schedules, vehicles] = await Promise.all([
    prisma.priceNotice.findMany({
      where: { noticeDate: { gte: start, lt: end } },
      include: { vendor: { select: { name: true } }, targetVendorItem: { select: { vendorItemName: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.assetSchedule.findMany({
      where: {
        NOT: { status: '완료' },
        OR: [
          { scheduleType: '보험만료', dueDate: { lt: until(ALERT_DAYS.insurance) } },
          { scheduleType: { in: ['정기점검', '정기검사'] }, dueDate: { lt: until(ALERT_DAYS.maintenance) } },
        ],
      },
      include: { asset: { select: { id: true, assetNo: true, name: true, status: true } } },
    }),
    prisma.assetVehicle.findMany({
      where: { insuranceEnd: { not: null, lt: until(ALERT_DAYS.insurance) } },
      include: { asset: { select: { id: true, assetNo: true, name: true, status: true } } },
    }),
  ]);

  const items = [];
  for (const n of notices) {
    const amt = Number(n.adjustAmount);
    const target = n.scope === '지정' ? (n.targetVendorItem?.vendorItemName ?? '지정 품목') : '전품목';
    items.push({
      kind: 'notice',
      id: n.id,
      title: `${n.vendor?.name ?? ''} 단가 공지`,
      // 「전품목 ○% 인하」처럼 금액 없이 내용만 알리는 공지는 조정금액을 0으로 두므로 금액을 빼고 내용만 보인다.
      detail: [
        `${n.series ? `${n.series} · ` : ''}${target}${amt ? ` ${amt > 0 ? '+' : ''}${amt.toLocaleString()}원/kg` : ''}`,
        n.content,
      ]
        .filter(Boolean)
        .join(' — '),
      date: today,
      daysLeft: 0,
      applied: Boolean(n.appliedAt),
      link: '/prices?tab=notice',
    });
  }
  // 보험은 자산 일정과 차량 정보 양쪽에 적혀 있을 수 있다. 같은 자산·같은 날이면 한 줄로 친다.
  const seen = new Set();
  const gone = (a) => !a || ['매각', '폐기', '분실'].includes(a.status);
  for (const s of schedules) {
    if (gone(s.asset)) continue;
    const kind = s.scheduleType === '보험만료' ? 'insurance' : 'maintenance';
    const date = dayOf(s.dueDate);
    if (kind === 'insurance') seen.add(`${s.assetId}|${date}`);
    items.push({
      kind,
      id: s.id,
      title: `${s.asset?.assetNo ?? ''} ${s.asset?.name ?? ''}`.trim(),
      detail: kind === 'insurance' ? '보험 만기' : `${s.scheduleType} 예정`,
      date,
      daysLeft: daysFrom(today, s.dueDate),
      link: `/assets?asset=${s.assetId}`,
    });
  }
  for (const v of vehicles) {
    if (gone(v.asset)) continue;
    const date = dayOf(v.insuranceEnd);
    if (seen.has(`${v.assetId}|${date}`)) continue;
    items.push({
      kind: 'insurance',
      id: `veh-${v.assetId}`,
      title: `${v.asset.assetNo ?? ''} ${v.asset.name ?? ''}`.trim(),
      detail: '보험 만기',
      date,
      daysLeft: daysFrom(today, v.insuranceEnd),
      link: `/assets?asset=${v.assetId}`,
    });
  }
  const order = { notice: 0, insurance: 1, maintenance: 2 };
  items.sort((a, b) => order[a.kind] - order[b.kind] || a.daysLeft - b.daysLeft);
  res.json({ allowed: true, today, days: ALERT_DAYS, items });
});

export default router;
