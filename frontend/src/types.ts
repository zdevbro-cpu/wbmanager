export interface Vendor {
  id: string;
  name: string;
  vendorType?: string | null;
  isTemporary: boolean;
  // 세금계산서 발행 정보
  bizRegNo?: string | null;
  corpRegNo?: string | null;
  ceoName?: string | null;
  bizType?: string | null;
  bizItem?: string | null;
  address?: string | null;
  phone?: string | null;
  fax?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  memo?: string | null;
}

export interface ItemMaster {
  memo?: string | null;
  id: string;
  itemCode: string;
  category: string;
  subCategory?: string | null;
  itemName: string;
  basePrice?: string | null;
  isTemporary: boolean;
  // 식별·분류
  aliasNames?: string | null;
  minorCategory?: string | null;
  material?: string | null;
  grade?: string | null;
  // 단위·수량
  baseUnit?: string | null;
  weighUnit?: string | null;
  purchaseUnit?: string | null;
  salesUnit?: string | null;
  unitFactor?: string | null;
  qtyManaged?: boolean;
  // 스크랩 업종 특수
  usageType?: string | null;
  convertToItemCode?: string | null;
  expectedYield?: string | null;
  deductImpurity?: string | null;
  deductSoil?: string | null;
  deductMoisture?: string | null;
  zoneCode?: string | null;
  priceLinked?: boolean;
  priceRefCode?: string | null;
  // 세무·회계
  taxType?: string | null;
  recycleDeductible?: boolean;
  ecountItemCode?: string | null;
  accountCode?: string | null;
  // 상태
  isActive?: boolean;
  createdBy?: string | null;
}

export interface Project {
  id: string;
  projectCode?: string | null;
  /** 현장번호 — 출퇴근 단말에서 말과 상관없이 현장을 가리킨다. */
  siteNo?: number | null;
  roundName: string;
  ordererId?: string | null;
  orderer?: Vendor;
  contractorId?: string | null;
  contractor?: Vendor;
  siteName?: string | null;
  region?: string | null;
  buyerId?: string | null;
  buyer?: Vendor;
  contractAmount?: string | null;
  purchasePrice?: string | null;
  contractWeight?: string | null;
  vatIncluded?: boolean;
  deposit?: string | null;
  advancePayment?: string | null;
  settlementCycle?: string | null;
  managerEmpId?: string | null;
  manager?: Employee;
  dischargerName?: string | null;
  memo?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status: string;
}

export interface Inbound {
  /** 모바일에서 올려 사무실 확인을 기다리는 건 */
  isDraft?: boolean;
  /** 계량증명서 한 장을 여러 프로젝트로 나눈 건끼리 같은 값 */
  splitGroupId?: string | null;
  id: string;
  projectId: string;
  inboundDate: string;
  unloadingPoint?: string | null;
  vehicleType?: string | null;
  vehicleNo?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
  grossWeight: string;
  tareWeight: string;
  lossWeight?: string | null;
  netWeight: string;
  stockWeight?: string | null;
  memo?: string | null;
  /** 설비 · 펌프처럼 한 덩어리로 들어올 때 적는 구분 */
  ct?: string | null;
  /** 덩어리로 들어올 때의 단가 */
  unitPrice?: string | null;
  project?: Project;
  item?: ItemMaster;
  attachments?: Attachment[];
  /** 이 건에 든 운반비 — 운반비 관리에 자동으로 들어간다 */
  transportCost?: string | null;
  /** 운반비 세액 — 비우면 공급가액의 10% */
  transportTax?: string | null;
}

export interface WasteInbound {
  /** 모바일에서 올려 사무실 확인을 기다리는 건 */
  isDraft?: boolean;
  /** 입고 · 운반 · 참고 — 「입고」만 재고·회수율에 잡힌다 */
  kind?: string;
  id: string;
  projectId: string;
  receiveDate: string;
  handoverDate?: string | null;
  olbaroReported: boolean;
  dischargerName?: string | null;
  unloadingPoint?: string | null;
  vehicleType?: string | null;
  vehicleNo?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
  grossWeight: string;
  tareWeight: string;
  lossWeight?: string | null;
  netWeight: string;
  memo?: string | null;
  // 정산 항목 — 폐기물 반출과 같은 구성
  transporterName?: string | null;
  processorName?: string | null;
  actualWeight?: string | null;
  settledWeight?: string | null;
  cubicMeter?: string | null;
  unitPrice?: string | null;
  amount?: string | null;
  transferDate?: string | null;
  project?: Project;
  item?: ItemMaster;
  attachments?: Attachment[];
  /** 이 건에 든 운반비 — 운반비 관리에 자동으로 들어간다 */
  transportCost?: string | null;
  /** 운반비 세액 — 비우면 공급가액의 10% */
  transportTax?: string | null;
}

