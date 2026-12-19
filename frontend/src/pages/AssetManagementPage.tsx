import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Boxes, Plus, Eye, Car, Wrench, RotateCcw, ScanLine, Trash2, FileArchive, Upload } from 'lucide-react';
import { api } from '../api/client';
import { BackToAlerts } from '../components/BackToAlerts';
import { ExcelDownloadButton, excelSheet, conditionText } from '../components/ExcelDownloadButton';
import { useCommonCodes, useEmployees } from '../hooks/useMasters';
import { FormModal } from '../components/FormModal';
import { FilterField } from '../components/FilterField';
import { FileUpload } from '../components/FileUpload';
import { AssetPhotoGrid, AssetPhotoThumb, isPhoto } from '../components/AssetPhotos';
import { StagedFileUpload } from '../components/StagedFileUpload';
import { AssetMaintenanceForm } from '../components/AssetMaintenanceForm';
import { MaintenanceProofCell } from '../components/MaintenanceProof';
import { EntityDocuments } from '../components/EntityDocuments';
import { ZipDownloadModal } from '../components/ZipDownloadModal';
import { AssetBulkUploadModal } from '../components/AssetBulkUploadModal';
import { MaintenancePage } from './MaintenancePage';
import { uploadStagedFiles } from '../lib/uploadStaged';
import { API_BASE_URL } from '../api/client';
import { auth } from '../lib/firebase';
import { Badge, type BadgeTone } from '../components/ui/Badge';
import { NumberInput } from '../components/ui/NumberInput';
import { formatNumber } from '../lib/number';
import { kstToday } from '../lib/datetime';
import { useEscapeClose } from '../hooks/useEscapeClose';
import {
  pageTitleCls,
  sectionTitleCls,
  cardCls,
  cardPadCls,
  primaryBtnCls,
  outlineBtnCls,
  inputCls,
  tableWrapCls,
  thCls,
  thNumCls,
  tdNumCls,
  tdCls,
  trCls,
} from '../components/ui/classes';
import type { Asset, AssetSchedule, Employee } from '../types';
import { DateField } from '../components/ui/DateField';

// 근거: data/차량장비_자산관리_설계정리.md
// 1차 범위 — 자산 마스터 + 유형별 상세 + 일정 + 첨부. 배정/운행일지/정비/비용은 이후 단계.
const STATUSES = ['가용', '사용중', '정비중', '수리대기', '유휴', '매각', '폐기', '분실'];
const OWNERSHIPS = ['자가', '리스', '렌트', '임차'];
const FUEL_TYPES = ['휘발유', '경유', 'LPG', '전기', '수소', '하이브리드'];

const STATUS_TONE: Record<string, BadgeTone> = {
  가용: 'green',
  사용중: 'blue',
  정비중: 'amber',
  수리대기: 'amber',
  유휴: 'slate',
  매각: 'slate',
  폐기: 'red',
  분실: 'red',
};

const show = (v?: string | number | null) => (v == null || v === '' ? '-' : String(v));
// 정비 중인 자산은 현재위치 대신 「정비 중」으로 보인다(리뷰 12/17 #16). 적어 둔 위치는 괄호로 함께 둔다.
const whereNow = (a: { status?: string | null; location?: string | null }) =>
  a.status === '정비중' ? (a.location ? `정비 중 (${a.location})` : '정비 중') : show(a.location);
// 이전 위치 — 가장 최근 이동 기록의 출발 현장(리뷰 12/17 #16). 이동 기록이 없으면 비운다.
const wherePrev = (a: { movements?: { fromSite?: string | null }[] }) => a.movements?.[0]?.fromSite || null;
const date = (v?: string | null) => (v ? v.slice(0, 10) : '-');

