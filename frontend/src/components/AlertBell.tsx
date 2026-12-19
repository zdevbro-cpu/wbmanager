import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { FormModal } from './FormModal';
import { Badge, type BadgeTone } from './ui/Badge';
import { cardCls } from './ui/classes';

// 오늘의 알림 — 위쪽 머리줄의 종과 하루 한 번 뜨는 팝업(리뷰 12/17 #11).
// 오늘 적용되는 단가 공지, 30일 안 보험 만기, 7일 안 정비 예정을 모아 보여 준다.
// 관리자와 운영자에게만 띄운다. 서버도 같은 기준으로 다른 계층에는 빈 목록을 준다.

interface TodayAlert {
  kind: 'notice' | 'insurance' | 'maintenance';
  id: string;
  title: string;
  detail: string;
  date: string;
  daysLeft: number;
  applied?: boolean;
  link: string;
}

const KIND: Record<TodayAlert['kind'], { label: string; tone: BadgeTone }> = {
  notice: { label: '단가 공지', tone: 'blue' },
  insurance: { label: '보험 만기', tone: 'amber' },
  maintenance: { label: '정비 예정', tone: 'teal' },
};

const when = (a: TodayAlert) => {
  if (a.kind === 'notice') return a.applied ? '오늘 적용 · 반영됨' : '오늘 적용';
  if (a.daysLeft < 0) return `${-a.daysLeft}일 지남`;
  if (a.daysLeft === 0) return '오늘';
  return `D-${a.daysLeft}`;
};

function AlertList({ items, onPick }: { items: TodayAlert[]; onPick: (a: TodayAlert) => void }) {
  if (items.length === 0) {
    return <p className="px-3 py-4 text-center text-[12.5px] text-text-faint">오늘 알림이 없습니다.</p>;
  }
  return (
    <div className="max-h-[360px] overflow-y-auto">
      {items.map((a) => (
        <button
          key={`${a.kind}-${a.id}`}
          type="button"
          onClick={() => onPick(a)}
          className="flex w-full items-start gap-2 border-b border-border px-3 py-2 text-left text-[12.5px] last:border-0 hover:bg-hover"
        >
          <span className="shrink-0">
            <Badge tone={KIND[a.kind].tone}>{KIND[a.kind].label}</Badge>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-text-strong">{a.title}</span>
            <span className="block truncate text-text-sub">{a.detail}</span>
          </span>
          <span className={`shrink-0 ${a.daysLeft < 0 ? 'font-semibold text-danger' : 'text-text-faint'}`}>{when(a)}</span>
        </button>
      ))}
    </div>
  );
}

export function AlertBell() {
  const { appUser } = useAuth();
  const navigate = useNavigate();
  const allowed = appUser?.role === 'admin' || appUser?.roleKey === 'operator';
  const [items, setItems] = useState<TodayAlert[]>([]);
  const [today, setToday] = useState('');
  const [open, setOpen] = useState(false);
  const [popup, setPopup] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const seenKey = `wb.alertPopup.${appUser?.id ?? ''}`;

  const load = useCallback(() => {
    if (!allowed) return;
    api
      .get<{ allowed: boolean; today: string; items: TodayAlert[] }>('/api/alerts/today')
      .then((r) => {
        setItems(r.items);
        setToday(r.today);
        // 하루 첫 접속 때 한 번만 띄운다. X로 닫으면 그날은 다시 띄우지 않는다.
        if (r.items.length > 0 && localStorage.getItem(seenKey) !== r.today) setPopup(true);
      })
      .catch(() => setItems([]));
  }, [allowed, seenKey]);

  useEffect(() => {
    load();
  }, [load]);

  // 펼친 목록 바깥을 누르면 닫는다.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!allowed) return null;

  const closePopup = () => {
    if (today) localStorage.setItem(seenKey, today);
    setPopup(false);
  };
  const pick = (a: TodayAlert) => {
    setOpen(false);
    if (popup) closePopup();
    navigate(a.link);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        title="오늘의 알림"
        aria-label="오늘의 알림"
        aria-expanded={open}
        onClick={() => {
          if (!open) load();
          setOpen((v) => !v);
        }}
        className="relative flex items-center text-text-sub hover:text-text-strong"
      >
        <Bell size={16} />
        {items.length > 0 && (
          <span className="absolute -top-1.5 -right-2 min-w-[16px] rounded-full bg-danger px-1 text-center text-[10px] leading-[16px] font-bold text-white">
            {items.length > 99 ? '99+' : items.length}
          </span>
        )}
      </button>

      {open && (
        <div className={`${cardCls} absolute top-[30px] right-0 z-20 w-[380px] overflow-hidden`}>
          <div className="border-b border-border px-3 py-2 text-[13px] font-bold text-text-strong">
            오늘의 알림 <span className="font-normal text-text-faint">{items.length}건</span>
          </div>
          <AlertList items={items} onPick={pick} />
        </div>
      )}

      {popup && (
        <FormModal title={`오늘의 알림 ${items.length}건`} icon={Bell} onClose={closePopup}>
          <p className="mb-2 text-[12.5px] text-text-sub">
            오늘 적용되는 단가 공지, 30일 안의 보험 만기, 7일 안의 정비 예정입니다. 줄을 누르면 해당 화면으로 갑니다.
          </p>
          <div className="rounded-[8px] border border-border">
            <AlertList items={items} onPick={pick} />
          </div>
        </FormModal>
      )}
    </div>
  );
}