/** 계량증명서 한 장을 여러 현장·품목으로 나눈 줄 */
export interface OutboundSplit {
  id: string;
  projectId: string;
  itemCode: string;
  weight: string;
  amount?: string | null;
  memo?: string | null;
  project?: { roundName: string };
  item?: { itemName: string };
}

export interface OutboundSale {
  /** 모바일에서 올려 사무실 확인을 기다리는 건 */
  isDraft?: boolean;
  id: string;
  projectId: string;
  itemCode: string;
  outboundDate: string;
  buyerId?: string | null;
  loadingPoint?: string | null;
  vehicleType?: string | null;
  vehicleNo?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  unitPrice?: string | null;
  grossWeight?: string | null;
  tareWeight?: string | null;
  actualWeight?: string | null;
  preLossWeight?: string | null;
  lossWeight?: string | null;
  settledWeight: string;
  stockWeight?: string | null;
  amount?: string | null;
  vatAmount?: string | null;
  category?: string | null;
  isSubsidiary?: boolean;
  memo?: string | null;
  paidDate?: string | null;
  project?: Project;
  item?: ItemMaster;
  buyer?: Vendor;
  attachments?: Attachment[];
  /** 이 건에 든 운반비 — 운반비 관리에 자동으로 들어간다 */
  transportCost?: string | null;
  /** 운반비 세액 — 비우면 공급가액의 10% */
  transportTax?: string | null;
  /** 나눠 적은 줄 — 없으면 한 현장·한 품목이다 */
  splits?: OutboundSplit[];
}

export interface WasteOutbound {
  /** 모바일에서 올려 사무실 확인을 기다리는 건 */
  isDraft?: boolean;
  id: string;
  projectId: string;
  outboundDate: string;
  buyerId?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
  dischargerName?: string | null;
  transporterName?: string | null;
  loadingPoint?: string | null;
  vehicleType?: string | null;
  vehicleNo?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  grossWeight?: string | null;
  tareWeight?: string | null;
  actualWeight?: string | null;
  preLossWeight?: string | null;
  lossWeight?: string | null;
  weight: string;
  unitPrice?: string | null;
  cubicMeter?: string | null;
  transportCost?: string | null;
  /** 운반비 세액 — 비우면 공급가액의 10% */
  transportTax?: string | null;
  amount?: string | null;
  category?: string | null;
  memo?: string | null;
  isSubsidiary?: boolean;
  transferDate?: string | null;
  olbaroReported: boolean;
  handoverDate?: string | null;
  olbaroMemo?: string | null;
  project?: Project;
  buyer?: Vendor;
  item?: ItemMaster;
  attachments?: Attachment[];
}

export interface ExternalDriver {
  id: string;
  name: string;
  phone?: string | null;
  memo?: string | null;
}

export interface Vehicle {
  id: string;
  vehicleNo: string;
  vehicleType?: string | null;
  inspectionExpiry?: string | null;
  currentSite?: string | null;
}

export interface AssetVehicleDetail {
  assetId: string;
  plateNo?: string | null;
  vin?: string | null;
  vehicleType?: string | null;
  fuelType?: string | null;
  yearModel?: string | null;
  loadCapacity?: string | null;
  currentMileage?: number | null;
  insuranceCompany?: string | null;
  insuranceEnd?: string | null;
  inspectionNext?: string | null;
  leaseCompany?: string | null;
  leaseEnd?: string | null;
}

export interface AssetEquipmentDetail {
  assetId: string;
  spec?: string | null;
  powerType?: string | null;
  requiresLicense?: boolean;
  licenseType?: string | null;
  isLegalInspection?: boolean;
  inspectionCycleMonth?: number | null;
  inspectionNext?: string | null;
  calibrationNext?: string | null;
  warrantyEnd?: string | null;
  quantity?: number | null;
}

export interface AssetSchedule {
  id: string;
  assetId: string;
  scheduleType: string;
  dueDate: string;
  alertDaysBefore: number;
  status: string;
  completedAt?: string | null;
  memo?: string | null;
}