function daysLeft(due?: string | null) {
  if (!due) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(due.slice(0, 10));
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function TabButton({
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

function DDay({ due, alertDaysBefore = 30 }: { due?: string | null; alertDaysBefore?: number }) {
  const left = daysLeft(due);
  if (left === null) return <span className="text-text-faint">-</span>;
  if (left < 0) return <Badge tone="red">D+{Math.abs(left)} 경과</Badge>;
  if (left === 0) return <Badge tone="red">D-DAY</Badge>;
  if (left <= alertDaysBefore) return <Badge tone="red">D-{left}</Badge>;
  return <Badge tone="slate">D-{left}</Badge>;
}

export function AssetManagementPage() {
  // 정비 이력은 자산에 딸린 정보라 같은 화면 안 탭으로 둔다.
  const [tab, setTab] = useState<'assets' | 'maintenances'>('assets');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetType, setAssetType] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [q, setQ] = useState('');
  const [openForm, setOpenForm] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  // 알림에서 넘어오면 주소의 ?asset= 으로 그 자산 상세를 바로 연다(리뷰 12/17 #11).
  const [searchParams] = useSearchParams();
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('asset'));
  useEffect(() => {
    const id = searchParams.get('asset');
    if (id) setDetailId(id);
  }, [searchParams]);

  const { labels: categories } = useCommonCodes('자산 분류');
  // 위치는 손으로 적는 칸이라 고를 거리를 자산에서 모은다.
  // 거른 결과에서 모으면 한 곳을 고른 뒤 다른 곳이 사라지므로 통째로 한 번 읽는다.
  const [locations, setLocations] = useState<string[]>([]);
  useEffect(() => {
    api.get<Asset[]>('/api/assets?isCompany=true').then((all) =>
      setLocations([...new Set(all.map((a) => a.location).filter(Boolean) as string[])].sort()),
    );
  }, []);

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (assetType) params.set('assetType', assetType);
    if (status) params.set('status', status);
    if (category) params.set('category', category);
    if (location) params.set('location', location);
    if (q) params.set('q', q);
    // 자산 대장에는 회사자산만 둔다. 운송만 맡는 외부 차량은
    // 「시스템 관리 > 마스터 > 계근 차량」에서 정리한다.
    params.set('isCompany', 'true');
    api.get<Asset[]>(`/api/assets?${params.toString()}`).then(setAssets);
  }, [assetType, status, category, location, q]);

  useEffect(() => {
    load();
  }, [load]);

  // 임박한 일정이 있으면 목록에서 바로 보이게 가장 가까운 건을 뽑는다.
  const nearestSchedule = (a: Asset) =>
    (a.schedules ?? [])
      .filter((s) => s.status !== '완료')
      .sort((x, y) => new Date(x.dueDate).getTime() - new Date(y.dueDate).getTime())[0];

  return (
    <div>
      <BackToAlerts />
      <div className="mb-4 flex items-center gap-2">
        <Boxes size={20} className="text-primary" />
        <h1 className={pageTitleCls}>자산 관리 (차량 · 장비)</h1>
      </div>

      <div className="mb-5 flex gap-1 border-b border-border">
        <TabButton active={tab === 'assets'} onClick={() => setTab('assets')}>
          자산 목록
        </TabButton>
        <TabButton active={tab === 'maintenances'} onClick={() => setTab('maintenances')}>
          정비 현황
        </TabButton>
      </div>

      {tab === 'maintenances' ? (
        <MaintenancePage embedded />
      ) : (
      <>
      <div className="mb-4 flex items-center gap-2">
        <span className="text-[13px] text-text-sub">{assets.length}건</span>
        <ExcelDownloadButton
          className="ml-auto"
          fileName="자산목록"
          conditions={conditionText([
            ['자산유형', assetType === 'VEHICLE' ? '차량' : assetType === 'EQUIPMENT' ? '장비' : ''],
            ['분류', category],
            ['상태', status],
            ['위치', location],
            ['검색어', q.trim()],
          ])}
          sheets={[
            excelSheet('자산목록', assets, [
              { header: '자산번호', value: (a) => a.assetNo, width: 14 },
              { header: '유형', value: (a) => (a.assetType === 'VEHICLE' ? '차량' : '장비'), width: 8 },
              { header: '분류', value: (a) => a.category, width: 12 },
              { header: '자산명', value: (a) => a.name, width: 20 },
              { header: '모델/규격', value: (a) => a.modelName ?? a.equipment?.spec, width: 16 },
              { header: '차량번호/제조번호', value: (a) => a.vehicle?.plateNo ?? a.serialNo, width: 16 },
              { header: '소속', value: (a) => a.ownerDept, width: 12 },
              { header: '관리자', value: (a) => a.manager?.name, width: 10 },
              { header: '이전위치', value: (a) => wherePrev(a), width: 16 },
              { header: '현재위치', value: (a) => (a.status === '정비중' ? whereNow(a) : a.location), width: 16 },
              {
                header: '사용 가능 장비',
                value: (a) => (a.fitsOn ?? []).map((f) => f.equipmentAsset?.name).filter(Boolean).join(', '),
                width: 24,
              },
              { header: '상태', value: (a) => a.status, width: 10 },
              {
                header: '다음 일정',
                value: (a) => {
                  const next = nearestSchedule(a);
                  return next ? `${next.scheduleType} ${next.dueDate.slice(0, 10)}` : '';
                },
                width: 22,
              },
            ]),
          ]}
        />
        {/* 관리대장을 그대로 올려 넣는다(회의 2026-10-14 5-12). */}
        <button type="button" onClick={() => setBulkOpen(true)} className={outlineBtnCls}>
          <Upload size={15} /> 엑셀 일괄 등록
        </button>
        <button type="button" onClick={() => setOpenForm(true)} className={primaryBtnCls}>
          <Plus size={15} /> 자산 등록
        </button>
      </div>

      <div
        className={`${cardCls} mb-4 grid items-end gap-3 p-3 [grid-template-columns:minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)_auto]`}
      >
        <FilterField label="자산유형">
          <select value={assetType} onChange={(e) => setAssetType(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            <option value="VEHICLE">차량</option>
            <option value="EQUIPMENT">장비</option>
          </select>
        </FilterField>

        <FilterField label="분류">
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label="상태">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label="현재위치">
          <select value={location} onChange={(e) => setLocation(e.target.value)} className={`${inputCls} px-2`}>
            <option value="">전체</option>
            {locations.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label="검색어">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="자산번호 / 자산명 / 모델 / 차대번호 / 차량번호"
            className={inputCls}
          />
        </FilterField>

        <button
          type="button"
          onClick={() => {
            setAssetType('');
            setCategory('');
            setStatus('');
            setLocation('');
            setQ('');
          }}
          className={`${outlineBtnCls} whitespace-nowrap px-3`}
        >
          <RotateCcw size={15} /> 초기화
        </button>
      </div>

      <div className={`${tableWrapCls} overflow-x-auto`}>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-border">
              <th className={thCls}>자산번호</th>
              <th className={thCls}>사진</th>
              <th className={`${thCls} whitespace-nowrap`}>유형</th>
              <th className={thCls}>분류</th>
              <th className={thCls}>자산명</th>
              <th className={thCls}>모델/규격</th>
              <th className={thCls}>차량번호/제조번호</th>
              <th className={thCls}>소속</th>
              <th className={thCls}>관리자</th>
              <th className={thCls}>이전위치</th>
              <th className={thCls}>현재위치</th>
              <th className={thCls}>사용 가능 장비</th>
              <th className={thCls}>상태</th>
              <th className={thCls}>다음 일정</th>
              <th className={thCls}>관리</th>
            </tr>
          </thead>
          <tbody>
            {assets.map((a) => {
              const next = nearestSchedule(a);
              return (
                <tr key={a.id} className={trCls}>
                  <td className={`${tdCls} tabular whitespace-nowrap`}>{a.assetNo}</td>
                  {/* 대표 사진 — 첫 장을 작게 띄우고, 누르면 원본을 크게 연다(요청 2026-11-13). */}
                  <td className={tdCls}>
                    {(() => {
                      const shots = (a.attachments ?? []).filter(isPhoto);
                      return shots.length ? (
                        <AssetPhotoThumb photo={shots[0]} photos={shots} alt={a.name} hoverPreview />
                      ) : (
                        <span className="text-text-faint">-</span>
                      );
                    })()}
                  </td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    <span className="inline-flex items-center gap-1">
                      {a.assetType === 'VEHICLE' ? <Car size={13} /> : <Wrench size={13} />}
                      {a.assetType === 'VEHICLE' ? '차량' : '장비'}
                    </span>
                  </td>
                  <td className={tdCls}>{show(a.category)}</td>
                  <td className={tdCls}>{a.name}</td>
                  <td className={tdCls}>{show(a.modelName ?? a.equipment?.spec)}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>{show(a.vehicle?.plateNo ?? a.serialNo)}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>{show(a.ownerDept)}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>{show(a.manager?.name)}</td>
                  <td className={tdCls}>{show(wherePrev(a))}</td>
                  <td className={tdCls}>{whereNow(a)}</td>
                  <td className={tdCls}>
                    {(a.fitsOn ?? []).length === 0
                      ? '-'
                      : (a.fitsOn ?? []).map((f) => f.equipmentAsset?.name).filter(Boolean).join(', ')}
                  </td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    <Badge tone={STATUS_TONE[a.status] ?? 'slate'}>{a.status}</Badge>
                  </td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    {next ? (
                      <span className="inline-flex items-center gap-1.5">
                        {next.scheduleType} {date(next.dueDate)}
                        <DDay due={next.dueDate} alertDaysBefore={next.alertDaysBefore} />
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className={tdCls}>
                    <button
                      type="button"
                      title="상세"
                      onClick={() => setDetailId(a.id)}
                      className="rounded-[6px] p-1 text-text-sub hover:bg-hover hover:text-text-strong"
                    >
                      <Eye size={15} />
                    </button>
                  </td>
                </tr>
              );
            })}
            {assets.length === 0 && (
              <tr>
                <td colSpan={15} className="py-10 text-center text-[13px] text-text-faint">
                  등록된 자산이 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </>
      )}

      {bulkOpen && (
        <AssetBulkUploadModal
          onClose={() => setBulkOpen(false)}
          onDone={() => {
            load();
          }}
        />
      )}

      {openForm && (
        <FormModal title="자산 등록" icon={Boxes} wide onClose={() => setOpenForm(false)}>
          <AssetForm
            categories={categories}
            onCreated={() => {
              load();
              setOpenForm(false);
            }}
          />
        </FormModal>
      )}

      {detailId && <AssetDetail assetId={detailId} onClose={() => setDetailId(null)} onChanged={load} />}
    </div>
  );
}

const labelCls = 'mb-1.5 block text-[13px] font-semibold text-text-mid';

function AssetForm({ categories, onCreated }: { categories: string[]; onCreated: () => void }) {
  const { employees } = useEmployees();
  const { labels: departments } = useCommonCodes('부서');

  const [assetType, setAssetType] = useState<'VEHICLE' | 'EQUIPMENT'>('VEHICLE');
  const [form, setForm] = useState<Record<string, string>>({
    assetNo: '',
    name: '',
    category: '',
    modelName: '',
    manufacturer: '',
    serialNo: '',
    ownerDept: '',
    managerEmpId: '',
    location: '',
    ownershipType: '자가',
    acquiredAt: '',
    acquireCost: '',
    usefulLifeMonth: '',
    status: '가용',
    memo: '',
  });
  const [vehicle, setVehicle] = useState<Record<string, string>>({
    plateNo: '',
    vin: '',
    vehicleType: '',
    fuelType: '',
    yearModel: '',
    loadCapacity: '',
    currentMileage: '',
    insuranceCompany: '',
    insuranceEnd: '',
    inspectionNext: '',
    leaseCompany: '',
    leaseEnd: '',
  });
  const [equipment, setEquipment] = useState<Record<string, string>>({
    spec: '',
    powerType: '',
    licenseType: '',
    inspectionCycleMonth: '',
    inspectionNext: '',
    calibrationNext: '',
    warrantyEnd: '',
    quantity: '',
  });
  const [regFiles, setRegFiles] = useState<File[]>([]);
  const [contractFiles, setContractFiles] = useState<File[]>([]);
  const [insuranceFiles, setInsuranceFiles] = useState<File[]>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrNote, setOcrNote] = useState('');
  const [requiresLicense, setRequiresLicense] = useState(false);
  const [isLegalInspection, setIsLegalInspection] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const set = (patch: Record<string, string>) => setForm({ ...form, ...patch });
  const clean = (o: Record<string, string>) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== ''));

  // 보험만료·정기검사·리스만료 등 입력한 날짜는 일정으로도 만들어 알림 로직 하나로 모은다.
  const buildSchedules = () => {
    const rows: { scheduleType: string; dueDate: string }[] = [];
    if (assetType === 'VEHICLE') {
      if (vehicle.insuranceEnd) rows.push({ scheduleType: '보험만료', dueDate: vehicle.insuranceEnd });
      if (vehicle.inspectionNext) rows.push({ scheduleType: '정기검사', dueDate: vehicle.inspectionNext });
      if (vehicle.leaseEnd) rows.push({ scheduleType: '리스만료', dueDate: vehicle.leaseEnd });
    } else {
      if (equipment.inspectionNext) rows.push({ scheduleType: '정기점검', dueDate: equipment.inspectionNext });
      if (equipment.calibrationNext) rows.push({ scheduleType: '교정', dueDate: equipment.calibrationNext });
    }
    return rows;
  };

  // 차량등록증을 올리면 Gemini OCR로 읽어 빈 칸만 채운다. 이미 입력한 값은 덮어쓰지 않는다.
  const runOcr = async (picked: File[]) => {
    const file = picked[0];
    if (!file || assetType !== 'VEHICLE') return;
    setOcrBusy(true);
    setOcrNote('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`${API_BASE_URL}/api/ocr/vehicle-registration`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data: { enabled: boolean; fields: Record<string, string>; error?: string } = await res.json();

      if (!data.enabled) {
        setOcrNote('OCR이 설정되지 않아 자동 인식을 건너뜁니다. 직접 입력해 주세요.');
        return;
      }
      if (data.error) setOcrNote(data.error);

      const f = data.fields ?? {};
      const filled: string[] = [];
      const fillVehicle: Record<string, string> = {};
      const fillForm: Record<string, string> = {};

      const put = (target: Record<string, string>, current: string, key: string, value?: string, label?: string) => {
        if (value && !current) {
          target[key] = value;
          if (label) filled.push(label);
        }
      };

      put(fillVehicle, vehicle.plateNo, 'plateNo', f.plateNo, '차량번호');
      put(fillVehicle, vehicle.vin, 'vin', f.vin, '차대번호');
      put(fillVehicle, vehicle.vehicleType, 'vehicleType', f.vehicleType, '차종');
      put(fillVehicle, vehicle.fuelType, 'fuelType', f.fuelType, '연료');
      put(fillVehicle, vehicle.yearModel, 'yearModel', f.yearModel, '연식');
      put(fillVehicle, vehicle.loadCapacity, 'loadCapacity', f.loadCapacity, '적재중량');
      put(fillForm, form.modelName, 'modelName', f.modelName, '모델');
      put(fillForm, form.manufacturer, 'manufacturer', f.manufacturer, '제조사');
      put(fillForm, form.serialNo, 'serialNo', f.vin, '차대번호(제조번호)');
      put(fillForm, form.name, 'name', f.modelName, '자산명');

      if (Object.keys(fillVehicle).length) setVehicle((v) => ({ ...v, ...fillVehicle }));
      if (Object.keys(fillForm).length) setForm((o) => ({ ...o, ...fillForm }));
      if (filled.length) setOcrNote(`차량등록증에서 ${filled.join(', ')} 항목을 채웠습니다. 확인 후 수정하세요.`);
      else if (!data.error) setOcrNote('인식된 값이 없거나 이미 입력된 항목뿐입니다.');
    } catch {
      setOcrNote('인식에 실패했습니다. 직접 입력해 주세요.');
    } finally {
      setOcrBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const asset = await api.post<{ id: string }>('/api/assets', {
        ...clean(form),
        assetType,
        ...(assetType === 'VEHICLE'
          ? { vehicle: clean(vehicle) }
          : { equipment: { ...clean(equipment), requiresLicense, isLegalInspection } }),
        schedules: buildSchedules(),
      });
      // 첨부는 자산 id가 있어야 붙일 수 있어 등록 성공 후 올린다.
      await uploadStagedFiles(
        [
          { fileType: '차량등록증', files: regFiles },
          { fileType: '계약서', files: contractFiles },
          { fileType: '보험증권', files: insuranceFiles },
        ],
        'asset',
        asset.id,
      );
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : '등록 실패');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="grid grid-cols-4 gap-x-3 gap-y-3.5">
        <div>
          <label className={labelCls}>자산유형</label>
          <select
            value={assetType}
            onChange={(e) => setAssetType(e.target.value as 'VEHICLE' | 'EQUIPMENT')}
            className={inputCls}
          >
            <option value="VEHICLE">차량</option>
            <option value="EQUIPMENT">장비</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>자산번호</label>
          <input
            value={form.assetNo}
            onChange={(e) => set({ assetNo: e.target.value })}
            required
            placeholder={assetType === 'VEHICLE' ? 'V-2026-001' : 'E-2026-001'}
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>분류</label>
          <input list="asset-categories" value={form.category} onChange={(e) => set({ category: e.target.value })} className={inputCls} />
          <datalist id="asset-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div>
          <label className={labelCls}>자산명</label>
          <input value={form.name} onChange={(e) => set({ name: e.target.value })} required className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>모델/규격</label>
          <input value={form.modelName} onChange={(e) => set({ modelName: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>제조사</label>
          <input value={form.manufacturer} onChange={(e) => set({ manufacturer: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>제조번호/차대번호</label>
          <input value={form.serialNo} onChange={(e) => set({ serialNo: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>소속</label>
          <input list="asset-depts" value={form.ownerDept} onChange={(e) => set({ ownerDept: e.target.value })} className={inputCls} />
          <datalist id="asset-depts">
            {departments.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </div>
        <div>
          <label className={labelCls}>관리자</label>
          <select value={form.managerEmpId} onChange={(e) => set({ managerEmpId: e.target.value })} className={inputCls}>
            <option value="">선택</option>
            {employees.map((emp: Employee) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>현재위치</label>
          <input value={form.location} onChange={(e) => set({ location: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>보유형태</label>
          <select value={form.ownershipType} onChange={(e) => set({ ownershipType: e.target.value })} className={inputCls}>
            {OWNERSHIPS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>상태</label>
          <select value={form.status} onChange={(e) => set({ status: e.target.value })} className={inputCls}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>취득일</label>
          <DateField value={form.acquiredAt} onChange={(e) => set({ acquiredAt: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>취득가액(원)</label>
          <NumberInput value={form.acquireCost} onChange={(v) => set({ acquireCost: v })} />
        </div>
        <div>
          <label className={labelCls}>내용연수(개월)</label>
          <NumberInput value={form.usefulLifeMonth} onChange={(v) => set({ usefulLifeMonth: v })} />
        </div>

        <p className="col-span-4 border-t border-border pt-3 text-[13px] font-bold text-text-strong">
          {assetType === 'VEHICLE' ? '차량 상세' : '장비 상세'}
          <span className="ml-1 text-[12px] font-normal text-text-faint">
            — 입력한 만료·점검일은 자산 일정으로 등록되어 만료 알림에 표시됩니다.
          </span>
        </p>

        {assetType === 'VEHICLE' ? (
          <>
            <div>
              <label className={labelCls}>차량번호</label>
              <input value={vehicle.plateNo} onChange={(e) => setVehicle({ ...vehicle, plateNo: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>차종</label>
              <input
                value={vehicle.vehicleType}
                onChange={(e) => setVehicle({ ...vehicle, vehicleType: e.target.value })}
                placeholder="승용/승합/화물/특수"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>연료</label>
              <select value={vehicle.fuelType} onChange={(e) => setVehicle({ ...vehicle, fuelType: e.target.value })} className={inputCls}>
                <option value="">선택</option>
                {FUEL_TYPES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelCls}>차대번호(VIN)</label>
              <input value={vehicle.vin} onChange={(e) => setVehicle({ ...vehicle, vin: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>연식</label>
              <input value={vehicle.yearModel} onChange={(e) => setVehicle({ ...vehicle, yearModel: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>적재중량</label>
              <input
                value={vehicle.loadCapacity}
                onChange={(e) => setVehicle({ ...vehicle, loadCapacity: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>현재 주행거리(km)</label>
              <NumberInput
                value={vehicle.currentMileage}
                onChange={(v) => setVehicle({ ...vehicle, currentMileage: v })}
              />
            </div>
            <div>
              <label className={labelCls}>보험사</label>
              <input
                value={vehicle.insuranceCompany}
                onChange={(e) => setVehicle({ ...vehicle, insuranceCompany: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>보험 만료일</label>
              <DateField
                value={vehicle.insuranceEnd}
                onChange={(e) => setVehicle({ ...vehicle, insuranceEnd: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>다음 정기검사일</label>
              <DateField
                value={vehicle.inspectionNext}
                onChange={(e) => setVehicle({ ...vehicle, inspectionNext: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>리스/렌트사</label>
              <input
                value={vehicle.leaseCompany}
                onChange={(e) => setVehicle({ ...vehicle, leaseCompany: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>리스 만료일</label>
              <DateField
                value={vehicle.leaseEnd}
                onChange={(e) => setVehicle({ ...vehicle, leaseEnd: e.target.value })}
                className={inputCls}
              />
            </div>
          </>
        ) : (
          <>
            <div>
              <label className={labelCls}>규격/용량</label>
              <input value={equipment.spec} onChange={(e) => setEquipment({ ...equipment, spec: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>동력</label>
              <input
                value={equipment.powerType}
                onChange={(e) => setEquipment({ ...equipment, powerType: e.target.value })}
                placeholder="전기/유압/공압/엔진"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>수량</label>
              <NumberInput value={equipment.quantity} onChange={(v) => setEquipment({ ...equipment, quantity: v })} />
            </div>

            <div className="flex items-end gap-4 pb-2">
              <label className="flex items-center gap-2 text-[13px] font-semibold text-text-mid">
                <input
                  type="checkbox"
                  checked={requiresLicense}
                  onChange={(e) => setRequiresLicense(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                자격 필요
              </label>
              <label className="flex items-center gap-2 text-[13px] font-semibold text-text-mid">
                <input
                  type="checkbox"
                  checked={isLegalInspection}
                  onChange={(e) => setIsLegalInspection(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                법정검사 대상
              </label>
            </div>
            <div>
              <label className={labelCls}>필요 면허/자격</label>
              <input
                value={equipment.licenseType}
                onChange={(e) => setEquipment({ ...equipment, licenseType: e.target.value })}
                placeholder="지게차운전기능사 등"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>점검 주기(개월)</label>
              <NumberInput
                value={equipment.inspectionCycleMonth}
                onChange={(v) => setEquipment({ ...equipment, inspectionCycleMonth: v })}
              />
            </div>

            <div>
              <label className={labelCls}>다음 점검일</label>
              <DateField
                value={equipment.inspectionNext}
                onChange={(e) => setEquipment({ ...equipment, inspectionNext: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>다음 교정일</label>
              <DateField
                value={equipment.calibrationNext}
                onChange={(e) => setEquipment({ ...equipment, calibrationNext: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>보증 만료일</label>
              <DateField
                value={equipment.warrantyEnd}
                onChange={(e) => setEquipment({ ...equipment, warrantyEnd: e.target.value })}
                className={inputCls}
              />
            </div>
          </>
        )}

        <div className="col-span-4">
          <label className={labelCls}>비고</label>
          <input value={form.memo} onChange={(e) => set({ memo: e.target.value })} className={inputCls} />
        </div>

        <p className="col-span-4 border-t border-border pt-3 text-[13px] font-bold text-text-strong">
          첨부 서류
          {assetType === 'VEHICLE' && (
            <span className="ml-1 text-[12px] font-normal text-text-faint">
              — 차량등록증을 올리면 차량번호·차대번호·차종·연료·연식을 자동으로 읽어 빈 칸을 채웁니다.
            </span>
          )}
        </p>

        <StagedFileUpload
          label={assetType === 'VEHICLE' ? '차량등록증' : '규격서 · 매뉴얼'}
          files={regFiles}
          setFiles={setRegFiles}
          onAdd={runOcr}
          busy={ocrBusy}
          hint={assetType === 'VEHICLE' ? '올리면 차량 정보를 자동 인식합니다' : undefined}
        />
        <StagedFileUpload label="계약서" files={contractFiles} setFiles={setContractFiles} hint="리스·렌트·매매 계약서" />
        <StagedFileUpload
          label="보험증권"
          files={insuranceFiles}
          setFiles={setInsuranceFiles}
          hint="만료일은 자산 일정에 등록하면 알림에 잡힙니다"
        />

        {ocrNote && (
          <p className="col-span-4 flex items-center gap-1.5 text-[12.5px] text-primary">
            <ScanLine size={14} /> {ocrNote}
          </p>
        )}
      </div>

      {error && <p className="mt-3 text-[13px] text-danger">{error}</p>}

      <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
        <button type="submit" disabled={submitting} className={primaryBtnCls}>
          {submitting ? '등록 중...' : '등록'}
        </button>
      </div>
    </form>
  );
}

function AssetDetail({ assetId, onClose, onChanged }: { assetId: string; onClose: () => void; onChanged: () => void }) {
  useEscapeClose(onClose);
  const [asset, setAsset] = useState<Asset | null>(null);
  const { labels: scheduleTypes } = useCommonCodes('일정 구분');
  const [scheduleType, setScheduleType] = useState('');
  const [addingMaint, setAddingMaint] = useState(false);
  const [moveDate, setMoveDate] = useState('');
  const [moveTo, setMoveTo] = useState('');
  // 이전위치를 직접 적을 수 있게 한다. 비우면 지금 있는 자리가 들어간다(리뷰회의 5-11).
  const [moveFrom, setMoveFrom] = useState('');
  const [moveMemo, setMoveMemo] = useState('');
  // 장비에 붙은 어태치를 같이 옮길지 — 붙은 것이 있을 때만 보여 준다.
  const [moveWithFitted, setMoveWithFitted] = useState(true);
  const [dueDate, setDueDate] = useState('');
  const [zipOpen, setZipOpen] = useState(false);
  // 이 장비에 붙는다고 등록해 둔 어태치 수. 0이면 세트 이동을 물어볼 것이 없다.
  const fittedCnt = (asset?.fittedBy ?? []).length;

  const load = useCallback(() => {
    api.get<Asset>(`/api/assets/${assetId}`).then(setAsset);
  }, [assetId]);

  // 사진을 올리거나 지우면 상세와 목록을 함께 다시 읽는다 — 목록의 대표 사진도 같이 바뀌어야 한다.
  const afterPhotoChange = useCallback(() => {
    load();
    onChanged();
  }, [load, onChanged]);

  useEffect(() => {
    load();
  }, [load]);

  const addSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleType || !dueDate) return;
    await api.post(`/api/assets/${assetId}/schedules`, { scheduleType, dueDate });
    setScheduleType('');
    setDueDate('');
    load();
    onChanged();
  };

  // 사용 가능 장비 — 어태치먼트가 붙는 장비를 자산에서 골라 잇는다(리뷰회의 5-12).
  const [fitTarget, setFitTarget] = useState('');
  const [fitCandidates, setFitCandidates] = useState<Asset[]>([]);

  useEffect(() => {
    api.get<Asset[]>('/api/assets?isCompany=true').then((all) => setFitCandidates(all.filter((a) => a.id !== assetId)));
  }, [assetId]);

  const addFit = async () => {
    if (!fitTarget) return;
    await api.post(`/api/assets/${assetId}/fits`, { equipmentAssetId: fitTarget });
    setFitTarget('');
    load();
    onChanged();
  };

  const removeFit = async (fitId: string) => {
    await api.del(`/api/assets/${assetId}/fits/${fitId}`);
    load();
    onChanged();
  };

  // 잘못 적은 일정을 고친다. 지금까지는 「완료 처리」만 되고 날짜·구분을 못 고쳤다(리뷰회의 5-14).
  const editSchedule = async (s: AssetSchedule) => {
    const type = window.prompt('일정 구분', s.scheduleType);
    if (type === null) return;
    const due = window.prompt('예정일 (YYYY-MM-DD)', (s.dueDate ?? '').slice(0, 10));
    if (due === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      alert('예정일은 2026-09-30 처럼 적어 주세요.');
      return;
    }
    await api.patch(`/api/assets/${assetId}/schedules/${s.id}`, { scheduleType: type.trim() || s.scheduleType, dueDate: due });
    load();
    onChanged();
  };

  const removeSchedule = async (s: AssetSchedule) => {
    if (!window.confirm(`${s.scheduleType} ${(s.dueDate ?? '').slice(0, 10)} 일정을 지울까요?`)) return;
    await api.del(`/api/assets/${assetId}/schedules/${s.id}`);
    load();
    onChanged();
  };

  const completeSchedule = async (s: AssetSchedule) => {
    await api.patch(`/api/assets/${assetId}/schedules/${s.id}`, {
      status: '완료',
      completedAt: kstToday(),
    });
    load();
    onChanged();
  };

  const changeStatus = async (status: string) => {
    await api.patch(`/api/assets/${assetId}`, { status });
    load();
    onChanged();
  };

  return (
    <div className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/50 p-6">
      <div className="w-full max-w-[820px] rounded-[14px] border border-border bg-card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-[16px] font-extrabold text-text-strong">
            <Boxes size={17} className="text-primary" /> {asset?.assetNo}
            {/* 자산명이 관리번호와 같으면(엑셀 일괄 등록 차량) 한 번만 보인다. */}
            {asset?.name && asset.name !== asset.assetNo ? ` ${asset.name}` : ''}
          </h2>
          <button type="button" onClick={onClose} className={outlineBtnCls}>
            닫기
          </button>
        </div>

        {!asset ? (
          <p className="text-[13px] text-text-sub">불러오는 중...</p>
        ) : (
          <>
            <dl className="mb-5 grid grid-cols-3 gap-x-5 gap-y-2">
              {[
                { label: '유형', value: asset.assetType === 'VEHICLE' ? '차량' : '장비' },
                { label: '분류', value: show(asset.category) },
                { label: '모델/규격', value: show(asset.modelName) },
                { label: '제조사', value: show(asset.manufacturer) },
                { label: '제조/차대번호', value: show(asset.serialNo) },

                { label: '소속', value: show(asset.ownerDept) },
                { label: '관리자', value: show(asset.manager?.name) },
                { label: '이전위치', value: show(wherePrev(asset)) },
                { label: '현재위치', value: whereNow(asset) },
                { label: '취득일', value: date(asset.acquiredAt) },
                { label: '취득가액', value: formatNumber(asset.acquireCost) },
                { label: '내용연수(개월)', value: show(asset.usefulLifeMonth) },
                ...(asset.assetType === 'VEHICLE'
                  ? [
                      { label: '차량번호', value: show(asset.vehicle?.plateNo) },
                      { label: '차종', value: show(asset.vehicle?.vehicleType) },
                      { label: '연료', value: show(asset.vehicle?.fuelType) },
                      { label: '주행거리(km)', value: formatNumber(asset.vehicle?.currentMileage) },
                      { label: '보험사', value: show(asset.vehicle?.insuranceCompany) },
                      { label: '보험 만료', value: date(asset.vehicle?.insuranceEnd) },
                      { label: '다음 정기검사', value: date(asset.vehicle?.inspectionNext) },
                      { label: '리스사', value: show(asset.vehicle?.leaseCompany) },
                      { label: '리스 만료', value: date(asset.vehicle?.leaseEnd) },
                    ]
                  : [
                      { label: '규격/용량', value: show(asset.equipment?.spec) },
                      { label: '동력', value: show(asset.equipment?.powerType) },
                      { label: '수량', value: show(asset.equipment?.quantity) },
                      { label: '자격 필요', value: asset.equipment?.requiresLicense ? `O (${show(asset.equipment?.licenseType)})` : '-' },
                      { label: '법정검사', value: asset.equipment?.isLegalInspection ? 'O' : '-' },
                      { label: '점검주기(개월)', value: show(asset.equipment?.inspectionCycleMonth) },
                      { label: '다음 점검', value: date(asset.equipment?.inspectionNext) },
                      { label: '다음 교정', value: date(asset.equipment?.calibrationNext) },
                      { label: '보증 만료', value: date(asset.equipment?.warrantyEnd) },
                    ]),
                { label: '비고', value: show(asset.memo) },
              ].map((f) => (
                <div key={f.label} className="flex justify-between gap-3 border-b border-border pb-1.5">
                  <dt className="text-[12.5px] text-text-sub">{f.label}</dt>
                  <dd className="text-[13px] font-semibold text-text-strong">{f.value}</dd>
                </div>
              ))}
            </dl>

            <div className="mb-5 flex items-center gap-2">
              <span className="text-[13px] font-semibold text-text-mid">상태</span>
              <select value={asset.status} onChange={(e) => changeStatus(e.target.value)} className={`${inputCls} w-[140px]`}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <span className="text-[12px] text-text-faint">자산은 삭제하지 않고 상태(매각/폐기)로 종료합니다.</span>
            </div>

            <div className="mb-5">
              <h3 className={`${sectionTitleCls} mb-2 text-[15px]`}>일정 (보험·검사·점검·교정·리스)</h3>
              <form onSubmit={addSchedule} className="mb-2 flex gap-2">
                <select value={scheduleType} onChange={(e) => setScheduleType(e.target.value)} className={`${inputCls} w-[150px]`}>
                  <option value="">구분 선택</option>
                  {scheduleTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <DateField value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={`${inputCls} w-[150px]`} />
                <button type="submit" className={`${primaryBtnCls} shrink-0 whitespace-nowrap px-4`}>
                  일정 추가
                </button>
              </form>

              <div className={tableWrapCls}>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-y border-border">
                      <th className={thCls}>구분</th>
                      <th className={thCls}>예정일</th>
                      <th className={thCls}>D-day</th>
                      <th className={thCls}>상태</th>
                      <th className={thCls}>관리</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(asset.schedules ?? []).map((s) => (
                      <tr key={s.id} className={trCls}>
                        <td className={tdCls}>{s.scheduleType}</td>
                        <td className={`${tdCls} tabular`}>{date(s.dueDate)}</td>
                        <td className={tdCls}>
                          {s.status === '완료' ? <span className="text-text-faint">-</span> : <DDay due={s.dueDate} alertDaysBefore={s.alertDaysBefore} />}
                        </td>
                        <td className={tdCls}>
                          <Badge tone={s.status === '완료' ? 'green' : 'amber'}>{s.status}</Badge>
                        </td>
                        <td className={tdCls}>
                          <div className="flex items-center gap-2">
                            {s.status !== '완료' && (
                              <button type="button" onClick={() => completeSchedule(s)} className="text-[12px] font-bold text-primary">
                                완료 처리
                              </button>
                            )}
                            <button type="button" onClick={() => editSchedule(s)} className="text-[12px] font-bold text-text-sub hover:text-primary">
                              수정
                            </button>
                            <button type="button" onClick={() => removeSchedule(s)} className="text-[12px] font-bold text-text-sub hover:text-danger">
                              삭제
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {(asset.schedules ?? []).length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-[13px] text-text-faint">
                          등록된 일정이 없습니다.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mb-5">
              <div className="mb-2 flex items-center gap-2">
                <h3 className={`${sectionTitleCls} text-[15px]`}>정비 이력</h3>
                <ExcelDownloadButton
                  className="ml-auto"
                  fileName={`정비내역_${asset.assetNo}`}
                  conditions={conditionText([
                    ['자산', asset.name && asset.name !== asset.assetNo ? `${asset.assetNo} ${asset.name}` : asset.assetNo],
                    ['건수', String((asset.maintenances ?? []).length)],
                  ])}
                  sheets={[
                    excelSheet('정비내역', asset.maintenances ?? [], [
                      { header: '정비 구분', value: (m) => m.maintType, width: 14 },
                      { header: '정비업체', value: (m) => m.vendor?.name, width: 18 },
                      { header: '신청일', value: (m) => date(m.requestedAt), width: 12 },
                      { header: '완료일', value: (m) => date(m.completedAt), width: 12 },
                      { header: '다음 점검일', value: (m) => date(m.nextDueDate), width: 12 },
                      { header: '계기판', value: (m) => (m.mileageAt == null ? '' : Number(m.mileageAt)), width: 10 },
                      { header: '증상', value: (m) => m.symptom, width: 24 },
                      { header: '조치', value: (m) => m.action, width: 24 },
                      { header: '부품', value: (m) => m.parts, width: 20 },
                      { header: '비용(원)', value: (m) => (m.cost == null ? '' : Number(m.cost)), width: 14 },
                      { header: '상태', value: (m) => m.status, width: 10 },
                    ]),
                  ]}
                />
                <button
                  type="button"
                  onClick={() => setAddingMaint(!addingMaint)}
                  className={`${outlineBtnCls} h-8 px-3 text-[12.5px]`}
                >
                  <Plus size={14} /> 정비 등록
                </button>
              </div>

              {addingMaint && (
                <div className="mb-3">
                  <AssetMaintenanceForm
                    assetId={assetId}
                    onDone={() => {
                      setAddingMaint(false);
                      load();
                      onChanged();
                    }}
                    onCancel={() => setAddingMaint(false)}
                  />
                </div>
              )}

              <div className={tableWrapCls}>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-y border-border">
                      <th className={thCls}>구분</th>
                      <th className={thCls}>완료일</th>
                      <th className={thCls}>업체</th>
                      <th className={thCls}>조치</th>
                      <th className={thNumCls}>계기판</th>
                      <th className={thNumCls}>비용</th>
                      <th className={thCls}>증빙</th>
                      <th className={thCls}>다음 예정</th>
                      <th className={thCls}>상태</th>
                      <th className={thCls}>관리</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(asset.maintenances ?? []).map((m) => (
                      <tr key={m.id} className={trCls}>
                        <td className={tdCls}>{m.maintType}</td>
                        <td className={`${tdCls} tabular`}>{date(m.completedAt)}</td>
                        <td className={tdCls}>{show(m.vendor?.name)}</td>
                        <td className={tdCls}>{show(m.action ?? m.symptom)}</td>
                        <td className={tdNumCls}>{formatNumber(m.mileageAt)}</td>
                        <td className={tdNumCls}>{formatNumber(m.cost)}</td>
                        <td className={tdCls}>
                          <MaintenanceProofCell maintenance={m} onChanged={load} />
                        </td>
                        <td className={`${tdCls} tabular`}>{date(m.nextDueDate)}</td>
                        <td className={tdCls}>
                          <Badge tone={m.status === '완료' ? 'green' : 'amber'}>{m.status}</Badge>
                        </td>
                        <td className={tdCls}>
                          <button
                            type="button"
                            title="삭제"
                            onClick={async () => {
                              if (!window.confirm('이 정비 이력을 삭제하시겠습니까?')) return;
                              await api.del(`/api/assets/${assetId}/maintenances/${m.id}`);
                              load();
                              onChanged();
                            }}
                            className="text-text-faint hover:text-danger"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {(asset.maintenances ?? []).length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-[13px] text-text-faint">
                          등록된 정비 이력이 없습니다.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mb-5">
              <h3 className={`${sectionTitleCls} mb-2 text-[15px]`}>이동 이력</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!moveDate) return;
                  await api.post(`/api/assets/${assetId}/movements`, {
                    moveDate,
                    // 비우면 지금 있는 자리가 이전위치가 된다.
                    fromSite: moveFrom.trim() || asset.location || undefined,
                    toSite: moveTo || undefined,
                    memo: moveMemo.trim() || undefined,
                    withFitted: fittedCnt > 0 && moveWithFitted,
                  });
                  setMoveDate('');
                  setMoveTo('');
                  setMoveFrom('');
                  setMoveMemo('');
                  load();
                  onChanged();
                }}
                className="mb-2 flex flex-wrap items-center gap-2"
              >
                <DateField value={moveDate} onChange={(e) => setMoveDate(e.target.value)} className={`${inputCls} w-[150px]`} />
                <input
                  value={moveFrom}
                  onChange={(e) => setMoveFrom(e.target.value)}
                  placeholder={`이전위치 (비우면 ${asset.location || '현재위치'})`}
                  className={`${inputCls} w-[200px]`}
                />
                <input
                  value={moveTo}
                  onChange={(e) => setMoveTo(e.target.value)}
                  placeholder="현재위치(도착지)"
                  className={`${inputCls} w-[200px]`}
                />
                <input
                  value={moveMemo}
                  onChange={(e) => setMoveMemo(e.target.value)}
                  placeholder="비고"
                  className={`${inputCls} w-[180px]`}
                />
                <button type="submit" className={`${primaryBtnCls} shrink-0 whitespace-nowrap px-4`}>
                  이동 등록
                </button>
                {fittedCnt > 0 && (
                  <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] text-text-mid">
                    <input
                      type="checkbox"
                      checked={moveWithFitted}
                      onChange={(e) => setMoveWithFitted(e.target.checked)}
                    />
                    붙어 있는 어태치 {fittedCnt}개도 함께 보냄
                  </label>
                )}
              </form>

              <div className={tableWrapCls}>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-y border-border">
                      <th className={thCls}>이동일</th>
                      <th className={thCls}>이전위치</th>
                      <th className={thCls}>현재위치</th>
                      <th className={thCls}>비고</th>
                      <th className={thCls}>관리</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(asset.movements ?? []).map((mv) => (
                      <tr key={mv.id} className={trCls}>
                        <td className={`${tdCls} tabular`}>{date(mv.moveDate)}</td>
                        <td className={tdCls}>{show(mv.fromSite)}</td>
                        <td className={tdCls}>{show(mv.toSite)}</td>
                        <td className={tdCls}>{show(mv.memo)}</td>
                        <td className={tdCls}>
                          <button
                            type="button"
                            title="삭제"
                            onClick={async () => {
                              if (!window.confirm('이 이동 이력을 삭제하시겠습니까?')) return;
                              await api.del(`/api/assets/${assetId}/movements/${mv.id}`);
                              load();
                              onChanged();
                            }}
                            className="text-text-faint hover:text-danger"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {(asset.movements ?? []).length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[13px] text-text-faint">
                          등록된 이동 이력이 없습니다.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className={cardPadCls}>
              <div className="mb-2 flex items-center gap-2">
                <h3 className={`${sectionTitleCls} text-[15px]`}>첨부 서류</h3>
                {/* 체크로 골라 묶어 받는다(리뷰회의 5-2). */}
                <button type="button" onClick={() => setZipOpen(true)} className={`${outlineBtnCls} ml-auto px-2 py-1 text-[12.5px]`}>
                  <FileArchive size={14} /> 묶어 받기
                </button>
              </div>
              {/* 사진을 먼저 보여 준다 — 등록할 때 쓰는 것이 사진이고, 차량등록증 같은 서류는 그 아래에서 본다. */}
              <h3 className={`${sectionTitleCls} mb-2 text-[15px]`}>사진</h3>
              <AssetPhotoGrid photos={(asset.attachments ?? []).filter(isPhoto)} onChanged={afterPhotoChange} />
              <FileUpload
                label="사진 올리기 — 여러 장을 한 번에 고르실 수 있습니다"
                fileType="사진"
                multiple
                parentType="asset"
                parentId={asset.id}
                onUploaded={afterPhotoChange}
              />

              <h3 className={`${sectionTitleCls} mb-2 mt-4 text-[15px]`}>서류</h3>
              {(asset.attachments ?? []).filter((a) => !isPhoto(a)).length > 0 && (
                <ul className="mb-3 space-y-1">
                  {(asset.attachments ?? [])
                    .filter((a) => !isPhoto(a))
                    .map((a) => (
                      <li key={a.id} className="text-[13px]">
                        <span className="text-text-sub">{a.fileType ?? '문서'} </span>
                        {a.webViewLink ? (
                          <a href={a.webViewLink} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                            {a.fileName ?? '파일'}
                          </a>
                        ) : (
                          <span>{a.fileName ?? '파일'}</span>
                        )}
                      </li>
                    ))}
                </ul>
              )}
              {/* 고른 종류가 문서관리에서 들어갈 자리를 정한다 — 종류를 못 고르면 전부 미분류로 갔다(리뷰회의 5-9). */}
              <FileUpload
                label="서류 올리기 — 종류를 고르면 문서관리의 그 자리로 들어갑니다"
                fileType="자산서류"
                fileTypeOptions={['차량등록증', '보험증권', '검사증', '제원표', '계약서', '기타']}
                parentType="asset"
                parentId={asset.id}
              />

              {/* 사용 가능 장비 — 어태치먼트가 어느 장비에 붙는지(리뷰회의 5-12).
                  글자로 적지 않고 자산끼리 이어 두어 장비 이름이 바뀌어도 따라간다. */}
              <div className="mt-5 border-t border-border pt-4">
                <h3 className={`${sectionTitleCls} mb-2 text-[15px]`}>사용 가능 장비 (어태치먼트인 경우)</h3>
                <div className="mb-2 flex flex-wrap gap-2">
                  <select value={fitTarget} onChange={(e) => setFitTarget(e.target.value)} className={`${inputCls} w-[260px]`}>
                    <option value="">장비 선택</option>
                    {fitCandidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.assetNo}
                        {c.name && c.name !== c.assetNo ? ` · ${c.name}` : ''}
                        {c.modelName && c.modelName !== c.name && c.modelName !== c.assetNo ? ` (${c.modelName})` : ''}
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={addFit} disabled={!fitTarget} className={`${primaryBtnCls} px-4`}>
                    장비 추가
                  </button>
                </div>
                {(asset.fitsOn ?? []).length === 0 ? (
                  <p className="text-[13px] text-text-faint">연결된 장비가 없습니다. 어태치먼트가 아니면 비워 두면 됩니다.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {(asset.fitsOn ?? []).map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1.5 rounded-[8px] border border-border px-2.5 py-1 text-[12.5px] text-text"
                      >
                        {f.equipmentAsset?.name}
                        {f.equipmentAsset?.modelName ? ` (${f.equipmentAsset.modelName})` : ''}
                        <button type="button" onClick={() => removeFit(f.id)} className="text-text-faint hover:text-danger">
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 문서 관리(DMS)에 등록된 이 자산의 문서 — 분류·버전·이력이 함께 남는다. */}
              <div className="mt-5 border-t border-border pt-4">
                <EntityDocuments entityType="asset" entityId={asset.id} />
              </div>
            </div>
          </>
        )}
      </div>

      {zipOpen && asset && <ZipDownloadModal scope="asset" id={asset.id} onClose={() => setZipOpen(false)} />}
    </div>
  );
}
