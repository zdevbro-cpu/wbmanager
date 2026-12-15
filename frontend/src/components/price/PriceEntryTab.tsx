import { useCallback, useEffect, useState } from 'react';
import { ClipboardPaste, Plus, Save, X } from 'lucide-react';
import { api } from '../../api/client';
import { useItemMasters, useVendors } from '../../hooks/useMasters';
import { SearchSelect } from '../SearchSelect';
import { Badge } from '../ui/Badge';
import { DateField } from '../ui/DateField';
import { NumberInput } from '../ui/NumberInput';
import { cardCls, inputCls, tableWrapCls, tdCls, tdNumCls, thCls, thNumCls, trCls } from '../ui/classes';
import type { PriceEntryRow } from '../../types';

// PRC-03 단가 입력 — 날짜와 업체를 고르면 그 업체 품목이 줄지어 나온다.
// 이름을 손으로 적지 않으므로 오타로 새 품목이 생기지 않는다. 빈 칸은 저장하지 않는다.

interface Draft {
  price: string;
  priceType: '실제' | '참고';
  isFree: boolean;
  memo: string;
}

// 이 업체에 아직 없는 품목을 이 화면에서 바로 더하는 줄(고객 커멘트 2026-12).
// 다른 메뉴(마스터 관리 › 업체품목)에 먼저 다녀오지 않아도 된다. 품목은 품목 마스터에서
// 고르므로 오타로 같은 품목이 둘 생기지 않고, 품목코드가 붙어 출고 때 최근 단가로도 잡힌다.
interface NewRow extends Draft {
  key: string;
  itemCode: string;
  // 계열 — 매각처 공지(「고철 10원 인하」)를 계열 단위로 일괄 반영할 때 묶는 이름이다.
  // 비어 있으면 공지 반영에서 빠지므로, 품목 마스터 분류를 기본으로 채우고 고칠 수 있게 둔다.
  series: string;
}

const noSpace = (t: string) => t.replace(/\s/g, '');

const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