export interface AssetMaintenance {
  id: string;
  assetId: string;
  maintType: string;
  vendorId?: string | null;
  vendor?: Vendor;
  requestedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  mileageAt?: number | null;
  hoursAt?: number | null;
  symptom?: string | null;
  action?: string | null;
  parts?: string | null;
  cost?: string | null;
  nextDueDate?: string | null;
  nextDueMileage?: number | null;
  status: string;
  asset?: Asset;
  attachments?: Attachment[];
}

export interface AssetMovement {
  id: string;
  assetId: string;
  moveDate: string;
  fromSite?: string | null;
  toSite?: string | null;
  memo?: string | null;
}

export interface AssetFit {
  id: string;
  attachmentAssetId: string;
  equipmentAssetId: string;
  memo?: string | null;
  equipmentAsset?: { id: string; assetNo?: string; name: string; modelName?: string | null };
  attachmentAsset?: { id: string; assetNo?: string; name: string; modelName?: string | null };
}

export interface Asset {
  id: string;
  assetNo: string;
  assetType: 'VEHICLE' | 'EQUIPMENT';
  category?: string | null;
  name: string;
  modelName?: string | null;
  manufacturer?: string | null;
  serialNo?: string | null;
  ownerDept?: string | null;
  managerEmpId?: string | null;
  manager?: Employee;
  location?: string | null;
  ownershipType?: string | null;
  /** 회사가 보유·관리하는 자산인지. 운송만 맡는 외부 차량은 false다. */
  isCompanyAsset?: boolean;
  createdAt?: string;
  acquiredAt?: string | null;
  acquireCost?: string | null;
  usefulLifeMonth?: number | null;
  status: string;
  disposedAt?: string | null;
  disposeReason?: string | null;
  memo?: string | null;
  vehicle?: AssetVehicleDetail | null;
  equipment?: AssetEquipmentDetail | null;
  schedules?: AssetSchedule[];
  maintenances?: AssetMaintenance[];
  movements?: AssetMovement[];
  attachments?: Attachment[];
  /** 이 어태치먼트가 붙는 장비 (리뷰회의 5-12) */
  fitsOn?: AssetFit[];
  fittedBy?: AssetFit[];
}

export interface AuditLog {
  id: string;
  appUserId?: string | null;
  appUser?: { name?: string | null; email: string; role: string } | null;
  email?: string | null;
  action: string;
  method?: string | null;
  path?: string | null;
  statusCode?: number | null;
  ip?: string | null;
  userAgent?: string | null;
  summary?: string | null;
  createdAt: string;
}

export interface AuditIpSummary {
  ip: string;
  count: number;
  firstAt: string;
  lastAt: string;
  users: string[];
}

export interface CommonCode {
  id: string;
  group: string;
  label: string;
  sortOrder: number;
  isActive: boolean;
}

export interface EmployeeCertification {
  id: string;
  employeeId: string;
  certName: string;
  certType?: string | null; // 국가기술자격 / 면허 / 교육이수증 / 기타
  acquiredDate?: string | null;
  expiryDate?: string | null;
}

export interface EmployeeTraining {
  id: string;
  employeeId: string;
  trainingName: string;
  trainingType?: string | null; // 의무 / 보수
  trainingDate?: string | null; // 이수일
  cycleMonths?: number | null; // 교육 주기(개월) — 이수일 + 주기 = 다음 예정일
  nextDueDate?: string | null; // 다음 교육 예정일
}

export interface Employee {
  employmentType?: string | null;
  id: string;
  empCode?: string | null; // 자동 채번 사번 — 근태 QR 식별자
  name: string;
  phone?: string | null;
  position?: string | null;
  companyName?: string | null;
  department?: string | null;
  hireDate?: string | null;
  /** 정규직 외 인원의 품값 기준 — 공수표가 이 값으로 채워진다. */
  unitCost?: string | null;
  mealCost?: string | null;
  etcCost?: string | null;
  certifications?: EmployeeCertification[];
  trainings?: EmployeeTraining[];
  /** 출퇴근 셀카를 견줄 기준 사진 */
  photoDriveId?: string | null;
  photoLink?: string | null;
  faceConsentAt?: string | null;
}

export interface VehicleMaintenance {
  id: string;
  vehicleId: string;
  maintenanceDate: string;
  description?: string | null;
  cost?: string | null;
  attachments?: Attachment[];
}

