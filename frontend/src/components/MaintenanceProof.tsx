import { useState } from 'react';
import { Paperclip, Trash2, AlertTriangle } from 'lucide-react';
import { API_BASE_URL, api } from '../api/client';
import { FormModal } from './FormModal';
import { FileUpload } from './FileUpload';
import { DocumentPreview, type PreviewDoc } from './DocumentPreview';
import { outlineBtnCls } from './ui/classes';
import type { Attachment, AssetMaintenance } from '../types';

// 돈이 나간 정비는 명세서·영수증이 있어야 나중에 정산을 맞출 수 있다.
// 막지는 않는다 — 현장에서 증빙을 나중에 받는 일이 있고, 이미 쌓인 기록에는 증빙이 없다.
// 대신 비어 있다는 것이 목록에서 바로 보이게 한다.
export const PROOF_TYPES = ['명세서', '영수증', '견적서', '사진', '기타'];
const NEEDS_PROOF = ['수리', '소모품교체', '사고수리'];

/** 이 정비에 증빙이 있어야 하는가 — 돈이 나간 수리·소모품교체·사고수리 */
export const needsProof = (m: { maintType: string; cost?: string | null }) =>
  NEEDS_PROOF.includes(m.maintType) && Number(m.cost ?? 0) > 0;

const toPreview = (a: Attachment): PreviewDoc => ({
  id: a.id,
  title: a.fileName ?? '증빙',
  fileName: a.fileName,
  contentUrl: `${API_BASE_URL}/api/attachments/${a.id}/content`,
});

/**
 * 목록 한 줄에 들어가는 증빙 칸.
 * 붙어 있으면 건수를, 있어야 하는데 없으면 「증빙 없음」을 보여 준다.
 * 누르면 그 자리에서 보고 올리고 지운다.
 */
export function MaintenanceProofCell({
  maintenance,
  onChanged,
}: {
  maintenance: AssetMaintenance;
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const files = maintenance.attachments ?? [];
  const missing = files.length === 0 && needsProof(maintenance);

  return (
    <>
      <button
        type="button"
        title={files.length ? '증빙 보기' : '증빙 올리기'}
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[6px] px-1 text-[12.5px] hover:underline ${
          files.length ? 'text-text-mid' : missing ? 'text-amber-700' : 'text-text-faint'
        }`}
      >
        {missing ? <AlertTriangle size={13} /> : <Paperclip size={13} />}
        {files.length ? files.length : missing ? '증빙 없음' : '올리기'}
      </button>
      {open && (
        <MaintenanceProofModal
          maintenance={maintenance}
          onClose={() => setOpen(false)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}

/** 증빙 보기·올리기·지우기 — 정비 한 건에 붙은 파일을 한 창에서 다룬다. */
export function MaintenanceProofModal({
  maintenance,
  onClose,
  onChanged,
}: {
  maintenance: AssetMaintenance;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const files = maintenance.attachments ?? [];

  const remove = async (a: Attachment) => {
    if (busy) return;
    if (!window.confirm(`${a.fileName ?? '이 파일'}을(를) 지울까요?`)) return;
    setBusy(true);
    try {
      await api.del(`/api/attachments/${a.id}`);
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const when = (maintenance.completedAt ?? maintenance.requestedAt ?? '').slice(0, 10);
  const cost = Number(maintenance.cost ?? 0);

  return (
    <FormModal title="정비 증빙" icon={Paperclip} onClose={onClose}>
      <p className="mb-1 text-[13px] font-semibold text-text-strong">
        {maintenance.asset?.assetNo ? `${maintenance.asset.assetNo} · ` : ''}
        {maintenance.maintType}
        {when ? ` · ${when}` : ''}
        {cost > 0 ? ` · ${cost.toLocaleString()}원` : ''}
      </p>
      <p className="mb-3 text-[12.5px] text-text-sub">
        {maintenance.action ?? maintenance.symptom ?? ''}
      </p>

      {files.length === 0 ? (
        <p className="mb-3 text-[13px] text-text-faint">
          {needsProof(maintenance)
            ? '올라온 증빙이 없습니다. 명세서나 영수증을 올려 두면 나중에 정산을 맞출 때 찾아볼 수 있습니다.'
            : '올라온 증빙이 없습니다.'}
        </p>
      ) : (
        <ul className="mb-3 space-y-1">
          {files.map((a, i) => (
            <li key={a.id} className="flex items-center gap-2 text-[13px]">
              <span className="shrink-0 rounded-[5px] bg-hover px-1.5 py-0.5 text-[11.5px] text-text-sub">
                {a.fileType ?? '기타'}
              </span>
              <button type="button" onClick={() => setPreview(i)} className="truncate text-primary hover:underline">
                {a.fileName ?? '파일'}
              </button>
              <button
                type="button"
                title="증빙 지우기"
                onClick={() => remove(a)}
                className="ml-auto shrink-0 rounded-[6px] p-1 text-text-sub hover:bg-hover hover:text-danger"
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <FileUpload
        label="증빙 올리기 — 여러 장을 한 번에 고르실 수 있습니다"
        fileType="명세서"
        fileTypeOptions={PROOF_TYPES}
        parentType="asset_maintenance"
        parentId={maintenance.id}
        multiple
        onUploaded={onChanged}
      />

      <div className="mt-3 flex justify-end">
        <button type="button" onClick={onClose} className={outlineBtnCls}>
          닫기
        </button>
      </div>

      {preview !== null && (
        <DocumentPreview items={files.map(toPreview)} startIndex={preview} onClose={() => setPreview(null)} />
      )}
    </FormModal>
  );
}
