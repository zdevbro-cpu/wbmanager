import { useState } from 'react';
import { Truck, CheckCircle2, AlertTriangle, ScanLine, Split, X } from 'lucide-react';
import { api, API_BASE_URL } from '../api/client';
import { registerVehicleAfterSave } from '../lib/vehicleRegister';
import { auth } from '../lib/firebase';
import { formatPhone } from '../lib/phone';
import { useProjects, useItemMasters, useCommonCodes, useEmployees, useExternalDrivers } from '../hooks/useMasters';
import { MasterSelect } from '../components/MasterSelect';
import { VehicleDriverFields } from '../components/VehicleDriverFields';
import { FileUpload } from '../components/FileUpload';
import { StagedFileUpload } from '../components/StagedFileUpload';
import { NumberInput } from '../components/ui/NumberInput';
import { formatNumber } from '../lib/number';
import { uploadStagedFiles } from '../lib/uploadStaged';
import { pageTitleCls, cardPadCls, primaryBtnCls, outlineBtnCls, inputCls } from '../components/ui/classes';
import type { Inbound } from '../types';
import { DateField } from '../components/ui/DateField';

interface Props {
  embedded?: boolean;
  onCreated?: () => void;
  /** 넘기면 수정 모드 — 값이 채워진 채로 열리고 저장 시 PATCH한다. */
  record?: Inbound | null;
  onSaved?: () => void;
}

// 수정 모드 초기값 — 날짜는 YYYY-MM-DD, 숫자는 문자열로 맞춰 넣는다.
const initDate = (v?: string | null) => (v ? v.slice(0, 10) : '');
const initNum = (v?: string | number | null) => (v == null ? '' : String(Number(v)));

interface OcrFields {
  weighDate?: string;
  vehicleNo?: string;
  driverName?: string;
  itemName?: string;
  grossWeight?: number | null;
  tareWeight?: number | null;
  netWeight?: number | null;
  companyName?: string;
  siteName?: string;
}

const OCR_LABEL: Record<keyof OcrFields, string> = {
  weighDate: '계량일',
  vehicleNo: '차량번호',
  driverName: '운전자',
  itemName: '품명',
  grossWeight: '총중량',
  tareWeight: '공차중량',
  netWeight: '실중량',
  companyName: '업체명',
  siteName: '현장/하차지',
};