export interface ExpiringItem {
  type: 'vehicle_inspection' | 'certification' | 'training' | 'asset_schedule';
  targetId: string;
  targetName: string;
  expiryDate: string;
  daysLeft: number;
  status: 'overdue' | 'imminent';
}

export interface ExpiringAlerts {
  threshold: number;
  overdue: ExpiringItem[];
  imminent: ExpiringItem[];
}

export type LedgerType =
  | 'inbound'
  | 'waste_inbound'
  | 'sorting'
  | 'outbound_sale'
  | 'waste_outbound'
  | 'move'
  | 'adjust';

export interface LedgerRow {
  type: LedgerType;
  id: string;
  date: string;
  projectId: string;
  projectName: string | null;
  vendorId: string | null;
  vendorName: string | null;
  itemCode: string | null;
  itemName: string | null;
  weight: string;
  amount: string | null;
  attachmentCount: number;
}

export interface Attachment {
  id: string;
  driveFileId: string;
  fileName?: string | null;
  fileType?: string | null;
  webViewLink?: string | null;
  uploadedAt: string;
}

export interface LedgerDetail {
  id: string;
  attachments?: Attachment[];
  project?: Project;
  item?: ItemMaster;
  buyer?: Vendor;
  [key: string]: unknown;
}

export interface AggregationGroup {
  saleAmount?: number;
  wasteAmount?: number;
  key: string;
  label: string;
  inbound: number;
  waste_inbound: number;
  sorting: number;
  outbound_sale: number;
  waste_outbound: number;
  /** 이동 — 재고 총량은 바뀌지 않지만 유형별 소계에는 나온다 */
  move?: number;
  /** 조정(보정·별도출고) — 뺀 것은 음수로 온다 */
  adjust?: number;
  amount: number;
  count: number;
}

export interface Aggregation {
  byProject: AggregationGroup[];
  bySite: AggregationGroup[];
  byVendor: AggregationGroup[];
  byItem: AggregationGroup[];
  byType: AggregationGroup[];
  byMonth: AggregationGroup[];
  /** 업체 × 월 교차 — 「월별 업체별 통계」 */
  byVendorMonth?: {
    key: string;
    vendorId: string;
    vendorName: string | null;
    month: string;
    quarter: string;
    outWeight: number;
    amount: number;
    count: number;
  }[];
  /** 'date' 상차일 | 'paid' 입금일 */
  basis?: string;
  /** 입금일 기준일 때 입금일이 없어 빠진 건수 */
  undated?: number;
  byDay: AggregationGroup[];
  totals: Omit<AggregationGroup, 'key' | 'label' | 'count'>;
}

export interface SavedReport {
  id: string;
  reportType: 'daily' | 'pnl';
  projectId?: string | null;
  project?: Project;
  reportDate: string;
  title: string;
  content: string;
  summary?: Record<string, number> | null;
  createdAt: string;
}

export interface DiaryDay {
  date: string;
  weekday: number;
  count: number;
  totalWeight: number;
  totalAmount: number;
  saleCount: number;
  saleWeight: number;
  wasteCount: number;
  wasteWeight: number;
  byProject: { projectName: string; count: number; weight: number; amount: number }[];
  reports: { id: string; title: string; reportType: string; projectName: string | null; createdAt: string }[];
}

export interface DiaryResponse {
  month: string;
  days: DiaryDay[];
}

export interface DailyReport {
  date: string;
  rows: LedgerRow[];
  totalWeight: number;
  totalAmount: number;
  count: number;
}

export interface InventorySnapshotRow {
  projectId: string;
  projectName: string | null;
  itemCode: string;
  itemName: string | null;
  inWeight: number;
  outWeight: number;
  remaining: number;
}

export interface InventoryValuationRow extends InventorySnapshotRow {
  unitPrice: number;
  priceSource: 'project' | 'global' | 'base';
  valuationAmount: number;
}

export interface InventoryValuation {
  rows: InventoryValuationRow[];
  totalValuation: number;
  /** 잔여 중량 합계 — 평가금액보다 먼저 보여 준다 */
  totalRemaining?: number;
  /** 묶음(품목 분류)별 소계 */
  groups?: { category: string; remaining: number; valuationAmount: number; itemCount: number }[];
}

export interface LedgerEntryDetail {
  place?: string | null;         // 입고=하차지, 출고=상차지
  counterparty?: string | null;  // 거래처 / 배출자 / 선별 상대품목
  vehicleType?: string | null;
  vehicleNo?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  grossWeight?: string | null;
  tareWeight?: string | null;
  lossWeight?: string | null;
  memo?: string | null;
}

