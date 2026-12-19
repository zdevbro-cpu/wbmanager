import { Fragment, useCallback, useEffect, useState } from 'react';
import { CheckCheck, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';
import { DateField } from '../ui/DateField';
import { formatNumber } from '../../lib/number';
import {
  cardPadCls,
  primaryBtnCls,
  outlineBtnCls,
  inputCls,
  tableWrapCls,
  thCls,
  thNumCls,
  tdCls,
  tdNumCls,
  trCls,
} from '../ui/classes';

// 출고 실적에서 단가를 확정해 단가 내역으로 올린다 (요청 2026-11-13).
//
// 「출고현황을 입력했고 입금도 다 적은 경우는 단가가 확정이므로 적용버튼을 누르면
//  내역에 들어가고 같은 날짜 중복 업체와 품목은 제외」 — 그 말씀대로 만들었다.
// 입금이 끝난 건만 확정으로 보고, 겹치면 나중에 넣은 것을 남긴다.

type Status = 'same' | 'new' | 'changed' | 'newItem';
interface Row {
  key: string;
  vendorName: string | null;
  itemName: string | null;
  day: string;
  price: number;
  // 근거와 상태 — 무엇이 이미 들어가 있고 무엇이 바뀌는지 (고객 의견 2026-12-15).
  // 서버가 먼저 배포되지 않았을 때도 화면이 깨지지 않게 모두 없을 수 있다고 본다.
  outboundCount?: number;
  settledWeight?: number;
  paidDate?: string | null;
  projects?: string[];
  otherPrices?: number[];
  currentPrice?: number | null;
  status?: Status;
  sources?: Source[];
}
interface Source {
  id: string;
  day: string;
  vehicleNo: string | null;
  settledWeight: number;
  price: number;
  paidDate: string;
  project: string | null;
  used: boolean;
}
interface Dropped {
  id: string;
  사유: string;
  day?: string;
  vendorName?: string | null;
  itemName?: string | null;
  price?: number | null;
}
interface Preview {
  rows: Row[];
  dropped: Dropped[];
  올릴것: number;
  뺀것: number;
}

export function ConfirmFromOutbound() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<Preview | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [showDropped, setShowDropped] = useState(false);
  // 이미 같은 값으로 반영된 줄은 기본으로 숨긴다(리뷰 12/17 #12). 눌러서 펼쳐 볼 수 있다.
  const [showSame, setShowSame] = useState(false);
  // 「출고 N건」을 눌러 펼친 줄.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggleOpen = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    setNote('');
    api.get<Preview>(`/api/prices/confirmable?${params.toString()}`).then((r) => {
      setData(r);
      // 이미 같은 값으로 들어가 있는 건은 다시 올릴 필요가 없으니 처음부터 빼 둔다.
      setOff(new Set(r.rows.filter((x) => x.status === 'same').map((x) => x.key)));
    });
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const picked = (data?.rows ?? []).filter((r) => !off.has(r.key));
  const countOf = (st: Status) => (data?.rows ?? []).filter((r) => r.status === st).length;
  const visibleRows = (data?.rows ?? []).filter((r) => showSame || r.status !== 'same');

  const apply = async () => {
    if (picked.length === 0) return;
    if (!window.confirm(`${picked.length}건을 단가 내역에 올립니다.\n같은 날짜·업체·품목이 이미 있으면 이 값으로 바뀝니다.`)) return;
    setBusy(true);
    try {
      const r = await api.post<{ 추가: number; 수정: number }>('/api/prices/confirm', {
        from: from || undefined,
        to: to || undefined,
        keys: picked.map((x) => x.key),
      });
      setNote(`단가 내역에 올렸습니다 — 새로 ${r.추가}건, 고친 것 ${r.수정}건.`);
      load();
    } catch (e) {
      setNote(e instanceof Error ? e.message : '올리지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cardPadCls}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <CheckCheck size={16} className="text-primary" />
        <span className="text-[14px] font-bold text-text-strong">출고에서 단가 확정하기</span>
        <span className="text-[12.5px] text-text-faint">
          출고를 적고 입금까지 받은 건만 올립니다. 같은 날짜 · 업체 · 품목이 겹치면 나중 것을 남깁니다.
        </span>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <DateField value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} w-[150px] px-2`} />
        <span className="text-text-faint">~</span>
        <DateField value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} w-[150px] px-2`} />
        <button type="button" onClick={load} className={outlineBtnCls}>
          <RefreshCw size={15} /> 다시 보기
        </button>
        <span className="ml-auto text-[12.5px] text-text-sub">
          올릴 것 {picked.length}건
          {data && data.뺀것 > 0 && <span className="ml-2 text-text-faint">제외 {data.뺀것}건</span>}
        </span>
        {data && data.rows.some((r) => r.status) && (
          <span className="w-full text-[12.5px] text-text-sub">
            이미 반영 {countOf('same')}건
            {countOf('same') > 0 && (
              <button type="button" onClick={() => setShowSame((v) => !v)} className="ml-1 font-semibold text-primary">
                {showSame ? '숨기기' : '보기'}
              </button>
            )}{' '}
            · 새로 추가 {countOf('new')}건 · 값 바뀜 {countOf('changed')}건 · 업체 품목 새로 생김{' '}
            {countOf('newItem')}건
          </span>
        )}
        <button type="button" onClick={apply} disabled={busy || picked.length === 0} className={primaryBtnCls}>
          {busy ? '올리는 중...' : '적용'}
        </button>
      </div>

      {note && <p className="mb-3 text-[13px] font-semibold text-success">{note}</p>}

      <div className={tableWrapCls}>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-border">
              <th className={thCls}>올림</th>
              <th className={thCls}>적용일</th>
              <th className={thCls}>거래처</th>
              <th className={thCls}>품목</th>
              <th className={thNumCls}>단가(원/kg)</th>
              <th className={thCls}>상태</th>
              <th className={thCls}>근거</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r) => (
              <Fragment key={r.key}>
              <tr className={trCls}>
                <td className={tdCls}>
                  <input
                    type="checkbox"
                    checked={!off.has(r.key)}
                    onChange={() =>
                      setOff((prev) => {
                        const next = new Set(prev);
                        if (next.has(r.key)) next.delete(r.key);
                        else next.add(r.key);
                        return next;
                      })
                    }
                  />
                </td>
                <td className={`${tdCls} tabular whitespace-nowrap`}>{r.day}</td>
                <td className={tdCls}>{r.vendorName ?? '-'}</td>
                <td className={tdCls}>{r.itemName ?? '-'}</td>
                <td className={tdNumCls}>
                  {formatNumber(r.price)}원
                  {(r.otherPrices ?? []).length > 0 && (
                    <div className="text-[11.5px] font-semibold text-warning">
                      같은 날 {(r.otherPrices ?? []).map((p) => `${formatNumber(p)}원`).join(' · ')}도 있음 → 나중 값 사용
                    </div>
                  )}
                </td>
                <td className={`${tdCls} whitespace-nowrap`}>
                  {r.status === 'same' && <span className="text-text-faint">이미 반영</span>}
                  {r.status === 'new' && <span className="text-success">새로 추가</span>}
                  {r.status === 'changed' && (
                    <span className="text-warning">값 바뀜 (기존 {formatNumber(r.currentPrice)}원)</span>
                  )}
                  {r.status === 'newItem' && (
                    <span className="text-primary" title="이 거래처에 아직 없는 품목입니다. 올리면 업체 품목이 새로 만들어지고 계열은 비어 있습니다.">
                      업체 품목 새로 생김
                    </span>
                  )}
                </td>
                <td className={`${tdCls} text-[12.5px] text-text-sub`}>
                  {r.outboundCount !== undefined &&
                    ((r.sources ?? []).length > 0 ? (
                      <button
                        type="button"
                        onClick={() => toggleOpen(r.key)}
                        className="font-semibold text-primary underline"
                        aria-expanded={open.has(r.key)}
                      >
                        출고 {r.outboundCount}건 {open.has(r.key) ? '▴' : '▾'}
                      </button>
                    ) : (
                      `출고 ${r.outboundCount}건`
                    ))}
                  {r.outboundCount !== undefined && ` · 정산 ${formatNumber(r.settledWeight)}kg`}
                  {r.paidDate && ` · 입금 ${r.paidDate}`}
                  {(r.projects ?? []).length > 0 && <div className="text-text-faint">{(r.projects ?? []).join(', ')}</div>}
                </td>
              </tr>
              {open.has(r.key) && (r.sources ?? []).length > 0 && (
                <tr className="border-b border-border">
                  <td colSpan={7} className="px-4 pb-3">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-y border-border">
                          <th className={thCls}>출고일</th>
                          <th className={thCls}>차량번호</th>
                          <th className={thNumCls}>정산중량(kg)</th>
                          <th className={thNumCls}>단가(원/kg)</th>
                          <th className={thCls}>입금일</th>
                          <th className={thCls}>프로젝트</th>
                          <th className={thCls}>단가 사용</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(r.sources ?? []).map((s) => (
                          <tr key={s.id} className={trCls}>
                            <td className={`${tdCls} tabular whitespace-nowrap`}>{s.day}</td>
                            <td className={tdCls}>{s.vehicleNo ?? '-'}</td>
                            <td className={tdNumCls}>{formatNumber(s.settledWeight)}</td>
                            <td className={tdNumCls}>{formatNumber(s.price)}원</td>
                            <td className={`${tdCls} tabular whitespace-nowrap`}>{s.paidDate}</td>
                            <td className={tdCls}>{s.project ?? '-'}</td>
                            <td className={tdCls}>
                              {s.used ? (
                                <span className="font-semibold text-success">사용 (나중 것)</span>
                              ) : (
                                <span className="text-text-faint">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-[13px] text-text-faint">
                  올릴 것이 없습니다. 출고를 적고 입금까지 받은 건만 여기 나옵니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {data && data.뺀것 > 0 && (
        <p className="mt-2 text-[12px] text-text-faint">
          제외된 {data.뺀것}건 — {[...new Set(data.dropped.map((d) => d.사유))].join(' · ')}{' '}
          <button type="button" onClick={() => setShowDropped((v) => !v)} className="font-semibold text-primary">
            {showDropped ? '접기' : '자세히 보기'}
          </button>
        </p>
      )}
      {data && showDropped && data.dropped.length > 0 && (
        <div className={`${tableWrapCls} mt-2`}>
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-y border-border">
                <th className={thCls}>출고일</th>
                <th className={thCls}>거래처</th>
                <th className={thCls}>품목</th>
                <th className={thNumCls}>단가(원/kg)</th>
                <th className={thCls}>제외 사유</th>
              </tr>
            </thead>
            <tbody>
              {data.dropped.map((d) => (
                <tr key={d.id} className={trCls}>
                  <td className={`${tdCls} tabular whitespace-nowrap`}>{d.day ?? '-'}</td>
                  <td className={tdCls}>{d.vendorName ?? '-'}</td>
                  <td className={tdCls}>{d.itemName ?? '-'}</td>
                  <td className={tdNumCls}>{d.price == null ? '-' : `${formatNumber(d.price)}원`}</td>
                  <td className={`${tdCls} text-[12.5px] text-text-sub`}>{d.사유}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
