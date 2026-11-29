'use strict';
/**
 * Adapter cho bộ mayday-test (https://github.com/thanhngan283/mayday-test) chạy trên backend DrMayDay.
 * Chạy trong tiến trình Jest: nối thẳng CSDL TEST (kiểm tra current_database) để dựng/dọn fixture, và gọi
 * các route hook `/api/v1/__test-hooks/*` (chỉ có khi API chạy với ENABLE_TEST_HOOKS=true, APP_ENV=development|test).
 *
 * Biến môi trường (đọc thêm từ .env gốc monorepo):
 *   MAYDAY_TEST_DATABASE_URL  mặc định postgresql://drmayday:drmayday-dev-secret@127.0.0.1:5434/drmayday_test
 *   MAYDAY_TEST_BASE_URL      do mayday-test đặt
 *   JWT_SECRET                để ký token hết hạn
 *   SEED_ADMIN_PHONE/PASSWORD tài khoản admin do db:seed tạo (dùng cho fixture gọi API)
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');

const apiRequire = createRequire(path.join(__dirname, '..', 'package.json'));
const pg = apiRequire('pg');

function loadDotEnv() {
  const file = path.resolve(__dirname, '..', '..', '..', '.env');
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}
const dotenv = loadDotEnv();
const env = (key, fallback) => process.env[key] || dotenv[key] || fallback;

const DB_URL = env(
  'MAYDAY_TEST_DATABASE_URL',
  'postgresql://drmayday:drmayday-dev-secret@127.0.0.1:5434/drmayday_test',
);
const BASE_URL = () => env('MAYDAY_TEST_BASE_URL', 'http://127.0.0.1:3000');

// ---------------------------------------------------------------- DB helpers

let pool;
function getPool() {
  pool ??= new pg.Pool({ connectionString: DB_URL, max: 4 });
  return pool;
}

async function query(sql, params = []) {
  return getPool().query(sql, params);
}

async function assertTestDatabase({ expectedDatabaseName }) {
  if (!/test/i.test(expectedDatabaseName)) {
    throw new Error(`Refusing to run: "${expectedDatabaseName}" is not a test database name.`);
  }
  const { rows } = await query('SELECT current_database() AS name');
  if (rows[0].name !== expectedDatabaseName) {
    throw new Error(`Adapter is connected to "${rows[0].name}", expected "${expectedDatabaseName}".`);
  }
  return { isTestDatabase: true, databaseName: rows[0].name };
}

/** Xoá dòng khớp `where` của `table` cùng mọi dòng tham chiếu tới chúng (đệ quy theo FK), idempotent. */
async function deleteWhere(table, where, params = [], depth = 0) {
  if (depth > 8) return;
  const fks = await query(
    `SELECT c.conrelid::regclass::text AS child,
            (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS child_cols,
            (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS parent_cols
       FROM pg_constraint c
      WHERE c.contype = 'f' AND c.confrelid = $1::regclass AND c.conrelid <> c.confrelid`,
    [table],
  );
  for (const fk of fks.rows) {
    const child = fk.child_cols.map((c) => `"${c}"`).join(', ');
    const parent = fk.parent_cols.map((c) => `"${c}"`).join(', ');
    await deleteWhere(
      fk.child,
      `(${child}) IN (SELECT ${parent} FROM ${table} WHERE ${where})`,
      params,
      depth + 1,
    );
  }
  await query(`DELETE FROM ${table} WHERE ${where}`, params);
}

async function tableExists(name) {
  const { rows } = await query('SELECT to_regclass($1) AS t', [name]);
  return rows[0].t !== null;
}

async function ensureDeletedUsersTable() {
  await query(`CREATE TABLE IF NOT EXISTS deleted_users (
    ma_nguoi BIGINT PRIMARY KEY,
    thoi_diem_xoa TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
}

async function findPerson(phone) {
  const { rows } = await query(
    `SELECT n.ma_nguoi, t.ma_tai_khoan, t.ma_vai_tro, t.mat_khau_ma_hoa
       FROM taikhoan t JOIN nguoi n ON n.ma_nguoi = t.ma_nguoi
      WHERE lower(t.ten_dang_nhap) = lower($1)`,
    [phone],
  );
  return rows[0] ?? null;
}

// ---------------------------------------------------------------- HTTP helpers

async function hook(body) {
  const res = await fetch(`${BASE_URL()}/api/v1/__test-hooks/state`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Test hook failed (${res.status}); is the API running with ENABLE_TEST_HOOKS=true?`);
  return res.json();
}

