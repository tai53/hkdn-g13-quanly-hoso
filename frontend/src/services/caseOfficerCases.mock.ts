import type { CaseDetail, CaseStatus, CaseSummary, PageResponse } from '../types/cases';

const CLAIMABLE_STATUS: CaseStatus = 'RECEIVED';

const MOCK_OFFICER_ID = 'mock-case-officer';
const MOCK_OFFICER_NAME = 'Cán bộ xử lý hiện tại';
const MOCK_OTHER_OFFICER_ID = 'mock-other-officer';
const MOCK_CONFLICT_ID = 'mock-case-conflict';

const makeCase = (
  id: string,
  code: string,
  title: string,
  createdAt: string,
  status: CaseStatus,
  location: string,
  summary: string,
): CaseDetail => ({
  id,
  code,
  title,
  occurred_at: createdAt,
  location,
  summary,
  status,
  assignee_id: null,
  assignee_name: null,
  created_at: createdAt,
  updated_at: createdAt,
  activities: [],
  attachments: [],
  subjects: [],
  vehicles: [],
});

let mockCases: CaseDetail[] = [
  makeCase('mock-case-1', 'HS-2026-0101', 'Vụ việc khiếu nại hành chính', '2026-12-18T08:15:00+07:00', 'RECEIVED', 'Quận 1, TP. Hồ Chí Minh', 'Người dân phản ánh việc giải quyết thủ tục hành chính chưa đúng thời hạn.'),
  makeCase('mock-case-2', 'HS-2026-0102', 'Phản ánh gây mất trật tự khu dân cư', '2026-12-17T14:30:00+07:00', 'RECEIVED', 'Quận Bình Thạnh, TP. Hồ Chí Minh', 'Tiếp nhận phản ánh về tiếng ồn và mất trật tự tại khu dân cư.'),
  makeCase('mock-case-3', 'HS-2026-0103', 'Đề nghị xác minh tranh chấp tài sản', '2026-12-16T10:00:00+07:00', 'IN_PROGRESS', 'TP. Thủ Đức, TP. Hồ Chí Minh', 'Đề nghị xác minh thông tin liên quan đến tranh chấp tài sản.'),
  makeCase('mock-case-4', 'HS-2026-0104', 'Tin báo mất tài sản tại cơ sở kinh doanh', '2026-12-15T16:45:00+07:00', 'RECEIVED', 'Quận 3, TP. Hồ Chí Minh', 'Cơ sở kinh doanh trình báo tài sản bị thất lạc trong giờ hoạt động.'),
  makeCase('mock-case-5', 'HS-2026-0105', 'Kiến nghị kiểm tra hiện trạng công trình', '2026-12-14T09:20:00+07:00', 'COMPLETED', 'Quận 7, TP. Hồ Chí Minh', 'Kiến nghị kiểm tra hiện trạng công trình tại địa bàn.'),
  makeCase('mock-case-6', 'HS-2026-0106', 'Phản ánh hành vi gây cản trở giao thông', '2026-12-13T11:10:00+07:00', 'RECEIVED', 'Quận 5, TP. Hồ Chí Minh', 'Phản ánh tình trạng lấn chiếm lòng đường gây cản trở giao thông.'),
  makeCase('mock-case-7', 'HS-2026-0107', 'Đề nghị hỗ trợ xác minh thông tin', '2026-12-12T13:40:00+07:00', 'IN_PROGRESS', 'Quận 10, TP. Hồ Chí Minh', 'Đề nghị hỗ trợ xác minh thông tin phục vụ xử lý vụ việc.'),
  makeCase(MOCK_CONFLICT_ID, 'HS-2026-0108', 'Vụ việc đã được cán bộ khác nhận', '2026-12-11T15:05:00+07:00', 'RECEIVED', 'Quận Tân Bình, TP. Hồ Chí Minh', 'Hồ sơ mẫu dùng để thử tình huống xung đột khi hai cán bộ cùng nhận.'),
  {
    ...makeCase('mock-case-owned-1', 'HS-2026-0201', 'Hồ sơ cán bộ hiện tại đang xử lý', '2026-12-10T09:00:00+07:00', 'IN_PROGRESS', 'Quận 1, TP. Hồ Chí Minh', 'Hồ sơ mẫu thuộc nhóm đang do cán bộ hiện tại phụ trách.'),
    assignee_id: MOCK_OFFICER_ID,
    assignee_name: MOCK_OFFICER_NAME,
  },
  {
    ...makeCase('mock-case-owned-2', 'HS-2026-0202', 'Hồ sơ đã nhận chờ bổ sung thông tin', '2026-12-09T10:20:00+07:00', 'RECEIVED', 'Quận 4, TP. Hồ Chí Minh', 'Hồ sơ mẫu thứ hai thuộc nhóm đang do cán bộ hiện tại phụ trách.'),
    assignee_id: MOCK_OFFICER_ID,
    assignee_name: MOCK_OFFICER_NAME,
  },
];

