import { useCallback, useEffect, useMemo, useState } from 'react';
import { Wrench, Plus, RotateCcw, ChevronRight, ChevronDown, Search, AlertTriangle, CalendarClock } from 'lucide-react';
import { api } from '../api/client';
import { useCommonCodes } from '../hooks/useMasters';
import { FormModal } from '../components/FormModal';
import { FilterField, DateRangeField } from '../components/FilterField';
import { AssetMaintenanceForm } from '../components/AssetMaintenanceForm';
import { MaintenanceProofCell } from '../components/MaintenanceProof';
import { formatNumber } from '../lib/number';
import { Badge } from '../components/ui/Badge';
import {
  pageTitleCls,
  cardCls,
  primaryBtnCls,
  outlineBtnCls,
  inputCls,
  tableWrapCls,
  thCls,
  thNumCls,
  tdCls,
  tdNumCls,
  trCls,
} from '../components/ui/classes';
import type { Asset, AssetMaintenance } from '../types';

const STATUSES = ['요청', '진행중', '완료'];
const show = (v?: string | number | null) => (v == null || v === '' ? '-' : String(v));
const date = (v?: string | null) => (v ? v.slice(0, 10) : '-');

// 한 장비의 이력을 묶어 본다. 나열식 목록은 246줄이라 특정 장비를 찾기 어렵다.
type Group = {
  key: string;
  asset?: Asset;
  rows: AssetMaintenance[];
  lastAt: string; // 마지막 정비일 (완료일 없으면 요청일)
  cost: number; // 누적 비용
  openCnt: number; // 아직 끝나지 않은 건수
  openWhat: string; // 그 미완료가 무엇인지 — 묶음 줄에서 바로 읽히게 한다
  nextDue: string; // 앞으로 가장 가까운 예정일
};

const SORTS = [
  ['last', '마지막 정비일'],
  ['count', '정비 건수'],
  ['cost', '누적 비용'],
  ['assetNo', '자산번호'],
] as const;
type SortKey = (typeof SORTS)[number][0];

const when = (m: AssetMaintenance) => m.completedAt ?? m.requestedAt ?? '';
const PREVIEW = 5; // 펼쳤을 때 먼저 보여 줄 줄 수