export interface LedgerEntry {
  id: string;
  direction: 'IN' | 'OUT';
  weight: string;
  ledgerDate: string;
  refType: string | null;
  refId: string | null;
  detail?: LedgerEntryDetail | null;
}

export interface PnlSalesItem {
  itemCode: string;
  itemName: string;
  category?: string | null;
  weight: number;
  amount: number;
  avgPrice: number;
  amountShare: number;
}

export interface ProjectPnl {
  projectId: string;
  roundName: string;
  contractWeight?: number | null;
  purchaseCost: number;
  salesRevenue: number;
  wasteCost: number;
  transportCost: number;
  laborCost: number;
  totalCost: number;
  realizedPnl: number;
  inventoryValuation: number;
  expectedFinalPnl: number;
  inboundWeight: number;
  soldWeight: number;
  wasteOutWeight: number;
  remainingWeight: number;
  recoveryRate: number;
  avgSalePrice: number;
  purchaseRecoveryGap: number;
  salesByItem: PnlSalesItem[];
  inventoryDetail: InventoryValuationRow[];
}

// ── 단가관리 — 매각처별 판매단가. 엑셀 「단가관리」를 대신한다. ──
export interface VendorItemRow {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorItemName: string;
  series: string | null;
  repItemName: string | null;
  itemCode: string | null;
  definition: string | null;
  isActive: boolean;
}

export interface PriceWarn {
  days: number | null;
  level: 'ok' | 'check' | 'stale' | 'none';
  label: string;
}

export interface LatestPriceRow {
  vendorItemId: string;
  vendorId: string;
  vendorName: string;
  vendorItemName: string;
  series: string | null;
  repItemName: string | null;
  itemCode: string | null;
  price: number | null;
  isFree: boolean;
  priceType: '실제' | '참고' | null;
  effectiveDate: string | null;
  prevPrice: number | null;
  delta: number | null;
  deltaRate: number | null;
  lastRealDate: string | null;
  warn: PriceWarn;
}

export interface LatestPriceSummary {
  vendorCount: number;
  itemCount: number;
  priceCount: number;
  realCount: number;
  refCount: number;
  checkCount: number;
  staleCount: number;
  noPriceCount: number;
  asOf: string;
  lastNotice: {
    noticeDate: string;
    vendorName: string;
    series: string | null;
    scope: string;
    adjustAmount: number;
    content: string | null;
  } | null;
}

export interface PricePoint {
  date: string;
  price: number;
  priceType: '실제' | '참고';
  isFree: boolean;
  memo?: string | null;
}

export interface PriceSummary {
  latest: PricePoint;
  prev: PricePoint | null;
  delta: number | null;
  deltaRate: number | null;
  trend: string;
  stats: { count: number; avg: number | null; min: number | null; max: number | null };
  suggest: { price: number; unit: number; explain: string } | null;
  dataState: string;
  lastRealDate: string | null;
  warn: PriceWarn;
  series: PricePoint[];
}

export interface PriceHistoryRow {
  id: string;
  effectiveDate: string;
  price: number;
  priceType: '실제' | '참고';
  isFree: boolean;
  source: string;
  memo: string | null;
}

export interface PriceEntryRow {
  vendorItemId: string;
  vendorItemName: string;
  series: string | null;
  price: number | null;
  isFree: boolean;
  priceType: '실제' | '참고' | null;
  effectiveDate: string | null;
}

export interface PriceNoticeRow {
  id: string;
  noticeDate: string;
  vendorId: string;
  vendorName: string;
  series: string | null;
  scope: string;
  targetVendorItemName: string | null;
  adjustAmount: number;
  content: string | null;
  appliedAt: string | null;
}

export interface NoticePreviewRow {
  vendorItemId: string;
  vendorItemName: string;
  series: string | null;
  basePrice: number | null;
  baseDate: string | null;
  basePriceType: string | null;
  adjustAmount: number;
  nextPrice: number | null;
}

export interface MarketRateRow {
  id: string;
  rateDate: string;
  code: string;
  value: number;
  fxRate: number;
  memo: string | null;
  base: number;
  aDong: number;
  sangDong: number;
  jungDong: number;
  threshold: number;
  aRate: number;
}

export type PriceSettings = Record<string, number>;