export function InboundFormPage({ embedded = false, onCreated, record = null, onSaved }: Props = {}) {
  // 끝난 현장은 새로 적을 일이 없어 고르는 목록에서 뺀다(요청 2026-11-13).
  const { activeProjects: projects } = useProjects();
  const { employees } = useEmployees();
  const { drivers } = useExternalDrivers();
  const { items, quickCreate: quickCreateItem } = useItemMasters();
  const { labels: unloadingPointOptions } = useCommonCodes('하차지');
  const isEdit = !!record;

  const [projectId, setProjectId] = useState(record?.projectId ?? '');
  // 이 건에 든 운반비 — 저장하면 운반비 관리에 한 줄로 들어간다(리뷰회의 5-6).
  const [transportCost, setTransportCost] = useState(record?.transportCost ? String(Number(record.transportCost)) : '');
  // 세금계산서와 맞추려 공급가액과 따로 적는다. 비우면 10%로 채운다(요청 2026-11-13).
  const [transportTax, setTransportTax] = useState(record?.transportTax ? String(Number(record.transportTax)) : '');
  // 설비 · 펌프처럼 한 덩어리로 들어올 때 적는다(요청 2026-11-13).
  const [ct, setCt] = useState(record?.ct ?? '');
  const [unitPrice, setUnitPrice] = useState(record?.unitPrice ? String(Number(record.unitPrice)) : '');
  const [inboundDate, setInboundDate] = useState(initDate(record?.inboundDate));
  const [unloadingPoint, setUnloadingPoint] = useState(record?.unloadingPoint ?? '');
  const [vehicleType, setVehicleType] = useState(record?.vehicleType ?? '');
  const [vehicleNo, setVehicleNo] = useState(record?.vehicleNo ?? '');
  const [driverName, setDriverName] = useState(record?.driverName ?? '');
  const [driverPhone, setDriverPhone] = useState(record?.driverPhone ?? '');
  const [itemCode, setItemCode] = useState(record?.itemCode ?? '');
  const [grossWeight, setGrossWeight] = useState(initNum(record?.grossWeight));
  const [tareWeight, setTareWeight] = useState(initNum(record?.tareWeight));
  const [lossWeight, setLossWeight] = useState(initNum(record?.lossWeight));
  const [stockWeight, setStockWeight] = useState(initNum(record?.stockWeight));
  const [memo, setMemo] = useState(record?.memo ?? '');
  const [certFiles, setCertFiles] = useState<File[]>([]);
  const [refFiles, setRefFiles] = useState<File[]>([]);
  const [ocr, setOcr] = useState<OcrFields | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrNote, setOcrNote] = useState('');
  const [created, setCreated] = useState<Inbound | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // 계량증명서 한 장을 여러 프로젝트로 나눠 넣는다(리뷰회의 12/17 #2).
  // 첫 줄은 위의 「프로젝트」를 따르고, kg 으로 나누면 마지막 줄은 남은 양이 자동으로 들어간다.
  const [splitOn, setSplitOn] = useState(false);
  const [splitMode, setSplitMode] = useState<'kg' | 'pct'>('pct');
  const [splitFirst, setSplitFirst] = useState('');
  const [splitRows, setSplitRows] = useState<{ projectId: string; value: string }[]>([]);
  const [splitDone, setSplitDone] = useState(0);

  const reset = () => {
    setProjectId('');
    setInboundDate('');
    setUnloadingPoint('');
    setVehicleType('');
    setVehicleNo('');
    setDriverName('');
    setDriverPhone('');
    setItemCode('');
    setGrossWeight('');
    setTareWeight('');
    setLossWeight('');
    setStockWeight('');
    setMemo('');
    setCertFiles([]);
    setRefFiles([]);
    setOcr(null);
    setOcrNote('');
    setCreated(null);
    setError('');
    setSplitOn(false);
    setSplitFirst('');
    setSplitRows([]);
    setSplitDone(0);
  };

  // 입고량 = 총중량 - 공차중량 - 감량 (원본 엑셀 / ecount 구매입력 기준)
  const netWeightNum =
    grossWeight && tareWeight
      ? Number(grossWeight) - Number(tareWeight) - Number(lossWeight || 0)
      : null;
  // 입력창에 넣을 원시값과 화면에 보여 줄 포맷값을 분리한다. 콤마가 붙은 값을 입력창에 넣으면 안 된다.
  const netWeightRaw = netWeightNum === null ? '' : String(Number(netWeightNum.toFixed(3)));
  const netWeight = formatNumber(netWeightNum);

  // 재고반영중량은 ecount 필수 항목이며 입고량과 일치해야 한다. 미입력 시 입고량을 그대로 사용한다.
  const stockWeightValue = stockWeight === '' ? netWeightRaw : stockWeight;
  const stockMismatch =
    netWeightNum !== null && stockWeight !== '' && Number(stockWeight) !== netWeightNum;

  // 분배 — 줄마다 kg 을 정한다. % 는 입고량에 곱하고, 끝수와 남은 양은 마지막 줄이 받는다.
  const splitWhole = netWeightNum !== null && Number.isInteger(netWeightNum);
  const roundKg = (v: number) => (splitWhole ? Math.round(v) : Math.round(v * 1000) / 1000);
  const splitLines = [{ projectId, value: splitFirst }, ...splitRows];
  const splitKg: number[] = (() => {
    if (netWeightNum === null || splitLines.length < 2) return [];
    const head = splitLines.slice(0, -1).map((r) =>
      splitMode === 'pct' ? roundKg((netWeightNum * Number(r.value || 0)) / 100) : Number(r.value || 0),
    );
    return [...head, roundKg(netWeightNum - head.reduce((a, b) => a + b, 0))];
  })();
  const pctSum = splitLines.slice(0, -1).reduce((a, r) => a + Number(r.value || 0), 0);
  const splitProblem = !splitOn
    ? ''
    : netWeightNum === null || netWeightNum <= 0
      ? '총중량과 공차중량을 먼저 적으세요.'
      : splitLines.some((r) => !r.projectId)
        ? '나눌 프로젝트를 모두 고르세요.'
        : new Set(splitLines.map((r) => r.projectId)).size !== splitLines.length
          ? '같은 프로젝트가 두 번 들어 있습니다.'
          : splitKg.some((w) => !(w > 0))
            ? splitMode === 'pct'
              ? `비율의 합이 100% 가 되게 정하세요. 지금 마지막 줄까지 ${pctSum}% 를 썼습니다.`
              : '줄마다 0보다 큰 양이 되게 정하세요.'
            : '';

  // 계량증명서를 올리면 OCR로 계근 항목을 읽어 빈 칸만 채운다.
  // 이미 입력한 값은 덮어쓰지 않고, 인식 결과는 아래에 그대로 표시해 손으로 고칠 수 있게 한다.
  const runOcr = async (picked: File[]) => {
    const file = picked[0];
    if (!file) return;
    setOcrBusy(true);
    setOcrNote('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`${API_BASE_URL}/api/ocr/weighing-certificate`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data: { enabled: boolean; fields: OcrFields; error?: string } = await res.json();

      if (!data.enabled) {
        setOcrNote('OCR이 설정되지 않아 자동 인식을 건너뜁니다. 직접 입력해 주세요.');
        return;
      }
      if (data.error) setOcrNote(data.error);

      const f = data.fields ?? {};
      setOcr(f);
      if (f.weighDate && !inboundDate) setInboundDate(f.weighDate);
      if (f.vehicleNo && !vehicleNo) setVehicleNo(f.vehicleNo);
      if (f.driverName && !driverName) {
        setDriverName(f.driverName);
        // 계근표에는 연락처가 찍히지 않는다. 등록된 운전자면 연락처를 가져와 채운다.
        // 운전자는 임직원과 외부 운전자 두 곳에 있으므로 둘 다 본다.
        const matchedDriver =
          employees.find((e) => e.name === f.driverName) ?? drivers.find((d) => d.name === f.driverName);
        if (matchedDriver?.phone && !driverPhone) setDriverPhone(formatPhone(matchedDriver.phone));
      }
      if (f.siteName && !unloadingPoint) setUnloadingPoint(f.siteName);
      if (f.grossWeight != null && !grossWeight) setGrossWeight(String(f.grossWeight));
      if (f.tareWeight != null && !tareWeight) setTareWeight(String(f.tareWeight));
      if (f.itemName && !itemCode) {
        const matched = items.find((i) => i.itemName === f.itemName);
        if (matched) setItemCode(matched.itemCode);
      }
    } catch {
      setOcrNote('인식에 실패했습니다. 직접 입력해 주세요.');
    } finally {
      setOcrBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (splitOn && splitProblem) {
      setError(splitProblem);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        projectId,
        inboundDate,
        transportCost: transportCost ? Number(transportCost) : undefined,
        transportTax: transportTax ? Number(transportTax) : undefined,
        ct: ct || undefined,
        unitPrice: unitPrice ? Number(unitPrice) : undefined,
        unloadingPoint: unloadingPoint || undefined,
        vehicleType: vehicleType || undefined,
        vehicleNo: vehicleNo || undefined,
        driverName: driverName || undefined,
        driverPhone: driverPhone || undefined,
        itemCode: itemCode || undefined,
        grossWeight: Number(grossWeight),
        tareWeight: Number(tareWeight),
        lossWeight: lossWeight ? Number(lossWeight) : undefined,
        stockWeight: stockWeight ? Number(stockWeight) : undefined,
        memo: memo || undefined,
      };
      if (!isEdit && splitOn) {
        const shares = splitLines.map((r, i) => ({ projectId: r.projectId, netWeight: splitKg[i] }));
        const { rows } = await api.post<{ splitGroupId: string; rows: Inbound[] }>('/api/inbounds/split', {
          ...payload,
          shares,
        });
        await registerVehicleAfterSave(vehicleNo, vehicleType);
        // 같은 증명서를 나눈 기록마다 서류를 붙인다.
        for (const row of rows) {
          await uploadStagedFiles(
            [
              { fileType: '계량증명서', files: certFiles },
              { fileType: '참고서류', files: refFiles },
            ],
            'inbound',
            row.id,
          );
        }
        setCertFiles([]);
        setRefFiles([]);
        setSplitDone(rows.length);
        onCreated?.();
        return;
      }
      const inbound = isEdit
        ? await api.patch<Inbound>(`/api/inbounds/${record.id}`, payload)
        : await api.post<Inbound>('/api/inbounds', payload);

      // 저장이 끝난 뒤에 차량번호를 목록에 올린다. 번호 꼴이 아닌 값은 올리지 않는다.
      await registerVehicleAfterSave(vehicleNo, vehicleType);
      // 첨부는 부모 id가 있어야 붙일 수 있어 저장 성공 후 올린다.
      await uploadStagedFiles(
        [
          { fileType: '계량증명서', files: certFiles },
          { fileType: '참고서류', files: refFiles },
        ],
        'inbound',
        inbound.id,
      );
      setCertFiles([]);
      setRefFiles([]);
      if (isEdit) {
        onSaved?.();
      } else {
        setCreated(inbound);
        onCreated?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : isEdit ? '수정 실패' : '등록 실패');
    } finally {
      setSubmitting(false);
    }
  };

  const labelCls = 'mb-1.5 block text-[13px] font-semibold text-text-mid';

  return (
    <div className={embedded ? '' : 'max-w-[720px]'}>
      {!embedded && (
        <div className="mb-5 flex items-center gap-2">
          <Truck size={20} className="text-primary" />
          <h1 className={pageTitleCls}>입고(반입) 등록</h1>
        </div>
      )}

      <form onSubmit={handleSubmit} className={`${cardPadCls} space-y-4`}>
        {/* 3열 그리드 — 모달 폭은 그대로 두고 한 행에 세 항목씩 배치한다. */}
        <div className="grid grid-cols-4 gap-x-3 gap-y-3.5">
          <div>
            <label className={labelCls}>프로젝트</label>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} required className={inputCls}>
              <option value="">선택</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.roundName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>상차일(계근일)</label>
            <DateField value={inboundDate} onChange={(e) => setInboundDate(e.target.value)} required className={inputCls} />
          </div>

          <div>
            <label className={labelCls}>하차지</label>
            {/* 등록할 때 적은 값은 저장 시 하차지 목록에 쌓여, 다음부터 골라 쓸 수 있다. */}
            <input
              list="in-unloading-points"
              value={unloadingPoint}
              onChange={(e) => setUnloadingPoint(e.target.value)}
              placeholder="원방 / 세화철강 / 선진알앤디 등"
              className={inputCls}
            />
            <datalist id="in-unloading-points">
              {unloadingPointOptions.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          </div>


          <div className="col-span-2">
            <MasterSelect
              label="제품명(품목)"
              options={items.map((i) => ({ value: i.itemCode, label: i.itemName, isTemporary: i.isTemporary }))}
              value={itemCode}
              onChange={setItemCode}
              onQuickCreate={quickCreateItem}
            />
          </div>

          <div>
            <label className={labelCls}>총중량(kg)</label>
            <NumberInput value={grossWeight} onChange={setGrossWeight} decimals={3} required />
          </div>

          <div>
            <label className={labelCls}>공차중량(kg)</label>
            <NumberInput value={tareWeight} onChange={setTareWeight} decimals={3} required />
          </div>

          <div>
            <label className={labelCls}>감량(kg)</label>
            <NumberInput value={lossWeight} onChange={setLossWeight} decimals={3} />
          </div>

          <div>
            <label className={labelCls}>재고반영중량(kg)</label>
            <NumberInput value={stockWeightValue} onChange={setStockWeight} decimals={3} />
          </div>

          <VehicleDriverFields
            vehicleType={vehicleType}
            setVehicleType={setVehicleType}
            vehicleNo={vehicleNo}
            setVehicleNo={setVehicleNo}
            driverName={driverName}
            setDriverName={setDriverName}
            driverPhone={driverPhone}
            setDriverPhone={setDriverPhone}
          />

          <p className="col-span-4 text-[13px] text-text-sub">
            입고량(자동계산): <span className="tabular font-bold text-text-strong">{netWeight}</span> kg
            <span className="ml-1 text-text-faint">= 총중량 − 공차중량 − 감량</span>
          </p>

          {stockMismatch && (
            <p className="col-span-4 flex items-center gap-1 text-[12.5px] text-danger">
              <AlertTriangle size={13} /> 재고반영중량이 입고량({netWeight}kg)과 일치하지 않습니다. 확인 후 저장하세요.
            </p>
          )}

          <div>
            <label className={labelCls}>C/T</label>
            <input value={ct} onChange={(e) => setCt(e.target.value)} placeholder="예: 설비 1식" className={inputCls} />
          </div>

          <div>
            <label className={labelCls}>단가(원)</label>
            <NumberInput value={unitPrice} onChange={setUnitPrice} />
          </div>

          <div>
            <label className={labelCls}>운반비(원)</label>
            <NumberInput value={transportCost} onChange={setTransportCost} />
            <p className="mt-1 text-[12px] text-text-faint">적으면 운반비 관리에 자동으로 들어갑니다</p>
          </div>

          <div>
            <label className={labelCls}>운반비 세액(원)</label>
            <NumberInput value={transportTax} onChange={setTransportTax} />
            <p className="mt-1 text-[12px] text-text-faint">비우면 공급가액의 10%로 채웁니다</p>
          </div>

          <div className="col-span-3">
            <label className={labelCls}>비고</label>
            <input value={memo} onChange={(e) => setMemo(e.target.value)} className={inputCls} />
          </div>
        </div>

        {/* 계량증명서를 올리면 OCR로 계근 항목을 자동 인식한다. */}
        <div className="grid grid-cols-2 gap-x-4">
          <StagedFileUpload
            label="계량증명서"
            files={certFiles}
            setFiles={setCertFiles}
            onAdd={runOcr}
            busy={ocrBusy}
            hint="올리면 계근 항목을 자동 인식합니다"
          />
          <StagedFileUpload label="참고 서류" files={refFiles} setFiles={setRefFiles} />
        </div>

        {(ocr || ocrNote) && (
          <div className="rounded-[10px] border border-border bg-input p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[12.5px] font-semibold text-primary">
              <ScanLine size={14} /> 계량증명서 인식 결과
              <span className="font-normal text-text-faint">— 빈 칸만 자동으로 채웠습니다. 위에서 직접 수정하세요.</span>
            </p>
            {ocrNote && <p className="mb-2 text-[12.5px] text-warning">{ocrNote}</p>}
            {ocr && (
              <dl className="grid grid-cols-3 gap-x-4 gap-y-1">
                {(Object.keys(OCR_LABEL) as (keyof OcrFields)[])
                  .filter((k) => ocr[k] != null && ocr[k] !== '')
                  .map((k) => (
                    <div key={k} className="flex justify-between gap-2 border-b border-border pb-1">
                      <dt className="text-[12px] text-text-sub">{OCR_LABEL[k]}</dt>
                      <dd className="text-[12.5px] font-semibold text-text-strong">{String(ocr[k])}</dd>
                    </div>
                  ))}
              </dl>
            )}
          </div>
        )}

        {!isEdit && splitOn && (
          <div className="rounded-[10px] border border-border bg-input p-3">
            <div className="mb-2 flex items-center gap-2">
              <p className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-semibold text-primary">
                <Split size={14} /> 프로젝트별 분배
              </p>
              <div className="w-[150px]">
              <select
                value={splitMode}
                onChange={(e) => {
                  setSplitMode(e.target.value as 'kg' | 'pct');
                  setSplitRows((rs) => rs.map((r) => ({ ...r, value: '' })));
                  setSplitFirst('');
                }}
                className={inputCls}
              >
                <option value="pct">% (10% 단위)</option>
                <option value="kg">kg</option>
              </select>
              </div>
              <span className="ml-auto text-[12px] text-text-sub">입고량 {netWeight || '-'} kg</span>
            </div>
            <table className="w-full text-[12.5px]">
              <tbody>
                {splitLines.map((r, i) => {
                  const last = i === splitLines.length - 1;
                  return (
                    <tr key={i} className="border-b border-border">
                      <td className="py-1.5 pr-2">
                        {i === 0 ? (
                          <span className="text-text-strong">
                            {projects.find((p) => p.id === projectId)?.roundName ?? '위에서 프로젝트를 고르세요'}
                          </span>
                        ) : (
                          <select
                            value={r.projectId}
                            onChange={(e) =>
                              setSplitRows((rs) => rs.map((x, k) => (k === i - 1 ? { ...x, projectId: e.target.value } : x)))
                            }
                            className={inputCls}
                          >
                            <option value="">선택</option>
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.roundName}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="w-[140px] py-1.5 pr-2">
                        {last ? (
                          <span className="text-text-sub">남은 양</span>
                        ) : splitMode === 'pct' ? (
                          <select
                            value={i === 0 ? splitFirst : r.value}
                            onChange={(e) =>
                              i === 0
                                ? setSplitFirst(e.target.value)
                                : setSplitRows((rs) => rs.map((x, k) => (k === i - 1 ? { ...x, value: e.target.value } : x)))
                            }
                            className={inputCls}
                          >
                            <option value="">%</option>
                            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((v) => (
                              <option key={v} value={v}>
                                {v}%
                              </option>
                            ))}
                          </select>
                        ) : (
                          <NumberInput
                            value={i === 0 ? splitFirst : r.value}
                            onChange={(v) =>
                              i === 0
                                ? setSplitFirst(v)
                                : setSplitRows((rs) => rs.map((x, k) => (k === i - 1 ? { ...x, value: v } : x)))
                            }
                            decimals={3}
                          />
                        )}
                      </td>
                      <td className="w-[120px] py-1.5 text-right font-semibold text-text-strong">
                        {splitKg[i] != null ? `${formatNumber(splitKg[i])} kg` : '-'}
                      </td>
                      <td className="w-[32px] py-1.5 text-right">
                        {i > 0 && splitLines.length > 2 && (
                          <button
                            type="button"
                            onClick={() => setSplitRows((rs) => rs.filter((_, k) => k !== i - 1))}
                            className="text-text-faint hover:text-danger"
                            aria-label="이 줄 빼기"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSplitRows((rs) => [...rs, { projectId: '', value: '' }])}
                className={outlineBtnCls}
              >
                프로젝트 더하기
              </button>
              <span className="text-[12px] text-text-faint">
                총중량·공차·감량·운반비도 같은 비율로 나뉘고, 끝수는 마지막 줄에 붙습니다. 첨부한 서류는 나눈 기록마다 붙습니다.
              </span>
            </div>
            {splitProblem && <p className="mt-2 text-[12.5px] text-warning">{splitProblem}</p>}
          </div>
        )}

        {error && <p className="text-[13px] text-danger">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          {!isEdit && (
            <button
              type="button"
              onClick={() => {
                setSplitOn((on) => !on);
                if (splitRows.length === 0) setSplitRows([{ projectId: '', value: '' }]);
              }}
              className={`${outlineBtnCls} mr-auto`}
            >
              <Split size={14} /> {splitOn ? '분배 취소' : '분배'}
            </button>
          )}
          <button type="button" onClick={isEdit ? () => onSaved?.() : reset} className={outlineBtnCls}>
            {isEdit ? '취소' : '초기화'}
          </button>
          <button type="submit" disabled={submitting} className={primaryBtnCls}>
            {submitting ? '저장 중...' : isEdit ? '수정' : '등록'}
          </button>
        </div>
      </form>

      {splitDone > 0 && (
        <div className={`${cardPadCls} mt-4`}>
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-success">
            <CheckCircle2 size={15} /> 분배 {splitDone}건으로 등록했습니다. 서류는 기록마다 붙였습니다.
          </p>
        </div>
      )}

      {created && (
        <div className={`${cardPadCls} mt-4`}>
          <p className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-success">
            <CheckCircle2 size={15} /> 등록 완료. 서류를 더 첨부할 수 있습니다.
          </p>
          <FileUpload label="추가 첨부" fileType="참고서류" parentType="inbound" parentId={created.id} />
        </div>
      )}
    </div>
  );
}