let adminToken;
async function apiAsAdmin(method, endpoint, body) {
  if (!adminToken) {
    const login = await fetch(`${BASE_URL()}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: env('SEED_ADMIN_PHONE', '0900000001'),
        password: env('SEED_ADMIN_PASSWORD', 'admin123'),
      }),
    });
    const json = await login.json();
    adminToken = json?.data?.token;
    if (!adminToken) throw new Error('Adapter could not log in as the seeded admin.');
  }
  const res = await fetch(`${BASE_URL()}${endpoint}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return json;
}

const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;

// ---------------------------------------------------------------- roles & users

const ROLE_NAMES = {
  admin: 'admin',
  patient: 'benh_nhan',
  doctor: 'bac_si',
  nurse: 'dieu_duong',
  technician: 'ky_thuat_vien',
};

async function getRoleIds() {
  const out = {};
  for (const [key, name] of Object.entries(ROLE_NAMES)) {
    if (key === 'technician') {
      await query(
        `INSERT INTO vaitro (ten_vai_tro, ten_hien_thi, mo_ta_vai_tro)
         VALUES ($1, 'Kỹ thuật viên', 'Vai trò kỹ thuật viên') ON CONFLICT (ten_vai_tro) DO NOTHING`,
        [name],
      );
    }
    const { rows } = await query('SELECT ma_vai_tro FROM vaitro WHERE ten_vai_tro = $1', [name]);
    if (!rows[0]) throw new Error(`Role "${name}" not found in the test database.`);
    out[key] = Number(rows[0].ma_vai_tro);
  }
  // Ensure admin role has at least one permission granted in vaitroquyenhan (W3-DRP-09)
  await query(
    `INSERT INTO vaitroquyenhan (ma_vai_tro, ma_quyen_han)
     SELECT $1, ma_quyen_han FROM quyenhan WHERE ten_quyen_han IN ('manage_users','manage_roles','manage_permissions','manage_facilities')
     ON CONFLICT DO NOTHING`,
    [out.admin],
  );
  return out;
}

async function defaultBranchId() {
  const { rows } = await query('SELECT min(ma_chi_nhanh) AS id FROM chinhanh');
  if (!rows[0].id) throw new Error('No branch in test database; run db:seed.');
  return rows[0].id;
}

async function promoteUser({ phone, roleId }) {
  const person = await findPerson(phone);
  if (!person) throw new Error(`Account ${phone} not found.`);
  await query('UPDATE taikhoan SET ma_vai_tro = $1 WHERE ma_tai_khoan = $2', [roleId, person.ma_tai_khoan]);
  const { rows } = await query('SELECT ten_vai_tro FROM vaitro WHERE ma_vai_tro = $1', [roleId]);
  if (rows[0] && rows[0].ten_vai_tro !== 'benh_nhan') {
    await query(
      `INSERT INTO nhanvien (ma_nhan_vien, ma_chi_nhanh) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [person.ma_nguoi, await defaultBranchId()],
    );
  }
  return { phone, roleId: Number(roleId), userId: Number(person.ma_nguoi) };
}

async function deleteUser({ phone }) {
  const person = await findPerson(phone);
  if (!person) {
    const { rows } = await query('SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai = $1', [phone]);
    for (const row of rows) await deleteWhere('nguoi', 'ma_nguoi = $1', [row.ma_nguoi]);
    return { deleted: rows.length > 0 };
  }
  await deleteWhere('nguoi', 'ma_nguoi = $1', [person.ma_nguoi]);
  return { deleted: true };
}

async function deleteTestRole({ name }) {
  await deleteWhere('vaitro', 'ten_vai_tro = $1', [name]);
  return { deleted: true };
}

async function softDeleteUser({ phone }) {
  const person = await findPerson(phone);
  if (!person) throw new Error(`Account ${phone} not found.`);
  await ensureDeletedUsersTable();
  await query('INSERT INTO deleted_users (ma_nguoi) VALUES ($1) ON CONFLICT DO NOTHING', [person.ma_nguoi]);
  return { softDeleted: true };
}

async function setUserActive({ phone, isActive }) {
  const person = await findPerson(phone);
  if (!person) throw new Error(`Account ${phone} not found.`);
  await query('UPDATE taikhoan SET trang_thai_hoat_dong = $1 WHERE ma_tai_khoan = $2', [
    Boolean(isActive),
    person.ma_tai_khoan,
  ]);
  return { isActive: Boolean(isActive) };
}

async function getOtp({ phone }) {
  const res = await fetch(`${BASE_URL()}/api/v1/__test-hooks/otp/${encodeURIComponent(phone)}`);
  const json = await res.json();
  return json?.data?.otp ?? null;
}

async function setOtpServiceFailure({ enabled }) {
  await hook({ otpFailure: Boolean(enabled) });
}

async function advanceTestClock({ milliseconds }) {
  await hook({ advanceMs: milliseconds });
}

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

async function getExpiredToken({ phone }) {
  const person = await findPerson(phone);
  if (!person) throw new Error(`Account ${phone} not found.`);
  const secret = env('JWT_SECRET');
  if (!secret) throw new Error('JWT_SECRET is required to mint an expired token.');
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      sub: String(person.ma_nguoi),
      role_id: String(person.ma_vai_tro),
      jti: crypto.randomUUID(),
      iat: now - 7200,
      exp: now - 3600,
    }),
  );
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return { token: `${header}.${payload}.${sig}` };
}

async function resetTestHooks() {
  await hook({ reset: true });
}

async function setMinioFailure({ enabled }) {
  await hook({ minioFailure: Boolean(enabled) });
}

// ---------------------------------------------------------------- staff fixtures (Week 1+)

const staffFixtures = { branches: new Set(), departments: new Set(), rooms: new Set() };

async function prepareStaffFixture() {
  const tag = uniq();
  const branch = await apiAsAdmin('POST', '/api/branches', {
    name: `W1 Branch ${tag}`,
    address: `1 Test Street ${tag}`,
    phone: '0900000000',
  });
  const branchId = branch?.data?.id;
  if (!branchId) throw new Error(`Cannot create fixture branch: ${JSON.stringify(branch)}`);
  staffFixtures.branches.add(branchId);
  const dept = await apiAsAdmin('POST', '/api/departments', { name: `W1 Dept ${tag}`, branch_id: branchId });
  const departmentId = dept?.data?.id;
  if (!departmentId) throw new Error(`Cannot create fixture department: ${JSON.stringify(dept)}`);
  staffFixtures.departments.add(departmentId);
  const room = await apiAsAdmin('POST', '/api/rooms', { name: `W1 Room ${tag}`, department_id: departmentId });
  const roomId = room?.data?.id;
  if (!roomId) throw new Error(`Cannot create fixture room: ${JSON.stringify(room)}`);
  staffFixtures.rooms.add(roomId);

  const otherBranch = await apiAsAdmin('POST', '/api/branches', {
    name: `W1 Branch2 ${tag}`,
    address: `2 Test Street ${tag}`,
    phone: '0900000002',
  });
  const otherBranchId = otherBranch?.data?.id;
  staffFixtures.branches.add(otherBranchId);
  const otherDept = await apiAsAdmin('POST', '/api/departments', {
    name: `W1 Dept2 ${tag}`,
    branch_id: otherBranchId,
  });
  const otherBranchDepartmentId = otherDept?.data?.id;
  staffFixtures.departments.add(otherBranchDepartmentId);
  const otherRoom = await apiAsAdmin('POST', '/api/rooms', {
    name: `W1 Room2 ${tag}`,
    department_id: otherBranchDepartmentId,
  });
  const otherDepartmentRoomId = otherRoom?.data?.id;
  staffFixtures.rooms.add(otherDepartmentRoomId);

  const delBranch = await apiAsAdmin('POST', '/api/branches', {
    name: `W1 DelBranch ${tag}`,
    address: `3 Test Street ${tag}`,
    phone: '0900000003',
  });
  const deletedBranchId = delBranch?.data?.id;
  const delDept = await apiAsAdmin('POST', '/api/departments', {
    name: `W1 DelDept ${tag}`,
    branch_id: deletedBranchId,
  });
  const deletedDepartmentId = delDept?.data?.id;
  await apiAsAdmin('DELETE', `/api/departments/${deletedDepartmentId}`);
  await apiAsAdmin('DELETE', `/api/branches/${deletedBranchId}`);

  return {
    branch_id: branchId,
    department_id: departmentId,
    room_id: roomId,
    other_branch_department_id: otherBranchDepartmentId,
    other_department_room_id: otherDepartmentRoomId,
    deleted_branch_id: deletedBranchId,
    deleted_department_id: deletedDepartmentId,
  };
}

async function cleanupTestFixtures() {
  if (await tableExists('w4_rooms')) {
    for (const id of staffFixtures.rooms) await deleteWhere('w4_rooms', 'id = $1', [id]);
  }
  if (await tableExists('w4_departments')) {
    for (const id of staffFixtures.departments) await deleteWhere('w4_departments', 'id = $1', [id]);
  }
  for (const id of staffFixtures.branches) await deleteWhere('chinhanh', 'ma_chi_nhanh = $1', [id]);
  staffFixtures.rooms.clear();
  staffFixtures.departments.clear();
  staffFixtures.branches.clear();
}

// ---------------------------------------------------------------- hooks implemented per week (see below)

function notYet(name) {
  return async () => {
    throw new Error(`Adapter hook ${name}() is not implemented yet.`);
  };
}

const week3Deps = { departments: new Set(), phones: new Set() };

async function prepareUserWithLinkedData({ phone }) {
  const person = await findPerson(phone);
  if (!person) throw new Error(`Account ${phone} not found.`);
  await query(
    `INSERT INTO benhnhan (ma_benh_nhan) VALUES ($1) ON CONFLICT DO NOTHING`,
    [person.ma_nguoi],
  );
  return { linked: true };
}

async function prepareBranchDependencies({ branchId, withStaff }) {
  const tag = uniq();
  const dept = await apiAsAdmin('POST', '/api/departments', {
    name: `W3 DepDept ${tag}`,
    branch_id: branchId,
  });
  const departmentId = dept?.data?.id;
  if (departmentId) week3Deps.departments.add(departmentId);
  let staffPhone = null;
  if (withStaff) {
    const r = await getRoleIds();
    staffPhone = `09${crypto.randomInt(10000000, 100000000)}`;
    const st = await apiAsAdmin('POST', '/api/auth/create-staff', {
      full_name: `W3 Staff ${tag}`,
      phone: staffPhone,
      password: 'Password123',
      role_id: r.doctor,
      branch_id: branchId,
      department_id: departmentId,
    });
    if (st?.data?.user_id) week3Deps.phones.add(staffPhone);
  }
  return { branch_id: branchId, department_id: departmentId, room_id: null, branchId, departmentId, staffPhone };
}

async function cleanupWeek3Resources({ permissionIds = [], branchIds = [], roleIds = [] }) {
  for (const phone of week3Deps.phones) await deleteUser({ phone });
  week3Deps.phones.clear();
  if (await tableExists('w4_departments')) {
    for (const id of week3Deps.departments) await deleteWhere('w4_departments', 'id = $1', [id]);
  }
  week3Deps.departments.clear();
  for (const id of permissionIds) await deleteWhere('quyenhan', 'ma_quyen_han = $1', [id]);
  for (const id of branchIds) await deleteWhere('chinhanh', 'ma_chi_nhanh = $1', [id]);
  for (const id of roleIds) await deleteWhere('vaitro', 'ma_vai_tro = $1', [id]);
  return { cleaned: true };
}

async function restoreRolePermission({ roleId, permissionId }) {
  await query(
    `INSERT INTO vaitroquyenhan (ma_vai_tro, ma_quyen_han) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [roleId, permissionId],
  );
  return { restored: true };
}

const week4Fixtures = new Map();
const week5Fixtures = new Map();

async function prepareWeek4OrganizationDependency({ kind, departmentId, roomId, codeTemplate }) {
  const fixtureId = `w4_${kind}_${uniq()}`;
  if (kind === 'staff_department' || kind === 'staff_room') {
    const r = await getRoleIds();
    const phone = `09${crypto.randomInt(10000000, 100000000)}`;
    let deptId = departmentId;
    let branchId;
    if (kind === 'staff_room' && !deptId) {
      const rm = await query('SELECT department_id FROM w4_rooms WHERE id = $1', [roomId]);
      deptId = rm.rows[0]?.department_id ? Number(rm.rows[0].department_id) : null;
    }
    if (deptId) {
      const dp = await query('SELECT branch_id FROM w4_departments WHERE id = $1', [deptId]);
      branchId = dp.rows[0]?.branch_id ? Number(dp.rows[0].branch_id) : Number(await defaultBranchId());
    } else {
      branchId = Number(await defaultBranchId());
    }
    const st = await apiAsAdmin('POST', '/api/auth/create-staff', {
      full_name: `W4 Staff ${uniq()}`,
      phone,
      password: 'Password123',
      role_id: r.doctor,
      branch_id: branchId,
      department_id: deptId,
      ...(roomId ? { room_id: roomId } : {}),
    });
    const staffId = st?.data?.user_id;
    week4Fixtures.set(fixtureId, { kind, phone, staffId });
    return { fixtureId, staffId };
  }
  if (kind === 'template_tree') {
    const tag = uniq();
    const s2 = await query(
      `INSERT INTO w4_template_sections (code_template, title, sort_order, is_required, filled_by)
       VALUES ($1, $2, 2, '0', 'doctor') RETURNING section_id`,
      [codeTemplate, `W4 Section B ${tag}`],
    );
    const s1 = await query(
      `INSERT INTO w4_template_sections (code_template, title, sort_order, is_required, filled_by)
       VALUES ($1, $2, 1, '1', 'patient') RETURNING section_id`,
      [codeTemplate, `W4 Section A ${tag}`],
    );
    const sectionId1 = Number(s1.rows[0].section_id);
    const sectionId2 = Number(s2.rows[0].section_id);
    const qId = `w4q_${tag}`;
    await query(
      `INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order, is_required, allow_image, trigger_image_upload)
       VALUES ($1, $2, $3, 'single_choice', 1, '1', '0', '0')`,
      [qId, sectionId1, `W4 Question ${tag}`],
    );
    await query(
      `INSERT INTO w4_template_options (question_id, option_text, option_value, sort_order)
       VALUES ($1, 'Yes', 'yes', 1)`,
      [qId],
    );
    week4Fixtures.set(fixtureId, { kind, codeTemplate, sectionIds: [sectionId1, sectionId2], questionId: qId });
    return { fixtureId, sectionIds: [sectionId1, sectionId2], questionIds: [qId] };
  }
  if (kind === 'template_in_use') {
    await query('UPDATE w4_templates SET in_use = TRUE WHERE code_template = $1', [codeTemplate]);
    week4Fixtures.set(fixtureId, { kind, codeTemplate });
    return { fixtureId };
  }
  throw new Error(`Unknown Week 4 dependency kind: ${kind}`);
}

async function cleanupWeek4OrganizationDependencies({ fixtureIds = [] }) {
  for (const id of fixtureIds) {
    const entry = week4Fixtures.get(id);
    if (!entry) continue;
    if (entry.kind === 'staff_department' || entry.kind === 'staff_room') {
      if (entry.phone) await deleteUser({ phone: entry.phone });
    } else if (entry.kind === 'template_tree') {
      if (await tableExists('w4_template_sections')) {
        for (const sid of entry.sectionIds || []) {
          await deleteWhere('w4_template_sections', 'section_id = $1', [sid]);
        }
      }
    } else if (entry.kind === 'template_in_use') {
      if (await tableExists('w4_templates')) {
        await query('UPDATE w4_templates SET in_use = FALSE WHERE code_template = $1', [entry.codeTemplate]);
      }
    }
    week4Fixtures.delete(id);
  }
  return { cleaned: true };
}

async function prepareWeek5TemplateUsage({ codeTemplate }) {
  const fixtureId = `w5_use_${uniq()}`;
  await query('UPDATE w4_templates SET in_use = TRUE WHERE code_template = $1', [codeTemplate]);
  week5Fixtures.set(fixtureId, { codeTemplate });
  return { fixtureIds: [fixtureId] };
}

async function cleanupWeek5Fixtures({ fixtureIds = [] }) {
  for (const id of fixtureIds) {
    const entry = week5Fixtures.get(id);
    if (!entry) continue;
    if (await tableExists('w4_templates')) {
      await query('UPDATE w4_templates SET in_use = FALSE WHERE code_template = $1', [entry.codeTemplate]);
    }
    week5Fixtures.delete(id);
  }
  return { cleaned: true };
}

const week6Fixtures = new Map();
const week7Fixtures = new Map();

async function ensureW6Tables() {
  await query(`CREATE TABLE IF NOT EXISTS w4_templates (
    code_template VARCHAR(50) PRIMARY KEY, name VARCHAR(100) NOT NULL, description TEXT,
    version VARCHAR(20) NOT NULL DEFAULT '1.0', is_active VARCHAR(1) NOT NULL DEFAULT '1',
    in_use BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w4_template_sections (
    section_id BIGSERIAL PRIMARY KEY,
    code_template VARCHAR(50) NOT NULL REFERENCES w4_templates(code_template) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL, sort_order INTEGER NOT NULL DEFAULT 1,
    is_required VARCHAR(1) NOT NULL DEFAULT '0', filled_by VARCHAR(20) NOT NULL DEFAULT 'patient'
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w4_template_questions (
    question_id VARCHAR(50) PRIMARY KEY,
    section_id BIGINT NOT NULL REFERENCES w4_template_sections(section_id) ON DELETE CASCADE,
    question_text VARCHAR(500) NOT NULL, type_question VARCHAR(20) NOT NULL DEFAULT 'text',
    sort_order INTEGER NOT NULL DEFAULT 1, placeholder TEXT, is_required VARCHAR(1) NOT NULL DEFAULT '0',
    help_text TEXT, allow_image VARCHAR(1) NOT NULL DEFAULT '0', show_if_answer TEXT,
    trigger_image_upload VARCHAR(1) NOT NULL DEFAULT '0',
    parent_question_id VARCHAR(50) REFERENCES w4_template_questions(question_id) ON DELETE SET NULL
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w4_template_options (
    option_id BIGSERIAL PRIMARY KEY,
    question_id VARCHAR(50) NOT NULL REFERENCES w4_template_questions(question_id) ON DELETE CASCADE,
    option_text VARCHAR(255) NOT NULL, option_value VARCHAR(100) NOT NULL, sort_order INTEGER NOT NULL DEFAULT 1
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w6_screening_questions (
    question_id VARCHAR(64) PRIMARY KEY, question_text VARCHAR(500) NOT NULL,
    type_question VARCHAR(30) NOT NULL DEFAULT 'single_choice',
    is_required BOOLEAN NOT NULL DEFAULT TRUE, sort_order INTEGER NOT NULL DEFAULT 1
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w6_screening_options (
    id BIGSERIAL PRIMARY KEY,
    question_id VARCHAR(64) NOT NULL REFERENCES w6_screening_questions(question_id) ON DELETE CASCADE,
    option_text VARCHAR(255) NOT NULL, option_value VARCHAR(100) NOT NULL, sort_order INTEGER NOT NULL DEFAULT 1
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w6_screening_rules (
    id BIGSERIAL PRIMARY KEY, match_key TEXT NOT NULL UNIQUE, template_id VARCHAR(50) NOT NULL
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w6_medical_records (
    medical_record_id BIGSERIAL PRIMARY KEY,
    patient_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
    template_id VARCHAR(50) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending',
    assigned_doctor_id BIGINT REFERENCES nguoi(ma_nguoi) ON DELETE SET NULL,
    created_by BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
    instructions TEXT, completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w6_medical_record_answers (
    id BIGSERIAL PRIMARY KEY,
    medical_record_id BIGINT NOT NULL REFERENCES w6_medical_records(medical_record_id) ON DELETE CASCADE,
    question_id VARCHAR(50) NOT NULL, question_option_id BIGINT, answer_text TEXT,
    answer_value JSONB, answered_by BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (medical_record_id, question_id)
  )`);
}

async function prepareWeek6Fixtures({ uniquePrefix }) {
  await ensureW6Tables();
  const tag = uniq();
  const utag = tag.toUpperCase();
  const tplCode = `W6_TPL_${utag}`;
  const tplName = `${uniquePrefix}_Template_${tag}`;
  const inactiveCode = `W6_INACT_${utag}`;
  const otherCode = `W6_OTHER_${utag}`;

  await query(`INSERT INTO w4_templates (code_template, name, version, is_active) VALUES ($1, $2, '1.0', '1')`, [tplCode, tplName]);
  await query(`INSERT INTO w4_templates (code_template, name, version, is_active) VALUES ($1, $2, '1.0', '0')`, [inactiveCode, `${uniquePrefix}_Inactive`]);
  await query(`INSERT INTO w4_templates (code_template, name, version, is_active) VALUES ($1, $2, '1.0', '1')`, [otherCode, `${uniquePrefix}_Other`]);

  const sMain = await query(
    `INSERT INTO w4_template_sections (code_template, title, sort_order, is_required, filled_by) VALUES ($1, 'Main', 1, '1', 'patient') RETURNING section_id`,
    [tplCode],
  );
  const sOther = await query(
    `INSERT INTO w4_template_sections (code_template, title, sort_order, is_required, filled_by) VALUES ($1, 'Other', 1, '1', 'patient') RETURNING section_id`,
    [otherCode],
  );
  const mainSecId = Number(sMain.rows[0].section_id);
  const otherSecId = Number(sOther.rows[0].section_id);

  const qText = `w6_qt_${tag}`;
  const qOpt = `w6_qo_${tag}`;
  const qJson = `w6_qj_${tag}`;
  const qCross = `w6_qc_${tag}`;
  const qForeign = `w6_qf_${tag}`;

  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'Text Q', 'text', 1)`, [qText, mainSecId]);
  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'Choice Q', 'single_choice', 2)`, [qOpt, mainSecId]);
  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'JSON Q', 'json', 3)`, [qJson, mainSecId]);
  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'Foreign Q', 'single_choice', 4)`, [qForeign, mainSecId]);
  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'Cross Q', 'text', 1)`, [qCross, otherSecId]);

  const optMain = await query(
    `INSERT INTO w4_template_options (question_id, option_text, option_value, sort_order) VALUES ($1, 'Yes', 'yes', 1) RETURNING option_id`,
    [qOpt],
  );
  const optForeign = await query(
    `INSERT INTO w4_template_options (question_id, option_text, option_value, sort_order) VALUES ($1, 'Foreign', 'foreign', 1) RETURNING option_id`,
    [qForeign],
  );
  const mainOptId = Number(optMain.rows[0].option_id);
  const foreignOptId = Number(optForeign.rows[0].option_id);

  const sq1 = `w6_sq1_${tag}`;
  const sq2 = `w6_sq2_${tag}`;
  await query(`INSERT INTO w6_screening_questions (question_id, question_text, type_question, is_required, sort_order) VALUES ($1, 'Duration?', 'single_choice', TRUE, 1)`, [sq1]);
  await query(`INSERT INTO w6_screening_questions (question_id, question_text, type_question, is_required, sort_order) VALUES ($1, 'Recurrent?', 'single_choice', TRUE, 2)`, [sq2]);

  const so1a = await query(`INSERT INTO w6_screening_options (question_id, option_text, option_value, sort_order) VALUES ($1, '>=6w', 'chronic', 1) RETURNING id`, [sq1]);
  const so1b = await query(`INSERT INTO w6_screening_options (question_id, option_text, option_value, sort_order) VALUES ($1, '<6w', 'acute', 2) RETURNING id`, [sq1]);
  const so2a = await query(`INSERT INTO w6_screening_options (question_id, option_text, option_value, sort_order) VALUES ($1, 'Yes', 'yes', 1) RETURNING id`, [sq2]);
  const so2b = await query(`INSERT INTO w6_screening_options (question_id, option_text, option_value, sort_order) VALUES ($1, 'No', 'no', 2) RETURNING id`, [sq2]);

  const sortedPairs = [[sq1, 'chronic'], [sq2, 'yes']].sort((a, b) => a[0].localeCompare(b[0]));
  const matchKey = sortedPairs.map(([k, v]) => `${k}=${v}`).join('&');
  const ruleRes = await query(`INSERT INTO w6_screening_rules (match_key, template_id) VALUES ($1, $2) RETURNING id`, [matchKey, tplCode]);
  const ruleId = Number(ruleRes.rows[0].id);

  const suiteFixtureId = `w6_suite_${tag}`;
  week6Fixtures.set(suiteFixtureId, {
    kind: 'suite',
    templates: [tplCode, inactiveCode, otherCode],
    screeningQuestions: [sq1, sq2],
    ruleId,
  });

  return {
    fixtureIds: [suiteFixtureId],
    template: { id: tplCode, code: tplCode, name: tplName },
    inactiveTemplateId: inactiveCode,
    screeningQuestions: [
      {
        question_id: sq1,
        question_text: 'Duration?',
        type_question: 'single_choice',
        options: [
          { id: Number(so1a.rows[0].id), option_text: '>=6w', option_value: 'chronic' },
          { id: Number(so1b.rows[0].id), option_text: '<6w', option_value: 'acute' },
        ],
      },
      {
        question_id: sq2,
        question_text: 'Recurrent?',
        type_question: 'single_choice',
        options: [
          { id: Number(so2a.rows[0].id), option_text: 'Yes', option_value: 'yes' },
          { id: Number(so2b.rows[0].id), option_text: 'No', option_value: 'no' },
        ],
      },
    ],
    recordQuestions: [
      { question_id: qText, type_question: 'text' },
      { question_id: qOpt, type_question: 'single_choice', option_id: mainOptId, question_option_id: mainOptId },
      { question_id: qJson, type_question: 'json' },
    ],
    recordAnswers: [
      { question_id: qText, answer_text: 'Sample text answer' },
      { question_id: qOpt, question_option_id: mainOptId },
      { question_id: qJson, answer_value: { severity: 2, notes: 'ok' } },
    ],
    crossTemplateQuestionId: qCross,
    crossTemplateAnswer: { question_id: qCross, answer_text: 'Cross template' },
    foreignQuestionOptionId: foreignOptId,
    classification: {
      validAnswers: [
        { question_id: sq1, option_value: 'chronic' },
        { question_id: sq2, option_value: 'yes' },
      ],
      noMatchAnswers: [
        { question_id: sq1, option_value: 'acute' },
        { question_id: sq2, option_value: 'no' },
      ],
      absentQuestionId: `w6_absent_q_${tag}`,
      absentOptionValue: `w6_absent_opt_${tag}`,
    },
    absentValues: {
      questionId: `w6_absent_q_${tag}`,
      optionValue: `w6_absent_opt_${tag}`,
      medicalRecordId: 999999,
      patientId: 999999,
      templateId: `w6_absent_tpl_${tag}`,
    },
  };
}

async function prepareWeek6MedicalRecord({ patientId, templateId, status = 'pending', assignedDoctorId = null, createdBy = null }) {
  await ensureW6Tables();
  const creator = createdBy ?? patientId;
  const rows = await query(
    `INSERT INTO w6_medical_records (patient_id, template_id, status, assigned_doctor_id, created_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [patientId, templateId, status, assignedDoctorId, creator],
  );
  const r = rows.rows[0];
  const id = Number(r.medical_record_id);
  const fixtureId = `w6_rec_${id}_${uniq()}`;
  week6Fixtures.set(fixtureId, { kind: 'record', recordId: id });
  return {
    fixtureId,
    medicalRecordId: id,
    record: {
      id,
      medical_record_id: id,
      patient_id: Number(r.patient_id),
      template_id: r.template_id,
      status: r.status,
      assigned_doctor_id: r.assigned_doctor_id ? Number(r.assigned_doctor_id) : null,
      created_by: Number(r.created_by),
    },
  };
}