const wait = (duration = 350) => new Promise<void>((resolve) => window.setTimeout(resolve, duration));

export interface UnassignedCasesQuery {
  keyword: string;
  group: CaseGroup;
  page: number;
  limit: number;
}

export type CaseGroup = 'UNASSIGNED' | 'ASSIGNED_TO_ME';

export async function listCasesByGroupMock(
  query: UnassignedCasesQuery,
): Promise<PageResponse<CaseSummary>> {
  await wait();
  const needle = query.keyword.trim().toLocaleLowerCase('vi');
  const filtered = mockCases.filter(
    (item) => {
      const matchesGroup =
        query.group === 'UNASSIGNED'
          ? item.assignee_id === null && item.status === CLAIMABLE_STATUS
          : item.assignee_id === MOCK_OFFICER_ID;
      return matchesGroup && (!needle || item.code.toLocaleLowerCase('vi').includes(needle));
    },
  );
  const start = (query.page - 1) * query.limit;
  return {
    items: filtered.slice(start, start + query.limit).map(toSummary),
    total: filtered.length,
    page: query.page,
    limit: query.limit,
  };
}

export async function getCaseDetailMock(id: string): Promise<CaseDetail> {
  await wait(200);
  const item = mockCases.find((candidate) => candidate.id === id);
  if (!item) throw new MockCaseError(404, 'Không tìm thấy hồ sơ trong dữ liệu mẫu.');
  return { ...item };
}

export async function claimUnassignedCaseMock(id: string): Promise<CaseDetail> {
  await wait(700);
  const index = mockCases.findIndex((item) => item.id === id);
  if (
    index < 0 ||
    mockCases[index].assignee_id !== null ||
    mockCases[index].status !== CLAIMABLE_STATUS
  ) {
    throw new MockCaseError(409, 'Hồ sơ đã được người khác nhận. Danh sách đã được làm mới.');
  }

  if (id === MOCK_CONFLICT_ID) {
    mockCases = mockCases.map((item) =>
      item.id === id
        ? { ...item, assignee_id: MOCK_OTHER_OFFICER_ID, assignee_name: 'Cán bộ xử lý khác' }
        : item,
    );
    throw new MockCaseError(409, 'Hồ sơ đã được người khác nhận. Danh sách đã được làm mới.');
  }

  const claimed: CaseDetail = {
    ...mockCases[index],
    assignee_id: MOCK_OFFICER_ID,
    assignee_name: MOCK_OFFICER_NAME,
    updated_at: new Date().toISOString(),
  };
  mockCases = mockCases.map((item) => (item.id === id ? claimed : item));
  return claimed;
}

export class MockCaseError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'MockCaseError';
  }
}

function toSummary(item: CaseDetail): CaseSummary {
  return {
    id: item.id,
    code: item.code,
    title: item.title,
    occurred_at: item.occurred_at,
    location: item.location,
    status: item.status,
    assignee_id: item.assignee_id,
    assignee_name: item.assignee_name ?? null,
    created_at: item.created_at,
  };
}
