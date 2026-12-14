import { useEffect, useRef, useState } from 'react';
import { Trash2, ImageOff } from 'lucide-react';
import { API_BASE_URL, api } from '../api/client';
import { auth } from '../lib/firebase';
import { DocumentPreview, type PreviewDoc } from './DocumentPreview';
import type { Attachment } from '../types';

// 자산에 붙은 파일 가운데 사진만 가린다.
// 종류를 「사진」으로 올린 것과, 종류를 잘못 골랐어도 그림 파일인 것을 함께 본다 —
// 종류만 보면 「기타」로 올린 사진이 글자 목록에 묻힌다(고객 커멘트 2026-12).
export const isPhoto = (a: Attachment) =>
  a.fileType === '사진' || /\.(png|jpe?g|gif|webp|bmp)$/i.test(a.fileName ?? '');

// 받아 둔 그림을 화면이 바뀌어도 다시 받지 않는다. 자산 목록은 줄마다 사진이 있어
// 다시 받으면 같은 파일을 수십 번 내려받게 된다.
const cache = new Map<string, string>();

const contentUrl = (id: string) => `${API_BASE_URL}/api/attachments/${id}/content`;

/** 그림 한 장을 받아 화면에 그릴 수 있는 주소로 바꾼다. 화면에 보일 때까지 받지 않는다. */
function useThumb(id: string, hold: HTMLElement | null) {
  const [url, setUrl] = useState<string>(() => cache.get(id) ?? '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (url || !hold) return;
    let alive = true;

    const fetchOne = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(contentUrl(id), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error(String(res.status));
        const objectUrl = URL.createObjectURL(await res.blob());
        cache.set(id, objectUrl);
        if (alive) setUrl(objectUrl);
      } catch {
        if (alive) setFailed(true);
      }
    };

    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        void fetchOne();
      }
    });
    io.observe(hold);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [id, hold, url]);

  return { url, failed };
}

/** 목록 줄에 넣는 작은 사진 한 장. 누르면 크게 연다. */
export function AssetPhotoThumb({
  photo,
  photos,
  alt,
  className = 'h-9 w-12',
}: {
  photo: Attachment;
  photos?: Attachment[];
  alt?: string;
  className?: string;
}) {
  const [hold, setHold] = useState<HTMLElement | null>(null);
  const { url, failed } = useThumb(photo.id, hold);
  const [open, setOpen] = useState(false);
  const list = photos?.length ? photos : [photo];

  return (
    <>
      <button
        type="button"
        ref={setHold}
        title={photo.fileName ?? '사진'}
        onClick={() => setOpen(true)}
        className={`${className} overflow-hidden rounded-[6px] border border-border bg-input`}
      >
        {url ? (
          <img src={url} alt={alt ?? photo.fileName ?? '사진'} className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-text-faint">
            {failed ? <ImageOff size={13} /> : null}
          </span>
        )}
      </button>
      {open && (
        <DocumentPreview
          items={list.map(toPreview)}
          startIndex={Math.max(list.findIndex((p) => p.id === photo.id), 0)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const toPreview = (a: Attachment): PreviewDoc => ({
  id: a.id,
  title: a.fileName ?? '사진',
  fileName: a.fileName,
  contentUrl: contentUrl(a.id),
});

/** 상세에 넣는 사진 격자. 누르면 원본을 크게 열고, 창 안에서 다음 장으로 넘긴다. */
export function AssetPhotoGrid({
  photos,
  onChanged,
}: {
  photos: Attachment[];
  onChanged?: () => void;
}) {
  const busy = useRef(false);

  const remove = async (a: Attachment) => {
    if (busy.current) return;
    if (!window.confirm(`${a.fileName ?? '이 사진'}을(를) 지울까요?`)) return;
    busy.current = true;
    try {
      await api.del(`/api/attachments/${a.id}`);
      cache.delete(a.id);
      onChanged?.();
    } finally {
      busy.current = false;
    }
  };

  if (photos.length === 0) return <p className="mb-3 text-[13px] text-text-faint">올라온 사진이 없습니다.</p>;

  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {photos.map((p) => (
        <div key={p.id} className="relative">
          <AssetPhotoThumb photo={p} photos={photos} className="h-[86px] w-[114px]" />
          <button
            type="button"
            title="사진 지우기"
            onClick={() => remove(p)}
            className="absolute right-1 top-1 rounded-[5px] bg-black/55 p-1 text-white hover:bg-black/75"
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
