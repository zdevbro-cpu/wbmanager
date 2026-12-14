import { useState } from 'react';
import { Paperclip } from 'lucide-react';
import { api } from '../api/client';
import { FileUpload } from './FileUpload';
import { PROOF_TYPES } from './MaintenanceProof';
import { useCommonCodes, useVendors } from '../hooks/useMasters';
import { NumberInput } from './ui/NumberInput';
import { primaryBtnCls, outlineBtnCls, inputCls } from './ui/classes';
import { DateField } from './ui/DateField';

const DEFAULT_TYPES = ['정기점검', '수리', '소모품교체', '사고수리', '법정검사', '교정'];
const STATUSES = ['요청', '진행중', '완료'];

const NEEDS_PROOF = ['수리', '소모품교체', '사고수리'];

const labelCls = 'mb-1.5 block text-[13px] font-semibold text-text-mid';

// 자산 정비 등록 — 자산 상세와 정비 현황 화면에서 같은 폼을 쓴다.
// 다음 예정일을 넣으면 서버가 자산 일정을 함께 만들어 만료 알림에 잡히게 한다.
export function AssetMaintenanceForm({
  assetId,
  onDone,
  onCancel,
}: {
  assetId: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { vendors } = useVendors();
  const { labels: codeTypes } = useCommonCodes('정비 구분');
  const types = codeTypes.length > 0 ? codeTypes : DEFAULT_TYPES;

  const [maintType, setMaintType] = useState(types[0] ?? '정기점검');
  const [status, setStatus] = useState('완료');
  const [vendorId, setVendorId] = useState('');
  const [requestedAt, setRequestedAt] = useState('');
  const [completedAt, setCompletedAt] = useState('');
  const [mileageAt, setMileageAt] = useState('');
  const [cost, setCost] = useState('');
  const [symptom, setSymptom] = useState('');
  const [action, setAction] = useState('');
  const [parts, setParts] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // 증빙은 정비 건에 붙이므로 저장해서 id가 생긴 뒤에야 올릴 수 있다.
  const [savedId, setSavedId] = useState('');
  const [proofCnt, setProofCnt] = useState(0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const created = await api.post<{ id: string }>(`/api/assets/${assetId}/maintenances`, {
        maintType,
        status,
        vendorId: vendorId || undefined,
        requestedAt: requestedAt || undefined,
        completedAt: completedAt || undefined,
        mileageAt: mileageAt || undefined,
        cost: cost || undefined,
        symptom: symptom || undefined,
        action: action || undefined,
        parts: parts || undefined,
        nextDueDate: nextDueDate || undefined,
      });
      // 등록 뒤에 증빙 올릴 자리를 연다. 비용이 없는 정비도 검사증·점검표를 붙일 일이 있다.
      if (created?.id) setSavedId(created.id);
      else onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : '등록 실패');
    } finally {
      setSubmitting(false);
    }
  };

  if (savedId) {
    return (
      <div className="rounded-[10px] border border-primary/40 bg-input p-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-text-strong">
          <Paperclip size={15} className="text-primary" />
          정비를 등록했습니다 — 증빙 첨부
        </div>
        <p className="mb-3 text-[12.5px] text-text-sub">
          {Number(cost) > 0 && NEEDS_PROOF.includes(maintType)
            ? `비용 ${Number(cost).toLocaleString()}원이 들어간 ${maintType}입니다. 명세서·영수증을 올려 두면 나중에 정산을 맞출 때 찾아볼 수 있습니다.`
            : '명세서·영수증·점검표를 올려 두실 수 있습니다.'}{' '}
          지금 올리지 않아도 정비 현황이나 자산 상세의 증빙 칸에서 나중에 올릴 수 있습니다.
        </p>
        <FileUpload
          label="증빙 올리기 — 여러 장을 한 번에 고르실 수 있습니다"
          fileType="명세서"
          fileTypeOptions={PROOF_TYPES}
          parentType="asset_maintenance"
          parentId={savedId}
          multiple
          onUploaded={() => setProofCnt((n) => n + 1)}
        />
        <div className="mt-3 flex items-center justify-end gap-2">
          {proofCnt > 0 && <span className="text-[12.5px] text-text-sub">증빙 {proofCnt}건 올림</span>}
          <button type="button" onClick={onDone} className={primaryBtnCls}>
            완료
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-[10px] border border-primary/40 bg-input p-3.5">
      <div className="grid grid-cols-3 gap-x-3 gap-y-3">
        <div>
          <label className={labelCls}>정비 구분</label>
          <select value={maintType} onChange={(e) => setMaintType(e.target.value)} className={inputCls}>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>상태</label>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>정비업체</label>
          <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className={inputCls}>
            <option value="">선택</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>요청일</label>
          <DateField value={requestedAt} onChange={(e) => setRequestedAt(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>완료일</label>
          <DateField value={completedAt} onChange={(e) => setCompletedAt(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>계기판(km)</label>
          <NumberInput value={mileageAt} onChange={setMileageAt} />
        </div>

        <div>
          <label className={labelCls}>증상</label>
          <input value={symptom} onChange={(e) => setSymptom(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>조치 내용</label>
          <input value={action} onChange={(e) => setAction(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>교체 부품</label>
          <input value={parts} onChange={(e) => setParts(e.target.value)} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>
            비용(원)
            {Number(cost) > 0 && NEEDS_PROOF.includes(maintType) && (
              <span className="ml-1 font-normal text-primary">— 등록 후 증빙을 올리실 수 있습니다</span>
            )}
          </label>
          <NumberInput value={cost} onChange={setCost} />
        </div>
        <div className="col-span-2">
          <label className={labelCls}>
            다음 예정일 <span className="font-normal text-text-faint">— 입력하면 자산 일정으로 등록되어 알림에 표시됩니다</span>
          </label>
          <DateField value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} className={inputCls} />
        </div>
      </div>

      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}

      <div className="mt-3 flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className={outlineBtnCls}>
            취소
          </button>
        )}
        <button type="submit" disabled={submitting} className={primaryBtnCls}>
          {submitting ? '등록 중...' : '정비 등록'}
        </button>
      </div>
    </form>
  );
}