async function cleanupWeek6Fixtures({ fixtureIds = [], medicalRecordIds = [], patientIds = [] }) {
  await hook({ reset: true });
  for (const rid of medicalRecordIds) {
    if (await tableExists('w6_medical_records')) {
      await deleteWhere('w6_medical_records', 'medical_record_id = $1', [rid]);
    }
  }
  for (const pid of patientIds) {
    if (await tableExists('w6_medical_records')) {
      await deleteWhere('w6_medical_records', 'patient_id = $1', [pid]);
    }
  }
  for (const fid of fixtureIds) {
    const entry = week6Fixtures.get(fid);
    if (!entry) continue;
    if (entry.kind === 'record') {
      if (await tableExists('w6_medical_records')) {
        await deleteWhere('w6_medical_records', 'medical_record_id = $1', [entry.recordId]);
      }
    } else if (entry.kind === 'suite') {
      if (await tableExists('w6_screening_rules')) {
        await query('DELETE FROM w6_screening_rules WHERE id = $1', [entry.ruleId]);
      }
      if (await tableExists('w6_screening_questions')) {
        for (const sq of entry.screeningQuestions) {
          await deleteWhere('w6_screening_questions', 'question_id = $1', [sq]);
        }
      }
      if (await tableExists('w4_templates')) {
        for (const t of entry.templates) {
          await deleteWhere('w4_templates', 'code_template = $1', [t]);
        }
      }
    }
    week6Fixtures.delete(fid);
  }
  return { cleaned: true };
}

