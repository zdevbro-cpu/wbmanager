import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Settings, Building2, Package, Plus, Eye, Trash2, RotateCcw, Upload, Download } from 'lucide-react';
import { api } from '../api/client';
import { downloadFile } from '../lib/download';
import { ExcelDownloadButton, excelSheet, excelNum } from '../components/ExcelDownloadButton';
import { CommonCodePage } from './CommonCodePage';
import { ExternalVehicleSection } from '../components/ExternalVehicleSection';
import { ExternalDriverSection } from '../components/ExternalDriverSection';
import { VendorItemSection } from '../components/VendorItemSection';
import { useVendors, useItemMasters } from '../hooks/useMasters';
import { Badge } from '../components/ui/Badge';
import { FormModal } from '../components/FormModal';
import { FilterField } from '../components/FilterField';
import { useAuth } from '../context/AuthContext';
import {
  pageTitleCls,
  sectionTitleCls,
  cardCls,
  primaryBtnCls,
  outlineBtnCls,
  inputCls,
  thCls,
  tdCls,
  trCls,
} from '../components/ui/classes';
import type { Vendor, ItemMaster } from '../types';

interface CodeGroup {
  value: string;
  label: string;
  nextCode: string;
}

const labelCls = 'mb-1.5 block text-[13px] font-semibold text-text-mid';
const show = (v?: string | null) => (v == null || v === '' ? '-' : v);

const VENDOR_TYPES = ['매입처', '매각처', '자회사', '폐기물업체', '정비업체'];
const USAGE_TYPES = ['공용', '매입전용', '매출전용'];

const iconBtnCls = 'rounded-[6px] p-1 text-text-sub hover:bg-hover hover:text-text-strong';

// 마스터 관리 — 거래처·품목을 2열로 나란히 두고, 각 열은 검색 + 목록 + 신규등록으로 구성한다.
// 공통코드와 한 화면에 있으면 목록이 길어질수록 아래로 밀려서 별도 탭으로 분리했다.
// 마스터 관리 — 거래처·품목·공통코드를 기능별 탭으로 나눈다.
// 한 화면에 모아 두면 목록이 길어질수록 아래 것이 밀려 내려가 찾기 어려워진다.
type MasterTab = 'vendors' | 'items' | 'codes' | 'vehicles' | 'drivers' | 'vendorItems';

export function MasterManagementPage({ embedded = false }: { embedded?: boolean }) {
  const { vendors, reload: reloadVendors } = useVendors();
  const { items, reload: reloadItems } = useItemMasters();
  const [tab, setTab] = useState<MasterTab>('codes');
  // 탭마다 몇 건인지 보여 준다. 목록을 열지 않고도 어디에 무엇이 쌓였는지 알 수 있어야 한다.
  const [counts, setCounts] = useState({ codes: 0, vehicles: 0, drivers: 0 });

  const loadCounts = useCallback(() => {
    Promise.all([
      api.get<unknown[]>('/api/common-codes?includeInactive=true'),
      api.get<unknown[]>('/api/assets?assetType=VEHICLE&isCompany=false'),
      api.get<unknown[]>('/api/external-drivers'),
    ]).then(([codes, vehicles, drivers]) =>
      setCounts({ codes: codes.length, vehicles: vehicles.length, drivers: drivers.length }),
    );
  }, []);

  // 탭을 옮길 때마다 다시 센다 — 방금 지우거나 고친 것이 숫자에 바로 반영되어야 한다.
  useEffect(() => {
    loadCounts();
  }, [loadCounts, tab]);

  return (
    <div>
      {!embedded && (
        <div className="mb-5 flex items-center gap-2">
          <Settings size={20} className="text-primary" />
          <h1 className={pageTitleCls}>마스터 관리</h1>
        </div>
      )}

      <div className="mb-5 flex gap-1 border-b border-border">
        <MasterTabButton active={tab === 'codes'} onClick={() => setTab('codes')}>
          공통코드 <span className="ml-1 font-semibold text-text-faint">{counts.codes}</span>
        </MasterTabButton>
        <MasterTabButton active={tab === 'vendors'} onClick={() => setTab('vendors')}>
          거래처 <span className="ml-1 font-semibold text-text-faint">{vendors.length}</span>
        </MasterTabButton>
        <MasterTabButton active={tab === 'items'} onClick={() => setTab('items')}>
          품목 <span className="ml-1 font-semibold text-text-faint">{items.length}</span>
        </MasterTabButton>
        <MasterTabButton active={tab === 'vehicles'} onClick={() => setTab('vehicles')}>
          계근 차량 <span className="ml-1 font-semibold text-text-faint">{counts.vehicles}</span>
        </MasterTabButton>
        <MasterTabButton active={tab === 'drivers'} onClick={() => setTab('drivers')}>
          운전자 <span className="ml-1 font-semibold text-text-faint">{counts.drivers}</span>
        </MasterTabButton>
        {/* 업체품목 — 매각처가 부르는 품목명. 단가관리가 이 목록 위에서 돈다. */}
        <MasterTabButton active={tab === 'vendorItems'} onClick={() => setTab('vendorItems')}>
          업체품목
        </MasterTabButton>
      </div>

      {tab === 'vendorItems' ? (
        <VendorItemSection />
      ) : tab === 'drivers' ? (
        <ExternalDriverSection />
      ) : tab === 'vehicles' ? (
        <ExternalVehicleSection />
      ) : tab === 'codes' ? (
        <div>
          <p className="mb-4 text-[13px] text-text-sub">
            등록 화면에서 반복 입력되는 값 목록입니다. 기록 시점의 문자열로 저장되므로, 여기서 지워도 과거 데이터는 그대로
            남고 선택 목록에서만 사라집니다.
          </p>
          <CommonCodePage embedded />
        </div>
      ) : (
        <div className="h-[calc(100vh-260px)] min-h-[420px]">
          {tab === 'vendors' ? (
            <VendorSection vendors={vendors} reload={reloadVendors} />
          ) : (
            <ItemSection items={items} reload={reloadItems} />
          )}
        </div>
      )}
    </div>
  );
}

function MasterTabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        '-mb-px border-b-2 px-4 py-2 text-[14px] font-bold transition-colors',
        active ? 'border-primary text-text-strong' : 'border-transparent text-text-sub hover:text-text-strong',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

function SectionHead({
  icon: Icon,
  title,
  count,
  total,
  onAdd,
}: {
  icon: typeof Building2;
  title: string;
  count: number;
  total: number;
  onAdd: () => void;
}) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <Icon size={17} className="text-primary" />
      <h2 className={sectionTitleCls}>{title}</h2>
      <span className="text-[13px] text-text-sub">
        {count}건{count !== total ? ` / ${total}건` : ''}
      </span>
      <button type="button" onClick={onAdd} className={`${primaryBtnCls} ml-auto`}>
        <Plus size={15} /> 신규등록
      </button>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border pb-1.5">
      <dt className="text-[12.5px] text-text-sub">{label}</dt>
      <dd className="text-[13px] font-semibold text-text-strong">{value}</dd>
    </div>
  );
}

// ── 엑셀 일괄 등록 ──────────────────────────
// 거래처·품목이 같은 모양을 쓴다. 결과는 새로 넣은 수·고친 수·건너뛴 줄을 보여 준다.
interface BulkResult {
  추가: number;
  수정: number;
  오류: { 행: number; 사유: string }[];
  모르는열: string[];
}

