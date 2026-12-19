import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { ExcelDownloadButton, excelSheet, conditionText } from './ExcelDownloadButton';
import { DateField } from './ui/DateField';
import { formatNumber } from '../lib/number';
import { cardCls, inputCls, tableWrapCls, thCls, thNumCls, tdCls, tdNumCls, trCls } from './ui/classes';

// 프로젝트별 진행 — 프로젝트·기간별로 들어온 양 대비 나간 양과 진행률을 한눈에 본다(리뷰 12/17 #1).
// 품목별 대조는 실제와 안 맞아(덩어리로 사서 해체, 여러 현장 것이 섞여 출고) 프로젝트 단위로만 본다.
// 남은 양이 마이너스여도 이 방식에서는 정상 결과다.

interface ProgressRow {
  projectId: string;
  projectName: string;
  siteName?: string | null;
  status: string;
  inbound: number;
  outbound: number;
  other: number;
  remaining: number;
  rate: number | null;
}
interface Progress {
  rows: ProgressRow[];
  totals: { inbound: number; outbound: number; other: number; remaining: number; rate: number | null };
}

const kg = (n: number) => `${formatNumber(Math.round(n))}kg`;
const pct = (n: number | null) => (n == null ? '-' : `${n.toFixed(1)}%`);

function RateBar({ rate }: { rate: number | null }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 w-full min-w-[80px] overflow-hidden rounded-full bg-input">
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, rate ?? 0))}%` }} />
      </div>
      <span className="tabular w-[52px] shrink-0 text-right text-[12.5px] font-semibold text-text-strong">{pct(rate)}</span>
    </div>
  );
}

export function ProjectProgressTab() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState<Progress | null>(null);

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (status) params.set('status', status);
    api.get<Progress>(`/api/inventory/project-progress?${params.toString()}`).then(setData);
  }, [from, to, status]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = data?.rows ?? [];
  const t = data?.totals;

  return (
    <div>
      <div
        className={`${cardCls} mb-3 grid items-center gap-2 px-3 py-2.5`}
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}
      >
        <div className="flex min-w-0 items-center gap-1" style={{ gridColumn: 'span 2' }}>
          <DateField value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} w-full min-w-0 px-2`} />
          <span className="shrink-0 text-text-faint">~</span>
          <DateField value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} w-full min-w-0 px-2`} />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} px-2`} aria-label="프로젝트 상태">
          <option value="">상태 전체</option>
          <option value="진행">진행</option>
          <option value="완료">완료</option>
          <option value="보류">보류</option>
        </select>
        <div className="flex justify-end">
          <ExcelDownloadButton
            fileName="프로젝트별_진행"
            conditions={conditionText([
              ['기간', from || to ? `${from || '처음'} ~ ${to || '오늘'}` : ''],
              ['상태', status],
            ])}
            sheets={[
              excelSheet('프로젝트별 진행', rows, [
                { header: '프로젝트', value: (r) => r.projectName, width: 26 },
                { header: '현장', value: (r) => r.siteName, width: 16 },
                { header: '상태', value: (r) => r.status, width: 8 },
                { header: '입고(kg)', value: (r) => Math.round(r.inbound), width: 14 },
                { header: '출고(kg)', value: (r) => Math.round(r.outbound), width: 14 },
                { header: '이동·조정·선별(kg)', value: (r) => Math.round(r.other), width: 16 },
                { header: '남은 양(kg)', value: (r) => Math.round(r.remaining), width: 14 },
                { header: '진행률(%)', value: (r) => (r.rate == null ? null : Number(r.rate.toFixed(1))), width: 10 },
              ]),
            ]}
          />
        </div>
      </div>

      {t && (
        <dl className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            { label: '입고 합계', value: kg(t.inbound) },
            { label: '출고 합계', value: kg(t.outbound) },
            { label: '이동·조정·선별', value: kg(t.other) },
            { label: '남은 양', value: kg(t.remaining) },
            { label: '진행률(출고 ÷ 입고)', value: pct(t.rate) },
          ].map((f) => (
            <div key={f.label} className={`${cardCls} px-3 py-2`}>
              <dt className="text-[12px] text-text-sub">{f.label}</dt>
              <dd className="tabular text-[15px] font-bold text-text-strong">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className={tableWrapCls}>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-border">
              <th className={thCls}>프로젝트</th>
              <th className={thCls}>현장</th>
              <th className={thCls}>상태</th>
              <th className={thNumCls}>입고(kg)</th>
              <th className={thNumCls}>출고(kg)</th>
              <th className={thNumCls} title="재고 이동·조정·선별로 더하거나 뺀 양">이동·조정·선별(kg)</th>
              <th className={thNumCls}>남은 양(kg)</th>
              <th className={`${thCls} w-[220px]`}>진행률</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.projectId} className={trCls}>
                <td className={tdCls}>{r.projectName}</td>
                <td className={tdCls}>{r.siteName ?? '-'}</td>
                <td className={`${tdCls} whitespace-nowrap`}>{r.status}</td>
                <td className={tdNumCls}>{formatNumber(Math.round(r.inbound))}</td>
                <td className={tdNumCls}>{formatNumber(Math.round(r.outbound))}</td>
                <td className={tdNumCls}>{formatNumber(Math.round(r.other))}</td>
                <td className={`${tdNumCls} ${r.remaining < 0 ? 'text-warning' : ''}`}>{formatNumber(Math.round(r.remaining))}</td>
                <td className={tdCls}>
                  <RateBar rate={r.rate} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[13px] text-text-faint">
                  이 기간에 입고·출고가 있는 프로젝트가 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-text-faint">
        재고 원장 기준입니다. 출고 분할은 프로젝트별로 나눠 셉니다. 폐기물은 재고와 따로 관리하므로 빠져 있습니다. 남은 양이
        마이너스인 것은 여러 현장 것이 섞여 출고된 결과로, 이 방식에서는 정상입니다.
      </p>
    </div>
  );
}