export function PriceEntryTab() {
  const { vendors } = useVendors();
  const { items } = useItemMasters();
  const [newRows, setNewRows] = useState<NewRow[]>([]);
  const [effectiveDate, setEffectiveDate] = useState(today());
  const [vendorId, setVendorId] = useState('');
  const [defaultType, setDefaultType] = useState<'실제' | '참고'>('실제');
  const [rows, setRows] = useState<PriceEntryRow[]>([]);
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [busy, setBusy] = useState(false);
  // 모든 업체의 업체 품목 — 다른 업체가 같은 품목에 쓴 계열을 기본값으로 가져오는 데 쓴다.
  const [allVendorItems, setAllVendorItems] = useState<{ itemCode: string | null; vendorItemName: string; series: string | null }[]>([]);

  const loadAllVendorItems = useCallback(() => {
    api.get<typeof allVendorItems>('/api/vendor-items?includeInactive=1').then(setAllVendorItems);
  }, []);

  useEffect(() => {
    loadAllVendorItems();
  }, [loadAllVendorItems]);

  const load = useCallback(() => {
    if (!vendorId) {
      setRows([]);
      setNewRows([]);
      return;
    }
    api
      .get<PriceEntryRow[]>(`/api/prices/entry-rows?vendorId=${vendorId}&asOf=${effectiveDate}`)
      .then((r) => {
        setRows(r);
        setDraft({});
        setNewRows([]);
      });
  }, [vendorId, effectiveDate]);

  useEffect(() => {
    load();
  }, [load]);

  const setCell = (id: string, patch: Partial<Draft>) =>
    setDraft((d) => ({
      ...d,
      [id]: { ...(d[id] ?? { price: '', priceType: defaultType, isFree: false, memo: '' }), ...patch },
    }));

  const filled = Object.entries(draft).filter(([, d]) => d.isFree || d.price.trim() !== '');
  // 품목을 고른 추가 줄은 단가가 비어 있어도 품목만이라도 등록한다.
  const readyNew = newRows.filter((n) => n.itemCode);
  const saveCount = filled.length + readyNew.length;

  // 품목 마스터에서 고를 수 있는 것 — 이 업체에 이미 있거나 추가 줄에서 이미 고른 품목은 뺀다.
  const taken = new Set([...rows.map((r) => noSpace(r.vendorItemName)), ...newRows.map((n) => n.itemCode)]);
  const itemOptions = (current: string) =>
    items
      .filter((i) => i.itemCode === current || (!taken.has(i.itemCode) && !taken.has(noSpace(i.itemName))))
      .map((i) => ({ value: i.itemCode, label: i.itemName }));

  // 계열 기본값 — ① 다른 업체가 같은 품목에 쓴 계열(가장 많이 쓴 것), ② 없으면 품목 마스터 분류.
  // 품목 마스터는 「미분류」가 많고 이름도 매각처 계열(고철 · 알루미늄 · 스텐)과 달라 ①을 먼저 본다.
  // 엑셀로 들어온 업체 품목은 품목코드가 없을 수 있어 품목명으로도 맞춘다.
  const defaultSeries = (itemCode: string) => {
    const item = items.find((i) => i.itemCode === itemCode);
    const name = item ? noSpace(item.itemName) : '';
    const count = new Map<string, number>();
    for (const v of allVendorItems) {
      const s = (v.series ?? '').trim();
      if (!s) continue;
      if (v.itemCode === itemCode || (name && noSpace(v.vendorItemName) === name)) count.set(s, (count.get(s) ?? 0) + 1);
    }
    const used = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (used) return used;
    const category = item?.category ?? '';
    return category === '미분류' ? '' : category;
  };
  // 고를 수 있는 계열 — 이 업체에서 쓰는 이름을 앞에, 다른 업체에서 쓰는 이름을 뒤에 둔다.
  // 같은 이름을 고르게 해야 매각처 공지가 계열 단위로 한 번에 반영된다.
  const seriesOptions = [
    ...new Set(
      [
        ...rows.map((r) => r.series ?? ''),
        ...newRows.map((n) => n.series),
        ...allVendorItems.map((v) => v.series ?? ''),
      ]
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];

  const blankNew = (): NewRow => ({
    key: `${Date.now()}-${Math.random()}`,
    itemCode: '',
    series: '',
    price: '',
    priceType: defaultType,
    isFree: false,
    memo: '',
  });
  const newRowFor = (itemCode: string): NewRow => ({ ...blankNew(), itemCode, series: defaultSeries(itemCode) });
  const setNew = (key: string, patch: Partial<NewRow>) =>
    setNewRows((list) => list.map((n) => (n.key === key ? { ...n, ...patch } : n)));

  const save = async () => {
    if (!saveCount) return;
    setBusy(true);
    try {
      // 1) 추가 줄의 품목을 이 업체 품목으로 먼저 만든다. 단가는 업체 품목에 붙기 때문이다.
      const created: { vendorItemId: string; d: Draft }[] = [];
      for (const n of readyNew) {
        const item = items.find((i) => i.itemCode === n.itemCode);
        const vi = await api.post<{ id: string }>('/api/vendor-items', {
          vendorId,
          vendorItemName: item?.itemName ?? n.itemCode,
          repItemName: item?.itemName ?? n.itemCode,
          itemCode: n.itemCode,
          series: n.series.trim() || null,
        });
        created.push({ vendorItemId: vi.id, d: n });
      }

      // 2) 단가 — 기존 줄에 적은 것과 추가 줄에 적은 것을 한 번에 저장한다.
      const priced = [
        ...filled.map(([vendorItemId, d]) => ({ vendorItemId, d })),
        ...created.filter(({ d }) => d.isFree || d.price.trim() !== ''),
      ];
      if (priced.length) {
        await api.post('/api/prices/bulk', {
          rows: priced.map(({ vendorItemId, d }) => ({
            vendorItemId,
            effectiveDate,
            price: d.isFree ? 0 : Number(d.price),
            priceType: d.priceType,
            isFree: d.isFree,
            memo: d.memo || null,
            source: '수기',
          })),
        });
      }
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : '저장하지 못했습니다.');
      // 중간에 멈춰도 이미 만든 품목은 남는다 — 화면을 다시 읽어 지금 상태를 보여 준다.
      load();
    } finally {
      // 새로 만든 품목의 계열도 다음 기본값 · 제안 목록에 들어가게 다시 읽는다.
      loadAllVendorItems();
      setBusy(false);
    }
  };

  // 엑셀에서 「품목명 <탭> 단가」로 긁어 붙이면 해당 줄의 새 단가 칸이 채워진다.
  // 쉼표는 칸을 나누는 데 쓰지 않는다 — 「12,300」이 12로 잘려 들어가던 것을 막는다.
  // 이 업체에 없는 품목이라도 품목 마스터에 같은 이름이 있으면 추가 줄로 받아 준다.
  const applyPaste = () => {
    const map = new Map(rows.map((r) => [noSpace(r.vendorItemName), r.vendorItemId]));
    const master = new Map(items.map((i) => [noSpace(i.itemName), i.itemCode]));
    let hit = 0;
    const missed: string[] = [];
    const next: Record<string, Draft> = { ...draft };
    const added: NewRow[] = [...newRows];
    for (const line of pasteText.split(/\r?\n/)) {
      const [rawName, rawPrice] = line.split(/[\t;]|\s{2,}/);
      if (!rawName || !rawPrice) continue;
      const name = noSpace(rawName.trim());
      const price = rawPrice.replace(/[^0-9.-]/g, '');
      if (!name || !price) continue;
      const id = map.get(name);
      if (id) {
        const base = next[id] ?? { price: '', priceType: defaultType, isFree: false, memo: '엑셀 붙여넣기' };
        next[id] = { ...base, price };
        hit += 1;
        continue;
      }
      const itemCode = master.get(name);
      if (itemCode) {
        const at = added.findIndex((n) => n.itemCode === itemCode);
        if (at >= 0) added[at] = { ...added[at], price };
        else added.push({ ...newRowFor(itemCode), price, memo: '엑셀 붙여넣기' });
        hit += 1;
        continue;
      }
      missed.push(rawName.trim());
    }
    setDraft(next);
    setNewRows(added);
    setPasteOpen(false);
    setPasteText('');
    if (!hit) alert('붙여 넣은 줄에서 품목을 찾지 못했습니다. 「품목명 [탭] 단가」 형태로 붙여 주세요.');
    else if (missed.length)
      alert(`품목 목록에 없는 이름이라 넣지 못했습니다: ${missed.join(', ')}\n품목 마스터에 먼저 등록하거나 이름을 맞춰 주세요.`);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <label className="w-[150px]">
          <span className="mb-1 block text-[12px] font-semibold text-text-sub">적용일</span>
          <DateField value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
        </label>
        <label className="w-[200px]">
          <span className="mb-1 block text-[12px] font-semibold text-text-sub">업체</span>
          <SearchSelect
            options={vendors
              .map((v) => ({ value: v.id, label: v.name }))
              // 가나다순 — 업체가 많아도 이름으로 찾기 쉽게(고객 의견 2026-12-15).
              .sort((a, b) => a.label.localeCompare(b.label, 'ko'))}
            value={vendorId}
            onChange={setVendorId}
            placeholder="고르세요"
            ariaLabel="업체"
          />
        </label>
        {/* 품목 추가는 업체 바로 옆에 둔다 — 적용일 → 업체 → 품목 → 단가 순서대로 이어지고,
            품목이 많은 업체에서도 표 끝까지 내려가지 않아도 된다(고객 의견 2026-12-15).
            표 밖이라 펼친 목록이 표 틀에 잘리지 않는다. 고른 품목 줄은 표 맨 위에 붙는다. */}
        <label className="w-[220px]">
          <span className="mb-1 inline-flex items-center gap-1 text-[12px] font-semibold text-text-sub">
            <Plus size={12} /> 품목 추가
          </span>
          <SearchSelect
            options={vendorId ? itemOptions('') : []}
            value=""
            onChange={(v) => {
              if (v && vendorId) setNewRows((list) => [newRowFor(v), ...list]);
            }}
            placeholder={vendorId ? '품목 고르기' : '업체를 먼저 고르세요'}
            ariaLabel="추가할 품목"
          />
        </label>
        <label className="w-[130px]">
          <span className="mb-1 block text-[12px] font-semibold text-text-sub">구분 기본값</span>
          <select
            value={defaultType}
            onChange={(e) => setDefaultType(e.target.value as '실제' | '참고')}
            className={inputCls}
          >
            <option value="실제">실제</option>
            <option value="참고">참고</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => setPasteOpen((v) => !v)}
          disabled={!vendorId}
          className="inline-flex h-[38px] items-center gap-1.5 rounded-[8px] border border-border px-3 text-[13px] font-bold text-text-mid hover:bg-hover disabled:opacity-40"
        >
          <ClipboardPaste size={14} /> 엑셀 붙여넣기
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!saveCount || busy}
          className="ml-auto inline-flex h-[38px] items-center gap-1.5 rounded-[8px] bg-primary px-4 text-[13px] font-bold text-white hover:brightness-110 disabled:opacity-40"
        >
          <Save size={14} /> {busy ? '저장 중...' : `${saveCount}건 저장`}
        </button>
      </div>

      {pasteOpen && (
        <div className={`${cardCls} mb-3 p-3`}>
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={5}
            placeholder={'엑셀에서 「품목명  단가」 두 칸을 긁어 붙여 넣으세요.\n고철(경A)\t440\n고철(중A)\t475'}
            className={`${inputCls} h-auto py-2`}
          />
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setPasteOpen(false)} className="rounded-[8px] border border-border px-3 py-1.5 text-[13px] font-bold text-text-sub">
              닫기
            </button>
            <button type="button" onClick={applyPaste} className="rounded-[8px] bg-primary px-3 py-1.5 text-[13px] font-bold text-white">
              칸에 채우기
            </button>
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <p className="mb-2 text-[12.5px] text-text-sub">
          {vendors.find((v) => v.id === vendorId)?.name}에 등록된 {rows.length}개 품목입니다. 바뀐 품목만 단가를 채우고
          저장하세요 — 빈 칸은 저장되지 않습니다. 없는 품목은 위쪽 「품목 추가」로 넣으세요.
        </p>
      )}
      {vendorId && rows.length === 0 && (
        <p className="mb-2 text-[12.5px] text-text-sub">
          {vendors.find((v) => v.id === vendorId)?.name}에 아직 등록된 품목이 없습니다. 위쪽 「품목 추가」로 품목을
          고르고 단가를 함께 적어 저장하세요.
        </p>
      )}

      <div className={tableWrapCls}>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-border">
              <th className={thCls}>품목</th>
              <th className={thCls}>계열</th>
              <th className={thNumCls}>현재 단가</th>
              <th className={thCls}>현재 구분·적용일</th>
              <th className={thNumCls}>새 단가</th>
              <th className={thCls}>구분</th>
              <th className={thCls}>비고</th>
            </tr>
          </thead>
          <tbody>
            {/* 새로 고른 품목은 표 맨 위에 둔다 — 위쪽 「품목 추가」에서 고른 바로 아래에서 단가를 적게. */}
            {newRows.map((n) => (
              <tr key={n.key} className={trCls}>
                <td className={tdCls}>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNewRows((list) => list.filter((x) => x.key !== n.key))}
                      title="이 줄 빼기"
                      aria-label="이 줄 빼기"
                      className="rounded-[6px] p-1 text-text-faint hover:bg-hover hover:text-text-strong"
                    >
                      <X size={14} />
                    </button>
                    <span className="font-semibold text-text-strong">
                      {items.find((i) => i.itemCode === n.itemCode)?.itemName ?? n.itemCode}
                    </span>
                  </div>
                </td>
                <td className={tdCls}>
                  {/* 표 틀이 넘치는 부분을 잘라 내므로 펼침 목록 대신 브라우저 제안 목록(datalist)을 쓴다. */}
                  <input
                    value={n.series}
                    onChange={(e) => setNew(n.key, { series: e.target.value })}
                    list="price-entry-series"
                    placeholder="계열"
                    className={`${inputCls} h-[32px] w-[110px] text-[12.5px]`}
                    aria-label="새 품목 계열"
                  />
                </td>
                <td className={tdNumCls}>-</td>
                <td className={tdCls}>
                  <Badge tone="amber">새 품목</Badge>
                </td>
                <td className="px-3 py-1.5 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <label className="flex items-center gap-1 text-[12px] text-text-sub" title="0원 · 무상으로 저장">
                      <input
                        type="checkbox"
                        checked={n.isFree}
                        onChange={(e) => setNew(n.key, { isFree: e.target.checked })}
                        className="h-3.5 w-3.5"
                      />
                      무상
                    </label>
                    <div className="w-[110px]">
                      <NumberInput value={n.price} onChange={(v) => setNew(n.key, { price: v })} aria-label="새 품목 단가" />
                    </div>
                  </div>
                </td>
                <td className={tdCls}>
                  <select
                    value={n.priceType}
                    onChange={(e) => setNew(n.key, { priceType: e.target.value as '실제' | '참고' })}
                    className={`${inputCls} h-[32px] w-[86px] text-[12.5px]`}
                    aria-label="새 품목 구분"
                  >
                    <option value="실제">실제</option>
                    <option value="참고">참고</option>
                  </select>
                </td>
                <td className={tdCls}>
                  <input
                    value={n.memo}
                    onChange={(e) => setNew(n.key, { memo: e.target.value })}
                    placeholder="-"
                    className={`${inputCls} h-[32px] text-[12.5px]`}
                    aria-label="새 품목 비고"
                  />
                </td>
              </tr>
            ))}
            {rows.map((r) => {
              const d = draft[r.vendorItemId];
              return (
                <tr key={r.vendorItemId} className={trCls}>
                  <td className={`${tdCls} font-semibold text-text-strong`}>{r.vendorItemName}</td>
                  <td className={tdCls}>{r.series ?? '-'}</td>
                  <td className={tdNumCls}>{r.isFree ? '무상' : r.price == null ? '-' : `${r.price.toLocaleString()}원`}</td>
                  <td className={tdCls}>
                    {r.priceType ? (
                      <Badge tone={r.priceType === '실제' ? 'green' : 'slate'}>
                        {r.priceType} {r.effectiveDate?.slice(5)}
                      </Badge>
                    ) : (
                      <span className="text-text-faint">기록 없음</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <label className="flex items-center gap-1 text-[12px] text-text-sub" title="0원 · 무상으로 저장">
                        <input
                          type="checkbox"
                          checked={d?.isFree ?? false}
                          onChange={(e) => setCell(r.vendorItemId, { isFree: e.target.checked })}
                          className="h-3.5 w-3.5"
                        />
                        무상
                      </label>
                      <div className="w-[110px]">
                        <NumberInput
                          value={d?.price ?? ''}
                          onChange={(v) => setCell(r.vendorItemId, { price: v })}
                          aria-label={`${r.vendorItemName} 새 단가`}
                        />
                      </div>
                    </div>
                  </td>
                  <td className={tdCls}>
                    <select
                      value={d?.priceType ?? defaultType}
                      onChange={(e) => setCell(r.vendorItemId, { priceType: e.target.value as '실제' | '참고' })}
                      className={`${inputCls} h-[32px] w-[86px] text-[12.5px]`}
                      aria-label={`${r.vendorItemName} 구분`}
                    >
                      <option value="실제">실제</option>
                      <option value="참고">참고</option>
                    </select>
                  </td>
                  <td className={tdCls}>
                    <input
                      value={d?.memo ?? ''}
                      onChange={(e) => setCell(r.vendorItemId, { memo: e.target.value })}
                      placeholder="-"
                      className={`${inputCls} h-[32px] text-[12.5px]`}
                      aria-label={`${r.vendorItemName} 비고`}
                    />
                  </td>
                </tr>
              );
            })}
            {!vendorId && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-[13px] text-text-faint">
                  적용일과 업체를 고르면 그 업체의 품목이 줄지어 나옵니다. 품목이 없으면 「품목 추가」로 바로 넣을 수 있습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <datalist id="price-entry-series">
          {seriesOptions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