function BulkUploadBar({
  uploadPath,
  templatePath,
  templateName,
  hint,
  onDone,
  extra,
}: {
  uploadPath: string;
  templatePath: string;
  templateName: string;
  hint: string;
  onDone: () => void;
  extra?: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BulkResult | null>(null);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const form = new FormData();
      form.append('file', file);
      setResult(await api.post<BulkResult>(uploadPath, form));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : '업로드에 실패했습니다.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="mb-3 shrink-0">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload(file);
          }}
        />
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={primaryBtnCls}>
          <Upload size={15} /> {busy ? '올리는 중…' : '엑셀 업로드'}
        </button>
        <button type="button" onClick={() => downloadFile(templatePath, templateName)} className={outlineBtnCls}>
          <Download size={15} /> 양식 내려받기
        </button>
        {extra}
        <span className="text-[12.5px] text-text-faint">{hint}</span>
      </div>

      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}

      {result && (
        <div className="mt-2 rounded-[10px] border border-border bg-input p-3 text-[12.5px]">
          <p className="font-bold text-text-strong">
            새로 등록 {result.추가}건 · 덮어씀 {result.수정}건
            {result.오류.length > 0 && <span className="text-danger"> · 건너뜀 {result.오류.length}건</span>}
          </p>
          {result.오류.length > 0 && (
            <ul className="mt-1 max-h-[120px] space-y-0.5 overflow-y-auto text-text-sub">
              {result.오류.map((e) => (
                <li key={e.행}>
                  {e.행}행 — {e.사유}
                </li>
              ))}
            </ul>
          )}
          {result.모르는열.length > 0 && (
            <p className="mt-1 text-warning">
              알아보지 못한 열(무시함): {result.모르는열.join(', ')} — 양식의 머리글 이름과 같은지 확인하세요.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── 거래처 마스터 ──────────────────────────

function VendorSection({ vendors, reload }: { vendors: Vendor[]; reload: () => void }) {
  const [q, setQ] = useState('');
  const [vendorType, setVendorType] = useState('');
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Vendor | null>(null);
  const [detailEdit, setDetailEdit] = useState(false);
  const [error, setError] = useState('');

  const rows = useMemo(() => {
    const keyword = q.trim().toLowerCase();
    return vendors.filter((v) => {
      if (vendorType && v.vendorType !== vendorType) return false;
      if (!keyword) return true;
      return [v.name, v.bizRegNo, v.ceoName, v.contactName, v.contactPhone, v.phone]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(keyword);
    });
  }, [vendors, q, vendorType]);

  const promote = async (id: string) => {
    await api.patch(`/api/vendors/${id}/promote`, {});
    reload();
  };

  const remove = async (v: Vendor) => {
    if (!window.confirm(`거래처 '${v.name}'을(를) 삭제할까요?`)) return;
    setError('');
    try {
      await api.del(`/api/vendors/${v.id}`);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '삭제 실패');
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col">
      <SectionHead
        icon={Building2}
        title="거래처 마스터"
        count={rows.length}
        total={vendors.length}
        onAdd={() => setOpen(true)}
      />
      <p className="mb-3 shrink-0 text-[12.5px] text-text-faint">세금계산서 발행에 필요한 사업자 정보를 함께 등록합니다.</p>
      <BulkUploadBar
        uploadPath="/api/vendors/bulk-upload"
        templatePath="/api/vendors/bulk-template"
        templateName="거래처_양식.xlsx"
        hint="같은 거래처명이 있으면 파일 값으로 덮어씁니다. 빈 칸은 기존 값을 그대로 둡니다."
        onDone={reload}
        extra={
          <ExcelDownloadButton
            fileName="거래처"
            conditions={[vendorType && `구분: ${vendorType}`, q.trim() && `검색어: ${q.trim()}`].filter(Boolean).join(' · ') || '조건: 전체'}
            sheets={[
              excelSheet('거래처', rows, [
                { header: '거래처명', value: (v) => v.name, width: 22 },
                { header: '구분', value: (v) => v.vendorType, width: 10 },
                { header: '사업자등록번호', value: (v) => v.bizRegNo, width: 14 },
                { header: '법인등록번호', value: (v) => v.corpRegNo, width: 16 },
                { header: '대표자', value: (v) => v.ceoName, width: 10 },
                { header: '업태', value: (v) => v.bizType, width: 12 },
                { header: '종목', value: (v) => v.bizItem, width: 12 },
                { header: '주소', value: (v) => v.address, width: 36 },
                { header: '전화', value: (v) => v.phone, width: 14 },
                { header: '팩스', value: (v) => v.fax, width: 14 },
                { header: '담당자', value: (v) => v.contactName, width: 10 },
                { header: '담당자 연락처', value: (v) => v.contactPhone, width: 14 },
                { header: '메일', value: (v) => v.contactEmail, width: 22 },
                { header: '비고', value: (v) => v.memo, width: 20 },
                { header: '임시', value: (v) => (v.isTemporary ? '임시' : ''), width: 6 },
              ]),
            ]}
          />
        }
      />

      <div
        className={`${cardCls} mb-3 shrink-0 grid items-end gap-2 p-3 [grid-template-columns:minmax(0,1fr)_minmax(0,130px)_auto]`}
      >
        <FilterField label="검색어">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="거래처명 / 사업자번호 / 대표자 / 담당자"
            className={inputCls}
          />
        </FilterField>
        <FilterField label="구분">
          <select value={vendorType} onChange={(e) => setVendorType(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            {VENDOR_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </FilterField>
        <button
          type="button"
          onClick={() => {
            setQ('');
            setVendorType('');
          }}
          className={`${outlineBtnCls} whitespace-nowrap px-3`}
        >
          <RotateCcw size={15} /> 초기화
        </button>
      </div>

      {error && <p className="mb-2 shrink-0 text-[13px] text-danger">{error}</p>}

      <div className={`${cardCls} min-h-0 flex-1 overflow-auto`}>
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-[1] bg-card">
            <tr className="border-y border-border">
              <th className={thCls}>거래처명</th>
              <th className={thCls}>구분</th>
              <th className={thCls}>사업자등록번호</th>
              <th className={thCls}>담당자</th>
              <th className={thCls}>연락처</th>
              <th className={thCls}>관리</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id} className={trCls}>
                <td className={`${tdCls} font-semibold text-text-strong`}>
                  <span className="flex items-center gap-1.5">
                    {v.name}
                    {v.isTemporary && <Badge tone="amber">임시</Badge>}
                  </span>
                </td>
                <td className={tdCls}>{show(v.vendorType)}</td>
                <td className={`${tdCls} tabular whitespace-nowrap`}>{show(v.bizRegNo)}</td>
                <td className={tdCls}>{show(v.contactName)}</td>
                <td className={`${tdCls} tabular whitespace-nowrap`}>{show(v.contactPhone ?? v.phone)}</td>
                <td className={`${tdCls} whitespace-nowrap`}>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      title="상세"
                      onClick={() => {
                        setDetailEdit(false);
                        setDetail(v);
                      }}
                      className={iconBtnCls}
                    >
                      <Eye size={15} />
                    </button>
                    <button
                      type="button"
                      title="삭제"
                      onClick={() => remove(v)}
                      className="rounded-[6px] p-1 text-text-sub hover:bg-hover hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                    {v.isTemporary && (
                      <button
                        type="button"
                        onClick={() => promote(v.id)}
                        className="text-[12px] font-semibold text-primary hover:underline"
                      >
                        정식 승격
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[13px] text-text-faint">
                  {vendors.length === 0 ? '등록된 거래처가 없습니다.' : '검색 조건에 맞는 거래처가 없습니다.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {open && (
        <FormModal title="거래처 신규등록" icon={Building2} onClose={() => setOpen(false)}>
          <VendorForm
            vendor={null}
            onDone={() => {
              setOpen(false);
              reload();
            }}
            onCancel={() => setOpen(false)}
          />
        </FormModal>
      )}

      {detail && (
        <FormModal
          title={`${detail.name} ${detailEdit ? '수정' : '상세'}`}
          icon={Building2}
          onClose={() => {
            setDetail(null);
            setDetailEdit(false);
          }}
        >
          {detailEdit ? (
            <VendorForm
              vendor={detail}
              onDone={(saved) => {
                setDetail(saved);
                setDetailEdit(false);
                reload();
              }}
              onCancel={() => setDetailEdit(false)}
            />
          ) : (
            <VendorDetail vendor={detail} onEdit={() => setDetailEdit(true)} />
          )}
        </FormModal>
      )}
    </section>
  );
}

function VendorDetail({ vendor: v, onEdit }: { vendor: Vendor; onEdit: () => void }) {
  const fields = [
    { label: '거래처명', value: v.name },
    { label: '구분', value: show(v.vendorType) },
    { label: '대표자', value: show(v.ceoName) },
    { label: '사업자등록번호', value: show(v.bizRegNo) },
    { label: '법인등록번호', value: show(v.corpRegNo) },
    { label: '업태', value: show(v.bizType) },
    { label: '종목', value: show(v.bizItem) },
    { label: '사업장 주소', value: show(v.address) },
    { label: '대표전화', value: show(v.phone) },
    { label: '팩스', value: show(v.fax) },
    { label: '담당자', value: show(v.contactName) },
    { label: '담당자 연락처', value: show(v.contactPhone) },
    { label: '계산서 수신 메일', value: show(v.contactEmail) },
    { label: '등록 상태', value: v.isTemporary ? '임시' : '정식' },
  ];

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-x-5 gap-y-2">
        {fields.map((f) => (
          <DetailRow key={f.label} label={f.label} value={f.value} />
        ))}
      </dl>
      {v.memo && (
        <div>
          <h3 className="mb-1 text-[14px] font-extrabold text-text-strong">비고</h3>
          <p className="text-[13px] text-text">{v.memo}</p>
        </div>
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <button type="button" onClick={onEdit} className={primaryBtnCls}>
          수정
        </button>
      </div>
    </div>
  );
}

function VendorForm({
  vendor,
  onDone,
  onCancel,
}: {
  vendor: Vendor | null;
  onDone: (saved: Vendor) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({
    name: vendor?.name ?? '',
    vendorType: vendor?.vendorType ?? '',
    bizRegNo: vendor?.bizRegNo ?? '',
    corpRegNo: vendor?.corpRegNo ?? '',
    ceoName: vendor?.ceoName ?? '',
    bizType: vendor?.bizType ?? '',
    bizItem: vendor?.bizItem ?? '',
    address: vendor?.address ?? '',
    phone: vendor?.phone ?? '',
    fax: vendor?.fax ?? '',
    contactName: vendor?.contactName ?? '',
    contactPhone: vendor?.contactPhone ?? '',
    contactEmail: vendor?.contactEmail ?? '',
    memo: vendor?.memo ?? '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return;
    setError('');
    setSubmitting(true);
    try {
      const saved = vendor
        ? await api.patch<Vendor>(`/api/vendors/${vendor.id}`, f)
        : await api.post<Vendor>('/api/vendors', f);
      onDone(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장 실패');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="grid grid-cols-3 gap-x-3 gap-y-3.5">
        <div>
          <label className={labelCls}>거래처명</label>
          <input value={f.name} onChange={(e) => set({ name: e.target.value })} required className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>구분</label>
          <select value={f.vendorType} onChange={(e) => set({ vendorType: e.target.value })} className={inputCls}>
            <option value="">선택</option>
            {VENDOR_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>대표자</label>
          <input value={f.ceoName} onChange={(e) => set({ ceoName: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>사업자등록번호</label>
          <input
            value={f.bizRegNo}
            onChange={(e) => set({ bizRegNo: e.target.value })}
            placeholder="123-45-67890"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>법인등록번호</label>
          <input
            value={f.corpRegNo}
            onChange={(e) => set({ corpRegNo: e.target.value })}
            placeholder="110111-1234567"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>업태</label>
          <input value={f.bizType} onChange={(e) => set({ bizType: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>종목</label>
          <input value={f.bizItem} onChange={(e) => set({ bizItem: e.target.value })} className={inputCls} />
        </div>
        <div className="col-span-2">
          <label className={labelCls}>사업장 주소</label>
          <input value={f.address} onChange={(e) => set({ address: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>대표전화</label>
          <input value={f.phone} onChange={(e) => set({ phone: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>팩스</label>
          <input value={f.fax} onChange={(e) => set({ fax: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>담당자</label>
          <input value={f.contactName} onChange={(e) => set({ contactName: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>담당자 연락처</label>
          <input value={f.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} className={inputCls} />
        </div>
        <div className="col-span-2">
          <label className={labelCls}>계산서 수신 메일</label>
          <input
            type="email"
            value={f.contactEmail}
            onChange={(e) => set({ contactEmail: e.target.value })}
            className={inputCls}
          />
        </div>

        <div className="col-span-3">
          <label className={labelCls}>비고</label>
          <input value={f.memo} onChange={(e) => set({ memo: e.target.value })} className={inputCls} />
        </div>
      </div>

      {error && <p className="mt-3 text-[13px] text-danger">{error}</p>}

      <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
        <button type="button" onClick={onCancel} className={outlineBtnCls}>
          취소
        </button>
        <button type="submit" disabled={submitting} className={primaryBtnCls}>
          {submitting ? '저장 중...' : vendor ? '수정' : '등록'}
        </button>
      </div>
    </form>
  );
}

// ── 품목 마스터 ────────────────────────────

function ItemSection({ items, reload }: { items: ItemMaster[]; reload: () => void }) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [usageType, setUsageType] = useState('');
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<ItemMaster | null>(null);
  const [detailEdit, setDetailEdit] = useState(false);
  const [error, setError] = useState('');

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.category).filter(Boolean))).sort(),
    [items],
  );

  const rows = useMemo(() => {
    const keyword = q.trim().toLowerCase();
    return items.filter((i) => {
      if (category && i.category !== category) return false;
      if (usageType && (i.usageType ?? '공용') !== usageType) return false;
      if (!keyword) return true;
      return [i.itemCode, i.itemName, i.aliasNames, i.material, i.grade]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(keyword);
    });
  }, [items, q, category, usageType]);

  // 기존 데이터를 다른 품목으로 옮기는 창(리뷰 12/17 #6). 삭제·승격 때 쓰는 기록이 있으면 연다.
  const [moveFor, setMoveFor] = useState<{ item: ItemMaster; mode: 'delete' | 'promote'; usage: ItemUsage } | null>(null);
  const sameNameOfficial = (i: ItemMaster) =>
    items.find(
      (x) => x.itemCode !== i.itemCode && !x.isTemporary && x.itemName.trim().toLowerCase() === i.itemName.trim().toLowerCase(),
    );

  const promote = async (i: ItemMaster) => {
    setError('');
    // 같은 이름의 정식 품목이 이미 있으면, 승격해서 둘로 갈라지기 전에 합칠지 먼저 묻는다.
    if (sameNameOfficial(i)) {
      const usage = await api.get<ItemUsage>(`/api/item-masters/${i.itemCode}/usage`);
      setMoveFor({ item: i, mode: 'promote', usage });
      return;
    }
    await api.patch(`/api/item-masters/${i.itemCode}/promote`, {});
    reload();
  };

  const remove = async (i: ItemMaster) => {
    setError('');
    try {
      const usage = await api.get<ItemUsage>(`/api/item-masters/${i.itemCode}/usage`);
      if (usage.total > 0) {
        setMoveFor({ item: i, mode: 'delete', usage });
        return;
      }
      if (!window.confirm(`품목 '${i.itemName}'을(를) 삭제할까요?`)) return;
      await api.del(`/api/item-masters/${i.itemCode}`);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '삭제 실패');
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col">
      <SectionHead icon={Package} title="품목 마스터" count={rows.length} total={items.length} onAdd={() => setOpen(true)} />
      <p className="mb-3 shrink-0 text-[12.5px] text-text-faint">
        현장 호칭(별칭)이 없으면 계근표·일보 매칭이 되지 않으니 함께 등록해 주세요.
      </p>
      <BulkUploadBar
        uploadPath="/api/item-masters/bulk-upload"
        templatePath="/api/item-masters/bulk-template"
        templateName="품목_양식.xlsx"
        hint="같은 품목코드가 있으면 파일 값으로 덮어씁니다. 코드를 비우면 대분류로 자동 채번합니다."
        onDone={reload}
        extra={
          <ExcelDownloadButton
            fileName="품목"
            conditions={
              [category && `대분류: ${category}`, usageType && `용도: ${usageType}`, q.trim() && `검색어: ${q.trim()}`]
                .filter(Boolean)
                .join(' · ') || '조건: 전체'
            }
            sheets={[
              excelSheet('품목', rows, [
                { header: '품목코드', value: (i) => i.itemCode, width: 10 },
                { header: '품목명', value: (i) => i.itemName, width: 20 },
                { header: '대분류', value: (i) => i.category, width: 10 },
                { header: '소분류', value: (i) => i.minorCategory, width: 10 },
                { header: '재질', value: (i) => i.material, width: 10 },
                { header: '등급', value: (i) => i.grade, width: 10 },
                { header: '기본단위', value: (i) => i.baseUnit, width: 8 },
                { header: '기준단가', value: (i) => excelNum(i.basePrice), width: 12 },
                { header: '별칭', value: (i) => i.aliasNames, width: 24 },
                { header: '용도', value: (i) => i.usageType, width: 10 },
                { header: '비고', value: (i) => i.memo, width: 20 },
                { header: '임시', value: (i) => (i.isTemporary ? '임시' : ''), width: 6 },
              ]),
            ]}
          />
        }
      />

      <div
        className={`${cardCls} mb-3 shrink-0 grid items-end gap-2 p-3 [grid-template-columns:minmax(0,1fr)_minmax(0,120px)_minmax(0,110px)_auto]`}
      >
        <FilterField label="검색어">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="코드 / 품목명 / 현장 호칭 / 재질"
            className={inputCls}
          />
        </FilterField>
        <FilterField label="대분류">
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="용도">
          <select value={usageType} onChange={(e) => setUsageType(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            {USAGE_TYPES.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </FilterField>
        <button
          type="button"
          onClick={() => {
            setQ('');
            setCategory('');
            setUsageType('');
          }}
          className={`${outlineBtnCls} whitespace-nowrap px-3`}
        >
          <RotateCcw size={15} /> 초기화
        </button>
      </div>

      {error && <p className="mb-2 shrink-0 text-[13px] text-danger">{error}</p>}

      <div className={`${cardCls} min-h-0 flex-1 overflow-auto`}>
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-[1] bg-card">
            <tr className="border-y border-border">
              <th className={thCls}>No</th>
              <th className={thCls}>코드</th>
              <th className={thCls}>품목명</th>
              <th className={thCls}>기본단위</th>
              <th className={thCls}>비고</th>
              <th className={thCls}>관리</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i, idx) => (
              <tr key={i.id} className={trCls}>
                <td className={`${tdCls} tabular whitespace-nowrap text-text-sub`}>{idx + 1}</td>
                <td className={`${tdCls} tabular whitespace-nowrap`}>{i.itemCode}</td>
                <td className={`${tdCls} font-semibold text-text-strong`}>
                  <span className="flex items-center gap-1.5">
                    {i.itemName}
                    {i.isTemporary && <Badge tone="amber">임시</Badge>}
                    {i.isActive === false && <Badge tone="slate">미사용</Badge>}
                  </span>
                </td>
                <td className={tdCls}>{show(i.baseUnit)}</td>
                <td className={tdCls}>{show(i.memo)}</td>
                <td className={`${tdCls} whitespace-nowrap`}>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      title="상세"
                      onClick={() => {
                        setDetailEdit(false);
                        setDetail(i);
                      }}
                      className={iconBtnCls}
                    >
                      <Eye size={15} />
                    </button>
                    <button
                      type="button"
                      title="삭제"
                      onClick={() => remove(i)}
                      className="rounded-[6px] p-1 text-text-sub hover:bg-hover hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                    {i.isTemporary && (
                      <button
                        type="button"
                        onClick={() => promote(i)}
                        className="text-[12px] font-semibold text-primary hover:underline"
                      >
                        정식 승격
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[13px] text-text-faint">
                  {items.length === 0 ? '등록된 품목이 없습니다.' : '검색 조건에 맞는 품목이 없습니다.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {open && (
        <FormModal title="품목 신규등록" icon={Package} onClose={() => setOpen(false)}>
          <ItemForm
            item={null}
            existing={items}
            onDone={() => {
              setOpen(false);
              reload();
            }}
            onCancel={() => setOpen(false)}
          />
        </FormModal>
      )}

      {moveFor && (
        <FormModal
          title={moveFor.mode === 'delete' ? `품목 삭제 — ${moveFor.item.itemName}` : `정식 승격 — ${moveFor.item.itemName}`}
          icon={Package}
          onClose={() => setMoveFor(null)}
        >
          <ItemMoveForm
            item={moveFor.item}
            mode={moveFor.mode}
            usage={moveFor.usage}
            items={items}
            suggested={sameNameOfficial(moveFor.item)?.itemCode ?? ''}
            onDone={() => {
              setMoveFor(null);
              reload();
            }}
            onCancel={() => setMoveFor(null)}
          />
        </FormModal>
      )}

      {detail && (
        <FormModal
          title={`${detail.itemName} ${detailEdit ? '수정' : '상세'}`}
          icon={Package}
          onClose={() => {
            setDetail(null);
            setDetailEdit(false);
          }}
        >
          {detailEdit ? (
            <ItemForm
              item={detail}
              onDone={(saved) => {
                setDetail(saved);
                setDetailEdit(false);
                reload();
              }}
              onCancel={() => setDetailEdit(false)}
            />
          ) : (
            <ItemDetail item={detail} onEdit={() => setDetailEdit(true)} />
          )}
        </FormModal>
      )}
    </section>
  );
}

function ItemDetail({ item: i, onEdit }: { item: ItemMaster; onEdit: () => void }) {
  const fields = [
    { label: '품목코드', value: i.itemCode },
    { label: '품목명', value: i.itemName },
    { label: '기본단위', value: show(i.baseUnit) },
    { label: '비고', value: show(i.memo) },
  ];


  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-x-5 gap-y-2">
        {fields.map((f) => (
          <DetailRow key={f.label} label={f.label} value={f.value} />
        ))}
      </dl>
      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <button type="button" onClick={onEdit} className={primaryBtnCls}>
          수정
        </button>
      </div>
    </div>
  );
}

// 품목 등록 — 코드는 분류를 고르면 자동 채번되고, 사람이 채우는 항목은 넷뿐이다.
// 재질·공제율 등 옛 상세 항목은 실제로 쓰이지 않아 입력에서 걷어냈다.
function ItemForm({
  item,
  existing = [],
  onDone,
  onCancel,
}: {
  item: ItemMaster | null;
  existing?: ItemMaster[];
  onDone: (saved: ItemMaster) => void;
  onCancel: () => void;
}) {
  const [groups, setGroups] = useState<CodeGroup[]>([]);
  const [codeGroup, setCodeGroup] = useState('');
  const [itemName, setItemName] = useState(item?.itemName ?? '');
  const [baseUnit, setBaseUnit] = useState(item?.baseUnit ?? 'kg');
  const [memo, setMemo] = useState(item?.memo ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // 쓰고 있는 품목의 이름을 바꾸면 지난 기록도 새 이름으로 보인다(「중량장척 → AL」 때 섞인 원인).
  // 그래서 바꾸기 전에 ① 함께 바꿀지 ② 새 품목으로 따로 만들지 고르게 한다(리뷰 12/17 #6).
  const [usage, setUsage] = useState<ItemUsage | null>(null);
  const [renameMode, setRenameMode] = useState<'' | 'rename' | 'split'>('');
  useEffect(() => {
    if (!item) return;
    api
      .get<ItemUsage>(`/api/item-masters/${item.itemCode}/usage`)
      .then(setUsage)
      .catch(() => setUsage(null));
  }, [item]);
  const renaming = !!item && itemName.trim() !== item.itemName.trim() && (usage?.total ?? 0) > 0;
  const splitGroup = item ? item.itemCode.split('-')[0] : '';

  // 분류별 다음 코드를 서버에서 받아 미리 보여준다.
  useEffect(() => {
    if (item) return;
    api.get<CodeGroup[]>('/api/item-masters/code-groups').then(setGroups);
  }, [item]);

  const nextCode = groups.find((g) => g.value === codeGroup)?.nextCode ?? '';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    if (!item && !codeGroup) {
      setError('품목 분류를 선택하세요.');
      return;
    }
    // 같은 이름이 이미 있으면 알려만 주고, 그래도 등록하겠다면 진행한다.
    // 같은 물건이 두 코드로 갈라지면 재고가 나뉘기 때문이다.
    if (!item) {
      const dup = existing.find((x) => x.itemName.trim().toLowerCase() === itemName.trim().toLowerCase());
      if (dup && !window.confirm(`'${dup.itemName}'은(는) 이미 ${dup.itemCode}로 등록돼 있습니다. 그래도 새 코드로 등록할까요?`)) {
        return;
      }
    }
    if (renaming && !renameMode) {
      setError('지난 기록을 어떻게 할지 골라 주세요.');
      return;
    }
    if (renaming && renameMode === 'split' && !['FE', 'NF', 'CU', 'WS'].includes(splitGroup)) {
      setError('분류가 정해지지 않은 코드(임시 코드 등)라 ②로 만들 수 없습니다. 품목 신규등록에서 분류를 골라 만들어 주세요.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      // ② 새 품목으로 따로 만들기 — 지금 품목과 지난 기록은 그대로 두고, 같은 분류로 새 코드를 받는다.
      const saved =
        item && renaming && renameMode === 'split'
          ? await api.post<ItemMaster>('/api/item-masters', { codeGroup: splitGroup, itemName, baseUnit, memo })
          : item
            ? await api.patch<ItemMaster>(`/api/item-masters/${item.itemCode}`, { itemName, baseUnit, memo })
            : await api.post<ItemMaster>('/api/item-masters', { codeGroup, itemName, baseUnit, memo });
      onDone(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장 실패');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="grid grid-cols-2 gap-x-3 gap-y-3.5">
        <div>
          <label className={labelCls}>코드명(분류)</label>
          {item ? (
            <input value={item.itemCode} disabled className={`${inputCls} disabled:opacity-60`} />
          ) : (
            <select value={codeGroup} onChange={(e) => setCodeGroup(e.target.value)} required className={inputCls}>
              <option value="">선택</option>
              {groups.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label} ({g.value})
                </option>
              ))}
            </select>
          )}
          {!item && (
            <p className="mt-1 text-[12px] text-text-faint">
              {nextCode ? `부여될 코드: ${nextCode}` : '분류를 고르면 코드가 자동으로 부여됩니다.'}
            </p>
          )}
        </div>

        <div>
          <label className={labelCls}>기본단위</label>
          <select value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} className={inputCls}>
            <option value="kg">kg</option>
            <option value="EA">EA</option>
          </select>
        </div>

        <div className="col-span-2">
          <label className={labelCls}>품목명</label>
          <input
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            required
            placeholder="세금계산서·전표 출력용 정식 명칭"
            className={inputCls}
          />
        </div>

        <div className="col-span-2">
          <label className={labelCls}>비고</label>
          <input value={memo} onChange={(e) => setMemo(e.target.value)} className={inputCls} />
        </div>

        {renaming && usage && (
          <div className="col-span-2 rounded-[8px] border border-border px-3 py-2.5 text-[12.5px]">
            <p className="mb-1.5 font-semibold text-text-strong">
              이 품목을 쓰는 지난 기록이 {usage.total.toLocaleString()}건 있습니다. 어떻게 할까요?
            </p>
            <p className="mb-2 text-text-faint">{usage.byTable.map((r) => `${r.label} ${r.count}건`).join(' · ')}</p>
            <label className="mb-1 flex items-start gap-2">
              <input type="radio" name="renameMode" checked={renameMode === 'rename'} onChange={() => setRenameMode('rename')} />
              <span>
                ① 이름만 바꾸기 — 지난 기록도 「{itemName.trim()}」(으)로 보입니다. 같은 물건인데 이름을 고치는 경우.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="renameMode" checked={renameMode === 'split'} onChange={() => setRenameMode('split')} />
              <span>
                ② 새 품목으로 따로 만들기 — 지난 기록은 「{item?.itemName}」 그대로 두고, 앞으로 쓸 새 코드를 만듭니다.
              </span>
            </label>
          </div>
        )}
      </div>

      {error && <p className="mt-3 text-[13px] text-danger">{error}</p>}

      <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
        <button type="button" onClick={onCancel} className={outlineBtnCls}>
          취소
        </button>
        <button type="submit" disabled={submitting} className={primaryBtnCls}>
          {submitting ? '저장 중...' : item ? '수정' : '등록'}
        </button>
      </div>
    </form>
  );
}

interface ItemUsage {
  itemCode: string;
  total: number;
  byTable: { table: string; label: string; count: number }[];
}

// 기존 데이터를 어디로 옮길까요 — 고른 품목으로 모든 기록을 한 번에 옮기고 이 품목은 지운다(리뷰 12/17 #6).
// 옮기기는 관리자만 한다. 서버도 같은 기준으로 막는다.
function ItemMoveForm({
  item,
  mode,
  usage,
  items,
  suggested,
  onDone,
  onCancel,
}: {
  item: ItemMaster;
  mode: 'delete' | 'promote';
  usage: ItemUsage;
  items: ItemMaster[];
  suggested: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { appUser } = useAuth();
  // 옮기기 실행은 고객 답을 받기 전이라 꺼 둔다(2026-12-19). 서버도 같은 기준으로 막는다. 열 때는 둘 다 true로.
  const MOVE_ENABLED = false;
  const isAdmin = appUser?.role === 'admin';
  const canMove = MOVE_ENABLED && isAdmin;
  const [target, setTarget] = useState(suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const others = items
    .filter((x) => x.itemCode !== item.itemCode)
    .sort((a, b) => Number(a.isTemporary) - Number(b.isTemporary) || a.itemName.localeCompare(b.itemName, 'ko'));
  const targetItem = others.find((x) => x.itemCode === target);

  const move = async () => {
    if (!targetItem) {
      setError('옮길 품목을 고르세요.');
      return;
    }
    if (
      !window.confirm(
        `「${item.itemName}」의 기록 ${usage.total.toLocaleString()}건을 「${targetItem.itemName}」(으)로 옮기고, 「${item.itemName}」은(는) 지웁니다.\n옮긴 뒤에는 되돌리기 어렵습니다. 진행할까요?`,
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/api/item-masters/${item.itemCode}/move-to`, { targetCode: targetItem.itemCode });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : '옮기지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const promoteOnly = async () => {
    setBusy(true);
    setError('');
    try {
      await api.patch(`/api/item-masters/${item.itemCode}/promote`, {});
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : '승격하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-[13px]">
      <p className="mb-1.5 font-semibold text-text-strong">
        {mode === 'delete'
          ? `이 품목을 쓰는 기록이 ${usage.total.toLocaleString()}건 있어 바로 지울 수 없습니다. 기존 데이터를 어디로 옮길까요?`
          : `같은 이름의 정식 품목이 이미 있습니다. 그대로 승격하면 같은 물건이 두 코드로 갈라집니다. 정식 품목으로 합칠까요?`}
      </p>
      <p className="mb-3 text-[12.5px] text-text-faint">
        {usage.total > 0 ? usage.byTable.map((r) => `${r.label} ${r.count}건`).join(' · ') : '이 품목을 쓰는 기록은 없습니다.'}
      </p>

      <label className={labelCls}>옮길 품목</label>
      <select value={target} onChange={(e) => setTarget(e.target.value)} className={inputCls} disabled={!canMove}>
        <option value="">선택</option>
        {others.map((x) => (
          <option key={x.itemCode} value={x.itemCode}>
            {x.itemName}
            {x.isTemporary ? ' (임시)' : ''}
          </option>
        ))}
      </select>
      {!MOVE_ENABLED && (
        <p className="mt-2 text-[12.5px] text-warning">기존 데이터 옮기기는 고객 확인 후 열릴 예정입니다. 지금은 건수만 확인할 수 있습니다.</p>
      )}
      {MOVE_ENABLED && !isAdmin && <p className="mt-2 text-[12.5px] text-warning">기존 데이터 옮기기는 관리자만 할 수 있습니다.</p>}

      {error && <p className="mt-3 text-[13px] text-danger">{error}</p>}

      <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
        <button type="button" onClick={onCancel} className={outlineBtnCls}>
          취소
        </button>
        {mode === 'promote' && (
          <button type="button" onClick={promoteOnly} disabled={busy} className={outlineBtnCls}>
            합치지 않고 그대로 승격
          </button>
        )}
        <button type="button" onClick={move} disabled={busy || !canMove || !target} className={primaryBtnCls}>
          {busy ? '옮기는 중...' : mode === 'delete' ? '옮기고 지우기' : '정식 품목으로 합치기'}
        </button>
      </div>
    </div>
  );
}