async function prepareWeek7Fixtures({ uniquePrefix }) {
  await ensureW6Tables();
  const tag = uniq();
  const tplCode = `W7_TPL_${tag.toUpperCase()}`;
  await query(
    `INSERT INTO w4_templates (code_template, name, version, is_active) VALUES ($1, $2, '1.0', '1')`,
    [tplCode, `${uniquePrefix}_Template_${tag}`],
  );
  const sec = await query(
    `INSERT INTO w4_template_sections (code_template, title, sort_order, is_required, filled_by) VALUES ($1, 'W7 Main', 1, '1', 'patient') RETURNING section_id`,
    [tplCode],
  );
  const secId = Number(sec.rows[0].section_id);
  const qChoice = `w7_qc_${tag}`;
  const qText = `w7_qt_${tag}`;
  const qJson = `w7_qj_${tag}`;
  const qForeign = `w7_qf_${tag}`;

  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'Choice', 'single_choice', 1)`, [qChoice, secId]);
  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'Text', 'text', 2)`, [qText, secId]);
  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'JSON', 'json', 3)`, [qJson, secId]);
  await query(`INSERT INTO w4_template_questions (question_id, section_id, question_text, type_question, sort_order) VALUES ($1, $2, 'Foreign', 'single_choice', 4)`, [qForeign, secId]);

  const optChoice = await query(`INSERT INTO w4_template_options (question_id, option_text, option_value, sort_order) VALUES ($1, 'Opt A', 'a', 1) RETURNING option_id`, [qChoice]);
  const optForeign = await query(`INSERT INTO w4_template_options (question_id, option_text, option_value, sort_order) VALUES ($1, 'Opt F', 'f', 1) RETURNING option_id`, [qForeign]);

  const fid = `w7_suite_${tag}`;
  week7Fixtures.set(fid, { kind: 'suite', templateCode: tplCode });
  return {
    fixtureIds: [fid],
    template: { id: tplCode, code: tplCode },
    questions: {
      choice: { question_id: qChoice, question_option_id: Number(optChoice.rows[0].option_id) },
      text: { question_id: qText },
      json: { question_id: qJson },
      foreignOption: { question_id: qForeign, question_option_id: Number(optForeign.rows[0].option_id) },
    },
    absentQuestionId: `w7_absent_q_${tag}`,
  };
}

async function prepareWeek7MedicalRecord({ patientId, templateId, status = 'pending', assignedDoctorId = null }) {
  await ensureW6Tables();
  const rows = await query(
    `INSERT INTO w6_medical_records (patient_id, template_id, status, assigned_doctor_id, created_by)
     VALUES ($1, $2, $3, $4, $1) RETURNING medical_record_id`,
    [patientId, templateId, status, assignedDoctorId],
  );
  const id = Number(rows.rows[0].medical_record_id);
  const fixtureId = `w7_rec_${id}_${uniq()}`;
  week7Fixtures.set(fixtureId, { kind: 'record', recordId: id });
  return { fixtureId, medicalRecordId: id };
}

async function cleanupWeek7Fixtures({ fixtureIds = [] }) {
  for (const fid of fixtureIds) {
    const entry = week7Fixtures.get(fid);
    if (!entry) continue;
    if (entry.kind === 'record') {
      if (await tableExists('w6_medical_records')) {
        await deleteWhere('w6_medical_records', 'medical_record_id = $1', [entry.recordId]);
      }
    } else if (entry.kind === 'suite') {
      if (await tableExists('w6_medical_records')) {
        await deleteWhere('w6_medical_records', 'template_id = $1', [entry.templateCode]);
      }
      if (await tableExists('w4_templates')) {
        await deleteWhere('w4_templates', 'code_template = $1', [entry.templateCode]);
      }
    }
    week7Fixtures.delete(fid);
  }
  return { cleaned: true };
}

const week8Fixtures = new Map();

async function ensureW9PhotoTables() {
  await ensureW6Tables();
  await query(`CREATE TABLE IF NOT EXISTS w8_lesion_episodes (
    episode_id BIGSERIAL PRIMARY KEY,
    medical_record_id BIGINT NOT NULL REFERENCES w6_medical_records(medical_record_id) ON DELETE CASCADE,
    patient_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL, occurred_at TEXT, context_tags TEXT, context_other TEXT,
    medication_name VARCHAR(255), medication_taken_ago VARCHAR(50), medication_unit VARCHAR(50), description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w8_lesion_locations (
    lesion_location_id BIGSERIAL PRIMARY KEY,
    episode_id BIGINT NOT NULL REFERENCES w8_lesion_episodes(episode_id) ON DELETE CASCADE,
    body_part VARCHAR(100) NOT NULL, occurred_at TEXT, context_tags TEXT, context_other TEXT,
    medication_name VARCHAR(255), medication_taken_ago VARCHAR(50), medication_unit VARCHAR(50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w9_image_attachments (
    attachment_id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
    medical_record_id BIGINT REFERENCES w6_medical_records(medical_record_id) ON DELETE SET NULL,
    question_id VARCHAR(50), category VARCHAR(100), description TEXT,
    file_name VARCHAR(255) NOT NULL, file_type VARCHAR(100) NOT NULL,
    media_type VARCHAR(50) NOT NULL DEFAULT 'image', file_size INTEGER NOT NULL,
    file_url TEXT NOT NULL, file_data BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await query(`CREATE TABLE IF NOT EXISTS w9_lesion_photos (
    photo_id BIGSERIAL PRIMARY KEY,
    episode_id BIGINT NOT NULL REFERENCES w8_lesion_episodes(episode_id) ON DELETE CASCADE,
    lesion_location_id BIGINT REFERENCES w8_lesion_locations(lesion_location_id) ON DELETE CASCADE,
    attachment_id BIGINT NOT NULL REFERENCES w9_image_attachments(attachment_id) ON DELETE CASCADE,
    file_url TEXT NOT NULL, milestone VARCHAR(20) NOT NULL DEFAULT 'normal',
    itch_score INTEGER, hives_count INTEGER, annotated_url TEXT, taken_at TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
}

async function prepareWeek8LesionPhoto({ patientId, medicalRecordId, episodeId, locationId }) {
  await ensureW9PhotoTables();
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const attRes = await query(
    `INSERT INTO w9_image_attachments (user_id, medical_record_id, file_name, file_type, media_type, file_size, file_url, file_data)
     VALUES ($1, $2, 'w8_photo.png', 'image/png', 'image', $3, '', $4) RETURNING attachment_id`,
    [patientId, medicalRecordId, pngBytes.length, pngBytes],
  );
  const attachmentId = Number(attRes.rows[0].attachment_id);
  const fileUrl = `/api/image-attachments/view/${attachmentId}`;
  await query('UPDATE w9_image_attachments SET file_url = $1 WHERE attachment_id = $2', [fileUrl, attachmentId]);
  const photoRes = await query(
    `INSERT INTO w9_lesion_photos (episode_id, lesion_location_id, attachment_id, file_url, milestone)
     VALUES ($1, $2, $3, $4, 'start') RETURNING photo_id`,
    [episodeId, locationId, attachmentId, fileUrl],
  );
  const photoId = Number(photoRes.rows[0].photo_id);
  const fixtureId = `w8_photo_${photoId}_${uniq()}`;
  week8Fixtures.set(fixtureId, { photoId, attachmentId });
  return { fixtureId, photoId: String(photoId), attachmentId: String(attachmentId), fileUrl };
}

async function cleanupWeek8Fixtures({ fixtureIds = [] }) {
  for (const fid of fixtureIds) {
    const entry = week8Fixtures.get(fid);
    if (!entry) continue;
    if (await tableExists('w9_lesion_photos')) {
      await query('DELETE FROM w9_lesion_photos WHERE photo_id = $1', [entry.photoId]);
    }
    if (await tableExists('w9_image_attachments')) {
      await query('DELETE FROM w9_image_attachments WHERE attachment_id = $1', [entry.attachmentId]);
    }
    week8Fixtures.delete(fid);
  }
  return { cleaned: true };
}

const later = {
  prepareUserWithLinkedData,
  prepareBranchDependencies,
  cleanupWeek3Resources,
  restoreRolePermission,
  prepareWeek4OrganizationDependency,
  cleanupWeek4OrganizationDependencies,
  prepareWeek5TemplateUsage,
  cleanupWeek5Fixtures,
  prepareWeek6Fixtures,
  prepareWeek6MedicalRecord,
  cleanupWeek6Fixtures,
  prepareWeek7Fixtures,
  prepareWeek7MedicalRecord,
  cleanupWeek7Fixtures,
  prepareWeek8LesionPhoto,
  cleanupWeek8Fixtures,
};

module.exports = {
  assertTestDatabase,
  getRoleIds,
  promoteUser,
  deleteUser,
  deleteTestRole,
  softDeleteUser,
  setUserActive,
  getOtp,
  setOtpServiceFailure,
  advanceTestClock,
  getExpiredToken,
  prepareStaffFixture,
  cleanupTestFixtures,
  setMinioFailure,
  resetTestHooks,
  ...later,
  // dùng chung cho các phần fixture của các tuần sau
  _internal: { query, deleteWhere, tableExists, apiAsAdmin, uniq, findPerson, getPool },
};

