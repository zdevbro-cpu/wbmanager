import { useState } from 'react';
import { UploadCloud, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../api/client';

interface FileUploadProps {
  label: string;
  fileType: string;
  /** 올리는 사람이 서류 종류를 고르게 한다. 종류가 문서관리에서 들어갈 자리를 정한다. */
  fileTypeOptions?: string[];
  parentType:
    | 'inbound'
    | 'waste_inbound'
    | 'outbound_sale'
    | 'waste_outbound'
    | 'vehicle_maintenance'
    | 'vehicle'
    | 'asset'
    | 'asset_maintenance';
  parentId: string;
  /** 사진처럼 여러 장을 한 번에 올려야 하는 자리 — 고른 파일을 차례로 올린다. */
  multiple?: boolean;
  onUploaded?: () => void;
}

// 계량증명서 등 증빙 파일을 Google Drive에 업로드하고 트랜잭션에 연결한다.
export function FileUpload({ label, fileType, fileTypeOptions, parentType, parentId, multiple, onUploaded }: FileUploadProps) {
  const [status, setStatus] = useState<'idle' | 'uploading' | 'done' | 'error'>('idle');
  const [picked, setPicked] = useState(fileTypeOptions?.[0] ?? fileType);
  const [progress, setProgress] = useState('');

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    setStatus('uploading');
    let failed = 0;
    // 한 번에 한 장씩 올린다 — 서버가 파일 하나씩 받고, 한 장이 실패해도 나머지는 올라간다.
    for (const [i, file] of files.entries()) {
      if (files.length > 1) setProgress(`${i + 1}/${files.length}`);
      const formData = new FormData();
      formData.append('file', file);
      formData.append('fileType', fileTypeOptions ? picked : fileType);
      formData.append('parentType', parentType);
      formData.append('parentId', parentId);
      try {
        await api.post('/api/attachments', formData);
      } catch {
        failed += 1;
      }
    }
    setProgress('');
    e.target.value = '';
    setStatus(failed === files.length ? 'error' : 'done');
    if (failed < files.length) onUploaded?.();
  };

  return (
    <div className="mb-3">
      <label className="mb-1.5 block text-[13px] font-semibold text-text-mid">{label}</label>
      {fileTypeOptions && (
        <select
          value={picked}
          onChange={(e) => setPicked(e.target.value)}
          aria-label="서류 종류"
          className="mb-1.5 w-full rounded-[8px] border border-border bg-input px-2 py-1.5 text-[12.5px] text-input-text"
        >
          {fileTypeOptions.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )}
      <label
        className={[
          'flex h-[38px] w-fit cursor-pointer items-center gap-2 rounded-[8px] border border-border bg-input px-3 text-[13px] text-text-mid hover:bg-hover',
          !parentId && 'pointer-events-none opacity-50',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <UploadCloud size={15} />
        파일 선택
        <input type="file" multiple={multiple} onChange={handleChange} disabled={!parentId} className="hidden" />
      </label>
      {status === 'uploading' && <p className="mt-1.5 text-[12.5px] text-text-sub">업로드 중{progress ? ` ${progress}` : ''}...</p>}
      {status === 'done' && (
        <p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-success">
          <CheckCircle2 size={14} /> 업로드 완료
        </p>
      )}
      {status === 'error' && (
        <p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-danger">
          <XCircle size={14} /> 업로드 실패
        </p>
      )}
      {!parentId && <p className="mt-1.5 text-[12px] text-text-faint">먼저 등록을 완료해야 첨부할 수 있습니다.</p>}
    </div>
  );
}