// 정비 현황 — 회사자산의 정비 이력을 한 화면에서 보고 등록한다(설계문서 4.관리자 5).
// 운송만 맡고 기록에만 남는 외부 차량은 정비 대상이 아니라 목록에도 선택지에도 넣지 않는다.
// 자산 관리 화면 안 탭으로도 쓰기 때문에 제목줄을 감출 수 있게 한다.
export function MaintenancePage({ embedded = false }: { embedded?: boolean } = {}) {
  const [rows, setRows] = useState<AssetMaintenance[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [status, setStatus] = useState('');
  const [assetType, setAssetType] = useState('');
  const [maintType, setMaintType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [openAssetId, setOpenAssetId] = useState('');
  const [open, setOpen] = useState(false);

  const [view, setView] = useState<'asset' | 'list'>('asset');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>('last');
  const [only, setOnly] = useState<'' | 'open' | 'due'>('');
  const [expanded, setExpanded] = useState<string[]>([]);
  const [showAll, setShowAll] = useState<string[]>([]);

  const { labels: maintTypes } = useCommonCodes('정비 구분');

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (assetType) params.set('assetType', assetType);
    if (maintType) params.set('maintType', maintType);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    api.get<AssetMaintenance[]>(`/api/asset-maintenances?${params.toString()}`).then(setRows);
  }, [status, assetType, maintType, from, to]);

  useEffect(() => {
    load();
    api.get<Asset[]>('/api/assets?isCompany=true').then(setAssets);
  }, [load]);

  const today = new Date().toISOString().slice(0, 10);

  // 장비 검색과 요약 단추는 받아 온 목록 안에서 추린다.
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((m) => {
      if (only === 'open' && m.status === '완료') return false;
      if (only === 'due' && !m.nextDueDate) return false;
      if (!t) return true;
      const a = m.asset;
      return [a?.assetNo, a?.name, a?.vehicle?.plateNo].some((v) => (v ?? '').toLowerCase().includes(t));
    });
  }, [rows, q, only]);

  const totalCost = shown.reduce((sum, r) => sum + Number(r.cost ?? 0), 0);

  const openCnt = rows.filter((m) => m.status !== '완료').length;
  const dueRows = rows.filter((m) => m.nextDueDate && m.nextDueDate.slice(0, 10) >= today);
  const nextDue = dueRows.map((m) => m.nextDueDate!.slice(0, 10)).sort()[0] ?? '';
  const nextDueRow = dueRows.find((m) => m.nextDueDate!.slice(0, 10) === nextDue);

  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const m of shown) {
      const key = m.assetId;
      let g = map.get(key);
      if (!g) {
        g = { key, asset: m.asset, rows: [], lastAt: '', cost: 0, openCnt: 0, openWhat: '', nextDue: '' };
        map.set(key, g);
      }
      g.rows.push(m);
      const w = when(m).slice(0, 10);
      if (w > g.lastAt) g.lastAt = w;
      g.cost += Number(m.cost ?? 0);
      if (m.status !== '완료') g.openCnt += 1;
      const d = m.nextDueDate?.slice(0, 10) ?? '';
      if (d && d >= today && (!g.nextDue || d < g.nextDue)) g.nextDue = d;
    }
    const list = [...map.values()];
    for (const g of list) {
      g.rows.sort((a, b) => {
        const oa = a.status === '완료' ? 1 : 0;
        const ob = b.status === '완료' ? 1 : 0;
        if (oa !== ob) return oa - ob; // 끝나지 않은 것이 먼저
        return when(b).localeCompare(when(a));
      });
      const what = new Map<string, number>();
      for (const m of g.rows) {
        if (m.status === '완료') continue;
        const k = m.symptom?.trim() || m.maintType;
        what.set(k, (what.get(k) ?? 0) + 1);
      }
      g.openWhat = [...what].map(([k, n]) => `${k} ${n}건`).join(' · ');
    }
    const by: Record<SortKey, (a: Group, b: Group) => number> = {
      last: (a, b) => b.lastAt.localeCompare(a.lastAt),
      count: (a, b) => b.rows.length - a.rows.length,
      cost: (a, b) => b.cost - a.cost,
      assetNo: (a, b) => (a.asset?.assetNo ?? '').localeCompare(b.asset?.assetNo ?? ''),
    };
    return list.sort(by[sort]);
  }, [shown, sort, today]);

  const toggle = (arr: string[], set: (v: string[]) => void, key: string) =>
    set(arr.includes(key) ? arr.filter((x) => x !== key) : [...arr, key]);

  const reset = () => {
    setFrom('');
    setTo('');
    setAssetType('');
    setMaintType('');
    setStatus('');
    setQ('');
    setOnly('');
  };

  const viewBtn = (v: 'asset' | 'list', label: string) => (
    <button
      type="button"
      onClick={() => setView(v)}
      className={`rounded px-2.5 py-1 text-[12.5px] ${
        view === v ? 'bg-primary font-semibold text-white' : 'text-text-sub hover:bg-hover'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div>
      <div className="mb-5 flex items-center gap-2">
        {!embedded && (
          <>
            <Wrench size={20} className="text-primary" />
            <h1 className={pageTitleCls}>정비 현황</h1>
          </>
        )}
        <span className={embedded ? 'text-[13px] text-text-sub' : 'ml-1 text-[13px] text-text-sub'}>
          {view === 'asset' ? `${groups.length}대 · ${shown.length}건` : `${shown.length}건`}
        </span>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-1 rounded border border-border p-0.5">
            {viewBtn('asset', '장비별')}
            {viewBtn('list', '전체목록')}
          </div>
          <button type="button" onClick={() => setOpen(true)} className={primaryBtnCls}>
            <Plus size={15} /> 정비 등록
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => setOnly(only === 'open' ? '' : 'open')}
          className={`${cardCls} flex items-center gap-2.5 px-4 py-2.5 text-left ${only === 'open' ? 'border-primary' : ''}`}
        >
          <AlertTriangle size={17} className="text-amber-600" />
          <span className="text-[13px] text-text-sub">아직 끝나지 않은 정비</span>
          <span className="tabular text-[15px] font-bold text-text-strong">{openCnt}건</span>
        </button>
        <button
          type="button"
          onClick={() => setOnly(only === 'due' ? '' : 'due')}
          className={`${cardCls} flex items-center gap-2.5 px-4 py-2.5 text-left ${only === 'due' ? 'border-primary' : ''}`}
        >
          <CalendarClock size={17} className="text-primary" />
          <span className="text-[13px] text-text-sub">다음 예정</span>
          <span className="tabular text-[15px] font-bold text-text-strong">{dueRows.length}건</span>
          {nextDue && (
            <span className="text-[12.5px] text-text-faint">
              가장 가까운 것 {nextDue} {nextDueRow?.asset?.assetNo ?? ''} {nextDueRow?.maintType ?? ''}
            </span>
          )}
        </button>
      </div>

      <div
        className={`${cardCls} mb-4 grid items-end gap-3 p-3 ${
          view === 'asset'
            ? '[grid-template-columns:280px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'
            : '[grid-template-columns:280px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'
        }`}
      >
        <DateRangeField label="정비기간" from={from} to={to} setFrom={setFrom} setTo={setTo} />

        <FilterField label="장비 검색">
          <div className="relative">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-text-faint" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="자산번호 · 자산명 · 차량번호"
              className={`${inputCls} pl-7`}
            />
          </div>
        </FilterField>

        <FilterField label="자산유형">
          <select value={assetType} onChange={(e) => setAssetType(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            <option value="VEHICLE">차량</option>
            <option value="EQUIPMENT">장비</option>
          </select>
        </FilterField>

        <FilterField label="정비구분">
          <select value={maintType} onChange={(e) => setMaintType(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            {maintTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label="상태">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FilterField>

        {view === 'asset' && (
          <FilterField label="정렬">
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={`${inputCls} px-2`}>
              {SORTS.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </FilterField>
        )}

        <button type="button" onClick={reset} className={`${outlineBtnCls} whitespace-nowrap px-3`}>
          <RotateCcw size={15} /> 초기화
        </button>
      </div>

      {view === 'asset' ? (
        <div className={`${tableWrapCls} overflow-x-auto`}>
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-y border-border">
                <th className={thCls}>자산번호</th>
                <th className={thCls}>자산명</th>
                <th className={thCls}>차량번호</th>
                <th className={thNumCls}>정비 건수</th>
                <th className={thCls}>마지막 정비</th>
                <th className={thNumCls}>누적 비용</th>
                <th className={thCls}>미완료</th>
                <th className={thCls}>다음 예정</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const isOpen = expanded.includes(g.key);
                const all = showAll.includes(g.key);
                const list = all ? g.rows : g.rows.slice(0, PREVIEW);
                return [
                  <tr
                    key={g.key}
                    className={`${trCls} cursor-pointer`}
                    onClick={() => toggle(expanded, setExpanded, g.key)}
                  >
                    <td className={`${tdCls} tabular whitespace-nowrap`}>
                      <span className="inline-flex items-center gap-1">
                        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {show(g.asset?.assetNo)}
                      </span>
                    </td>
                    <td className={tdCls}>{show(g.asset?.name)}</td>
                    <td className={`${tdCls} whitespace-nowrap`}>{show(g.asset?.vehicle?.plateNo)}</td>
                    <td className={tdNumCls}>{g.rows.length}</td>
                    <td className={`${tdCls} tabular`}>{g.lastAt || '-'}</td>
                    <td className={tdNumCls}>{formatNumber(g.cost)}</td>
                    <td className={tdCls}>
                      {g.openCnt > 0 ? (
                        <button
                          type="button"
                          title="눌러서 끝나지 않은 정비만 보기"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOnly('open');
                            if (!expanded.includes(g.key)) setExpanded([...expanded, g.key]);
                          }}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap hover:underline"
                        >
                          <Badge tone="amber">{g.openCnt}건</Badge>
                          <span className="text-[12.5px] text-text-sub">{g.openWhat}</span>
                        </button>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className={`${tdCls} tabular`}>{g.nextDue || '-'}</td>
                  </tr>,
                  isOpen && (
                    <tr key={`${g.key}-d`}>
                      <td colSpan={8} className="bg-hover px-4 py-3">
                        <table className="w-full border-collapse">
                          <thead>
                            <tr>
                              <th className={thCls}>정비일</th>
                              <th className={thCls}>정비구분</th>
                              <th className={thCls}>증상/조치</th>
                              <th className={thNumCls}>계기판/가동</th>
                              <th className={thNumCls}>비용</th>
                              <th className={thCls}>증빙</th>
                              <th className={thCls}>다음 예정</th>
                              <th className={thCls}>상태</th>
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((m) => (
                              <tr key={m.id} className={trCls}>
                                <td className={`${tdCls} tabular whitespace-nowrap`}>
                                  {when(m) ? date(when(m)) : <span className="text-amber-700">예정</span>}
                                </td>
                                <td className={`${tdCls} whitespace-nowrap`}>{m.maintType}</td>
                                <td className={tdCls}>
                                  {show(m.action ?? m.symptom)}
                                  {m.status !== '완료' && m.parts && (
                                    <span className="block text-[12px] text-text-faint">{m.parts}</span>
                                  )}
                                </td>
                                <td className={tdNumCls}>
                                  {m.mileageAt != null
                                    ? `${formatNumber(m.mileageAt)} km`
                                    : m.hoursAt != null
                                      ? `${formatNumber(m.hoursAt)} hr`
                                      : '-'}
                                </td>
                                <td className={tdNumCls}>{formatNumber(m.cost)}</td>
                                <td className={tdCls}>
                                  <MaintenanceProofCell maintenance={m} onChanged={load} />
                                </td>
                                <td className={`${tdCls} tabular`}>{date(m.nextDueDate)}</td>
                                <td className={tdCls}>
                                  <Badge tone={m.status === '완료' ? 'green' : 'amber'}>{m.status}</Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {g.rows.length > PREVIEW && (
                          <button
                            type="button"
                            onClick={() => toggle(showAll, setShowAll, g.key)}
                            className="mt-2 text-[12.5px] text-primary hover:underline"
                          >
                            {all ? '접기' : `${g.rows.length - PREVIEW}건 더 보기`}
                          </button>
                        )}
                      </td>
                    </tr>
                  ),
                ];
              })}
              {groups.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[13px] text-text-faint">
                    정비 이력이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
            {groups.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-border bg-hover">
                  <td className={`${tdCls} font-bold text-text-strong`} colSpan={3}>
                    합계 {groups.length}대
                  </td>
                  <td className={`${tdNumCls} font-bold text-text-strong`}>{shown.length}</td>
                  <td className={tdCls} />
                  <td className={`${tdNumCls} font-bold text-text-strong`}>{formatNumber(totalCost)}</td>
                  <td className={tdCls} colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : (
      <div className={`${tableWrapCls} overflow-x-auto`}>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-border">
              <th className={thCls}>자산번호</th>
              <th className={thCls}>자산명</th>
              <th className={thCls}>차량번호</th>
              <th className={thCls}>정비구분</th>
              <th className={thCls}>요청일</th>
              <th className={thCls}>완료일</th>
              <th className={thCls}>업체</th>
              <th className={thCls}>증상/조치</th>
              <th className={thNumCls}>계기판</th>
              <th className={thNumCls}>비용</th>
              <th className={thCls}>증빙</th>
              <th className={thCls}>다음 예정</th>
              <th className={thCls}>상태</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id} className={trCls}>
                <td className={`${tdCls} tabular whitespace-nowrap`}>{show(m.asset?.assetNo)}</td>
                <td className={tdCls}>{show(m.asset?.name)}</td>
                <td className={`${tdCls} whitespace-nowrap`}>{show(m.asset?.vehicle?.plateNo)}</td>
                <td className={tdCls}>{m.maintType}</td>
                <td className={`${tdCls} tabular`}>{date(m.requestedAt)}</td>
                <td className={`${tdCls} tabular`}>{date(m.completedAt)}</td>
                <td className={tdCls}>{show(m.vendor?.name)}</td>
                <td className={tdCls}>{show(m.action ?? m.symptom)}</td>
                <td className={tdNumCls}>{formatNumber(m.mileageAt)}</td>
                <td className={tdNumCls}>{formatNumber(m.cost)}</td>
                <td className={tdCls}>
                  <MaintenanceProofCell maintenance={m} onChanged={load} />
                </td>
                <td className={`${tdCls} tabular`}>{date(m.nextDueDate)}</td>
                <td className={tdCls}>
                  <Badge tone={m.status === '완료' ? 'green' : 'amber'}>{m.status}</Badge>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={13} className="py-10 text-center text-[13px] text-text-faint">
                  정비 이력이 없습니다.
                </td>
              </tr>
            )}
          </tbody>
          {shown.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-border bg-hover">
                <td className={`${tdCls} font-bold text-text-strong`} colSpan={9}>
                  합계
                </td>
                <td className={`${tdNumCls} font-bold text-text-strong`}>{formatNumber(totalCost)}</td>
                <td className={tdCls} colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      )}

      {open && (
        <FormModal title="정비 등록" icon={Wrench} onClose={() => setOpen(false)}>
          <div className="mb-3">
            <label className="mb-1.5 block text-[13px] font-semibold text-text-mid">자산 (회사자산만)</label>
            <select value={openAssetId} onChange={(e) => setOpenAssetId(e.target.value)} className={`${inputCls} max-w-[360px]`}>
              <option value="">선택</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {/* 엑셀 일괄 등록에서 관리번호·자산명이 비어 차량번호로 채워진 자산은
                      세 칸이 같아 「103호8494 103호8494 (103호8494)」로 보였다 — 같은 값은 한 번만. */}
                  {a.assetNo}
                  {a.name && a.name !== a.assetNo ? ` ${a.name}` : ''}
                  {a.vehicle?.plateNo && a.vehicle.plateNo !== a.assetNo && a.vehicle.plateNo !== a.name
                    ? ` (${a.vehicle.plateNo})`
                    : ''}
                </option>
              ))}
            </select>
          </div>

          {assets.length === 0 && (
            <p className="mb-3 text-[12.5px] text-text-faint">
              등록된 회사자산이 없습니다. 자산 관리에서 자산구분을 회사자산으로 등록한 뒤 정비를 남기세요.
            </p>
          )}

          {openAssetId ? (
            <AssetMaintenanceForm
              assetId={openAssetId}
              onDone={() => {
                setOpen(false);
                setOpenAssetId('');
                load();
              }}
              onCancel={() => setOpen(false)}
            />
          ) : (
            <p className="text-[13px] text-text-faint">먼저 자산을 선택하세요.</p>
          )}
        </FormModal>
      )}
    </div>
  );
}
