import { useState } from 'react';
import { api } from '../api/client';
import { StagedFileUpload } from './StagedFileUpload';
import { uploadStagedFiles } from '../lib/uploadStaged';
import { PROOF_TYPES, needsProof } from './MaintenanceProof';
import { useCommonCodes, useVendors } from '../hooks/useMasters';
import { NumberInput } from './ui/NumberInput';
import { primaryBtnCls, outlineBtnCls, inputCls } from './ui/classes';
import { DateField } from './ui/DateField';

const DEFAULT_TYPES = ['정기점검', '수리', '소모품교체', '사고수리', '법정검사', '교정'];
const STATUSES = ['요청', '진행중', '완료'];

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
  // 증빙은 정비 건에 붙으므로 등록 전에는 담아만 두었다가 저장 직후 한꺼번에 올린다.
  // 입고·출고 폼과 같은 방식이다. 나중에 증빙이 확인되면 목록의 증빙 칸에서 더 올릴 수 있다.
  const [proofFiles, setProofFiles] = useState<File[]>([]);
  const [proofType, setProofType] = useState(PROOF_TYPES[0] ?? '명세서');
  const [savedId, setSavedId] = useState('');
  const [note, setNote] = useState('');

  const wantProof = needsProof({ maintType, cost });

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
      if (!created?.id) {
        onDone();
        return;
      }
      setSavedId(created.id);

      // 담아 둔 증빙을 이어서 올린다. 한 건이 실패해도 나머지는 올린다.
      let failed = 0;
      for (const [i, file] of proofFiles.entries()) {
        setNote(`증빙 ${i + 1}/${proofFiles.length} 올리는 중...`);
        try {
          await uploadStagedFiles([{ fileType: proofType, files: [file] }], 'asset_maintenance', created.id);
        } catch {
          failed += 1;
        }
      }
      setNote('');

      // 정비는 이미 등록됐으므로 다시 보내지 않는다. 증빙만 실패하면 알리고 닫게 둔다.
      if (failed > 0) {
        setError(`정비는 등록했습니다. 증빙 ${failed}건이 올라가지 않았습니다 — 정비 현황의 증빙 칸에서 다시 올려 주세요.`);
        return;
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : '등록 실패');
    } finally {
      setSubmitting(false);
    }
  };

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
            {wantProof && <span className="ml-1 font-normal text-primary">— 아래에 증빙을 함께 올려 주세요</span>}
          </label>
          <NumberInput value={cost} onChange={setCost} />
        </div>
        <div className="col-span-2">
          <label className={labelCls}>
            다음 예정일 <span className="font-normal text-text-faint">— 입력하면 자산 일정으로 등록되어 알림에 표시됩니다</span>
          </label>
          <DateField value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>증빙 종류</label>
          <select value={proofType} onChange={(e) => setProofType(e.target.value)} className={inputCls}>
            {PROOF_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <StagedFileUpload
            label="증빙"
            files={proofFiles}
            setFiles={setProofFiles}
            hint="등록하면 함께 올라갑니다 — 나중에 받은 증빙은 정비 현황에서 더 올릴 수 있습니다"
          />
        </div>
      </div>

      {wantProof && proofFiles.length === 0 && (
        <p className="mt-2 text-[12.5px] text-amber-700">
          비용이 들어간 {maintType}입니다 — 증빙 없이 등록됩니다. 나중에 정비 현황의 증빙 칸에서 올리실 수 있습니다.
        </p>
      )}
      {note && <p className="mt-2 text-[12.5px] text-text-sub">{note}</p>}

      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}

      <div className="mt-3 flex justify-end gap-2">
        {onCancel && !savedId && (
          <button type="button" onClick={onCancel} className={outlineBtnCls}>
            취소
          </button>
        )}
        {savedId ? (
          <button type="button" onClick={onDone} className={primaryBtnCls}>
            닫기
          </button>
        ) : (
          <button type="submit" disabled={submitting} className={primaryBtnCls}>
            {submitting ? '등록 중...' : proofFiles.length > 0 ? `정비 등록 — 증빙 ${proofFiles.length}건 함께` : '정비 등록'}
          </button>
        )}
      </div>
    </form>
  );
}
