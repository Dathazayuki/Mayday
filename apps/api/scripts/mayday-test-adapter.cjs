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
  if (depth > 4) return;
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

async function deleteRecordById(recordId) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM anhchuptonthuong WHERE ma_dot_ton_thuong_da IN (SELECT ma_dot_ton_thuong_da FROM dottonthuongda WHERE ma_ho_so_man = $1) OR ma_tep_dinh_kem IN (SELECT ma_tep_dinh_kem FROM tepdinhkem WHERE ma_ho_so = $1)`, [recordId]);
    await client.query(`DELETE FROM vitritonthuong WHERE ma_dot_ton_thuong_da IN (SELECT ma_dot_ton_thuong_da FROM dottonthuongda WHERE ma_ho_so_man = $1)`, [recordId]);
    await client.query(`DELETE FROM dottonthuongda WHERE ma_ho_so_man = $1`, [recordId]);
    await client.query(`DELETE FROM tepdinhkem WHERE ma_ho_so = $1`, [recordId]);
    await client.query(`DELETE FROM nhatkyuashangngay WHERE ma_ho_so_man = $1`, [recordId]);
    await client.query(`DELETE FROM cautraloiluachon WHERE ma_cau_tra_loi IN (SELECT ma_cau_tra_loi FROM cautraloi WHERE ma_phieu IN (SELECT ma_phieu FROM phieutraloi WHERE ma_ho_so = $1))`, [recordId]);
    await client.query(`DELETE FROM cautraloi WHERE ma_phieu IN (SELECT ma_phieu FROM phieutraloi WHERE ma_ho_so = $1)`, [recordId]);
    await client.query(`DELETE FROM phieutraloi WHERE ma_ho_so = $1`, [recordId]);
    await client.query(`DELETE FROM chitietchidinhcanlamsang WHERE ma_chi_dinh IN (SELECT ma_chi_dinh FROM chidinhcanlamsang WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1))`, [recordId]);
    await client.query(`DELETE FROM chidinhcanlamsang WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1)`, [recordId]);
    await client.query(`DELETE FROM ketquacanlamsangcap WHERE ma_ket_qua_can_lam_sang IN (SELECT ma_ket_qua_can_lam_sang FROM ketquacanlamsang WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1))`, [recordId]);
    await client.query(`DELETE FROM ketquacanlamsangman WHERE ma_ket_qua_can_lam_sang IN (SELECT ma_ket_qua_can_lam_sang FROM ketquacanlamsang WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1))`, [recordId]);
    await client.query(`DELETE FROM ketquacanlamsang WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1)`, [recordId]);
    await client.query(`DELETE FROM chitietdonthuoc WHERE ma_don_thuoc IN (SELECT ma_don_thuoc FROM donthuoc WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1))`, [recordId]);
    await client.query(`DELETE FROM donthuoc WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1)`, [recordId]);
    await client.query(`DELETE FROM phienkhamcap WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1)`, [recordId]);
    await client.query(`DELETE FROM phienkhamman WHERE ma_phien_kham IN (SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = $1)`, [recordId]);
    await client.query(`DELETE FROM phienkham WHERE ma_ho_so = $1`, [recordId]);
    await client.query(`DELETE FROM benhanmaydaycap WHERE ma_ho_so = $1`, [recordId]);
    await client.query(`DELETE FROM benhanmaydayman WHERE ma_ho_so = $1`, [recordId]);
    await client.query(`DELETE FROM hosobenhan WHERE ma_ho_so = $1`, [recordId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function deleteUser({ phone }) {
  const person = await findPerson(phone);
  const userIds = [];
  if (person) {
    userIds.push(person.ma_nguoi);
  } else {
    const { rows } = await query('SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai = $1', [phone]);
    for (const row of rows) userIds.push(row.ma_nguoi);
  }
  for (const uid of userIds) {
    const recs = await query(
      `SELECT DISTINCT ma_ho_so FROM hosobenhan WHERE ma_benh_nhan = $1
       UNION
       SELECT DISTINCT ma_ho_so FROM phienkham WHERE ma_bac_si = $1`,
      [uid],
    );
    for (const r of recs.rows) await deleteRecordById(r.ma_ho_so);
    await query(`DELETE FROM anhchuptonthuong WHERE ma_dot_ton_thuong_da IN (SELECT ma_dot_ton_thuong_da FROM dottonthuongda WHERE ma_benh_nhan = $1)`, [uid]);
    await query(`DELETE FROM vitritonthuong WHERE ma_dot_ton_thuong_da IN (SELECT ma_dot_ton_thuong_da FROM dottonthuongda WHERE ma_benh_nhan = $1)`, [uid]);
    await query(`DELETE FROM dottonthuongda WHERE ma_benh_nhan = $1`, [uid]);
    await query(`DELETE FROM nhatkyuashangngay WHERE ma_benh_nhan = $1`, [uid]);
    await deleteWhere('nguoi', 'ma_nguoi = $1', [uid]);
  }
  return { deleted: userIds.length > 0 };
}

async function deleteTestRole({ name }) {
  await deleteWhere('vaitro', 'ten_vai_tro = $1', [name]);
  return { deleted: true };
}

async function softDeleteUser({ phone }) {
  const person = await findPerson(phone);
  if (!person) throw new Error(`Account ${phone} not found.`);
  await query('UPDATE taikhoan SET trang_thai_hoat_dong = FALSE WHERE ma_tai_khoan = $1', [person.ma_tai_khoan]);
  await hook({ softDeleteUserId: Number(person.ma_nguoi) });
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
  for (const id of staffFixtures.rooms) await deleteWhere('phongkham', 'ma_phong_kham = $1', [id]);
  for (const id of staffFixtures.departments) await deleteWhere('khoaphong', 'ma_khoa_phong = $1', [id]);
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
  for (const id of week3Deps.departments) await deleteWhere('khoaphong', 'ma_khoa_phong = $1', [id]);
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
      const rm = await query('SELECT ma_khoa_phong, ma_chi_nhanh FROM phongkham WHERE ma_phong_kham = $1', [roomId]);
      deptId = rm.rows[0]?.ma_khoa_phong ? Number(rm.rows[0].ma_khoa_phong) : null;
      branchId = rm.rows[0]?.ma_chi_nhanh ? Number(rm.rows[0].ma_chi_nhanh) : undefined;
    }
    if (!branchId && deptId) {
      const dp = await query('SELECT ma_chi_nhanh FROM khoaphong WHERE ma_khoa_phong = $1', [deptId]);
      branchId = dp.rows[0]?.ma_chi_nhanh ? Number(dp.rows[0].ma_chi_nhanh) : Number(await defaultBranchId());
    } else if (!branchId) {
      branchId = Number(await defaultBranchId());
    }
    const st = await apiAsAdmin('POST', '/api/auth/create-staff', {
      full_name: `W4 Staff ${uniq()}`,
      phone,
      password: 'Password123',
      role_id: r.doctor,
      branch_id: branchId,
      ...(deptId ? { department_id: deptId } : {}),
      ...(roomId ? { room_id: roomId } : {}),
    });
    const staffId = st?.data?.user_id;
    week4Fixtures.set(fixtureId, { kind, phone, staffId });
    return { fixtureId, staffId };
  }
  if (kind === 'template_tree') {
    const tag = uniq();
    const tplRes = await query(
      `SELECT ma_mau FROM maubieu WHERE ma_code = $1 ORDER BY phien_ban DESC LIMIT 1`,
      [codeTemplate],
    );
    const maMau = tplRes.rows[0]?.ma_mau;
    if (!maMau) throw new Error(`Template ${codeTemplate} not found in maubieu.`);
    const s2 = await query(
      `INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) VALUES ($1, $2, 2) RETURNING ma_phan`,
      [maMau, `W4 Section B ${tag}`],
    );
    const s1 = await query(
      `INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) VALUES ($1, $2, 1) RETURNING ma_phan`,
      [maMau, `W4 Section A ${tag}`],
    );
    const sectionId1 = Number(s1.rows[0].ma_phan);
    const sectionId2 = Number(s2.rows[0].ma_phan);
    const qId = `W4Q_${tag.toUpperCase()}`;
    const qRes = await query(
      `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
       VALUES ($1, $2, $3, $4, 'CHON_MOT', TRUE, 1) RETURNING ma_cau_hoi`,
      [maMau, sectionId1, qId, `W4 Question ${tag}`],
    );
    const maCauHoi = qRes.rows[0].ma_cau_hoi;
    await query(
      `INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
       VALUES ($1, 'CHON_MOT', 'YES', 'Yes', 1)`,
      [maCauHoi],
    );
    week4Fixtures.set(fixtureId, { kind, codeTemplate, sectionIds: [sectionId1, sectionId2], questionId: qId });
    return { fixtureId, sectionIds: [sectionId1, sectionId2], questionIds: [qId] };
  }
  if (kind === 'template_in_use') {
    await hook({ lockedTemplateCode: codeTemplate });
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
      for (const sid of entry.sectionIds || []) {
        await deleteWhere('phanmau', 'ma_phan = $1', [sid]);
      }
    } else if (entry.kind === 'template_in_use') {
      if (entry.codeTemplate) {
        await hook({ unlockedTemplateCode: entry.codeTemplate });
      }
    }
    week4Fixtures.delete(id);
  }
  return { cleaned: true };
}

async function prepareWeek5TemplateUsage({ codeTemplate }) {
  const fixtureId = `w5_use_${uniq()}`;
  await hook({ lockedTemplateCode: codeTemplate });
  week5Fixtures.set(fixtureId, { codeTemplate });
  return { fixtureIds: [fixtureId] };
}

async function cleanupWeek5Fixtures({ fixtureIds = [] }) {
  for (const id of fixtureIds) {
    const entry = week5Fixtures.get(id);
    if (!entry) continue;
    if (entry.codeTemplate) {
      await hook({ unlockedTemplateCode: entry.codeTemplate });
    }
    week5Fixtures.delete(id);
  }
  return { cleaned: true };
}

const week6Fixtures = new Map();
const week7Fixtures = new Map();

async function ensureLoaiMau() {
  await query(
    `INSERT INTO danhmucloaimau (ma_loai_mau, ten_loai, mo_ta)
     VALUES ('MAU_KHAM', 'Mẫu bệnh án chuẩn', 'Mẫu phiếu khám')
     ON CONFLICT (ma_loai_mau) DO NOTHING`,
  );
  await query(
    `INSERT INTO danhmucloaimau (ma_loai_mau, ten_loai, mo_ta)
     VALUES ('PHAN_LOAI', 'Mẫu phân loại', 'Bộ câu hỏi phân loại bệnh án')
     ON CONFLICT (ma_loai_mau) DO NOTHING`,
  );
}

async function insert1512Record({ patientId, templateId, status = 'pending', assignedDoctorId = null, createdBy = null }) {
  const creator = createdBy ?? patientId;
  const isChronic = /MAN|CHRONIC/i.test(String(templateId || ''));
  const recordType = isChronic ? 'MAN' : 'CAP';
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(`INSERT INTO benhnhan (ma_benh_nhan) VALUES ($1) ON CONFLICT DO NOTHING`, [patientId]);
    const recRes = await client.query(
      `INSERT INTO hosobenhan (ma_benh_nhan, loai_benh_an, trang_thai, thoi_diem_kham_lan_dau)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       RETURNING ma_ho_so, ma_benh_nhan, loai_benh_an, trang_thai, thoi_diem_kham_lan_dau`,
      [patientId, recordType, status],
    );
    const r = recRes.rows[0];
    const recordId = Number(r.ma_ho_so);
    if (recordType === 'CAP') {
      await client.query(`INSERT INTO benhanmaydaycap (ma_ho_so) VALUES ($1) ON CONFLICT DO NOTHING`, [recordId]);
    } else {
      await client.query(`INSERT INTO benhanmaydayman (ma_ho_so) VALUES ($1) ON CONFLICT DO NOTHING`, [recordId]);
    }
    if (templateId) {
      const tplRes = await client.query(
        `SELECT ma_mau, loai_mau FROM maubieu WHERE ma_code = $1 ORDER BY phien_ban DESC LIMIT 1`,
        [templateId],
      );
      if (tplRes.rows[0]) {
        await client.query(
          `INSERT INTO phieutraloi (ma_mau, loai_mau, ma_benh_nhan, ma_ho_so, ma_nguoi_tra_loi, trang_thai)
           VALUES ($1, $2, $3, $4, $5, 'DANG_TRA_LOI')`,
          [tplRes.rows[0].ma_mau, tplRes.rows[0].loai_mau, patientId, recordId, creator],
        );
      }
    }
    if (assignedDoctorId !== null && assignedDoctorId !== undefined) {
      const vRes = await client.query(
        `INSERT INTO phienkham (ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu)
         VALUES ($1, $2, $3, CURRENT_DATE, 1) RETURNING ma_phien_kham`,
        [recordId, assignedDoctorId, recordType],
      );
      const visitId = Number(vRes.rows[0].ma_phien_kham);
      if (recordType === 'CAP') {
        await client.query(`INSERT INTO phienkhamcap (ma_phien_kham) VALUES ($1) ON CONFLICT DO NOTHING`, [visitId]);
      } else {
        await client.query(`INSERT INTO phienkhamman (ma_phien_kham) VALUES ($1) ON CONFLICT DO NOTHING`, [visitId]);
      }
    }
    await client.query('COMMIT');
    return {
      id: recordId,
      medical_record_id: recordId,
      patient_id: Number(r.ma_benh_nhan),
      template_id: templateId,
      status: r.trang_thai,
      assigned_doctor_id: assignedDoctorId !== null && assignedDoctorId !== undefined ? Number(assignedDoctorId) : null,
      created_by: Number(creator),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function prepareWeek6Fixtures({ uniquePrefix }) {
  await ensureLoaiMau();
  const tag = uniq();
  const utag = tag.toUpperCase();
  const tplCode = `W6_TPL_${utag}`;
  const tplName = `${uniquePrefix}_Template_${tag}`;
  const inactiveCode = `W6_INACT_${utag}`;
  const otherCode = `W6_OTHER_${utag}`;
  const screenCode = `W6_SCR_${utag}`;

  const tplRow = await query(
    `INSERT INTO maubieu (ma_code, phien_ban, loai_mau, ten_mau, trang_thai)
     VALUES ($1, 1, 'MAU_KHAM', $2, 'NHAP') RETURNING ma_mau`,
    [tplCode, tplName],
  );
  const inactRow = await query(
    `INSERT INTO maubieu (ma_code, phien_ban, loai_mau, ten_mau, trang_thai)
     VALUES ($1, 1, 'MAU_KHAM', $2, 'NGUNG_DUNG') RETURNING ma_mau`,
    [inactiveCode, `${uniquePrefix}_Inactive`],
  );
  const otherRow = await query(
    `INSERT INTO maubieu (ma_code, phien_ban, loai_mau, ten_mau, trang_thai)
     VALUES ($1, 1, 'MAU_KHAM', $2, 'NHAP') RETURNING ma_mau`,
    [otherCode, `${uniquePrefix}_Other`],
  );
  const maMauMain = Number(tplRow.rows[0].ma_mau);
  const maMauInact = Number(inactRow.rows[0].ma_mau);
  const maMauOther = Number(otherRow.rows[0].ma_mau);

  const sMain = await query(
    `INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) VALUES ($1, 'Main', 1) RETURNING ma_phan`,
    [maMauMain],
  );
  const sOther = await query(
    `INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) VALUES ($1, 'Other', 1) RETURNING ma_phan`,
    [maMauOther],
  );
  const mainSecId = Number(sMain.rows[0].ma_phan);
  const otherSecId = Number(sOther.rows[0].ma_phan);

  const qText = `W6_QT_${utag}`;
  const qOpt = `W6_QO_${utag}`;
  const qJson = `W6_QJ_${utag}`;
  const qCross = `W6_QC_${utag}`;
  const qForeign = `W6_QF_${utag}`;

  await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Text Q', 'CHU', FALSE, 1)`,
    [maMauMain, mainSecId, qText],
  );
  const qOptRow = await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Choice Q', 'CHON_MOT', FALSE, 2) RETURNING ma_cau_hoi`,
    [maMauMain, mainSecId, qOpt],
  );
  await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'JSON Q', 'CHU', FALSE, 3)`,
    [maMauMain, mainSecId, qJson],
  );
  const qForeignRow = await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Foreign Q', 'CHON_MOT', FALSE, 4) RETURNING ma_cau_hoi`,
    [maMauMain, mainSecId, qForeign],
  );
  await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Cross Q', 'CHU', FALSE, 1)`,
    [maMauOther, otherSecId, qCross],
  );

  const optMain = await query(
    `INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1, 'CHON_MOT', 'YES', 'Yes', 1) RETURNING ma_lua_chon`,
    [qOptRow.rows[0].ma_cau_hoi],
  );
  const optForeign = await query(
    `INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1, 'CHON_MOT', 'FOREIGN', 'Foreign', 1) RETURNING ma_lua_chon`,
    [qForeignRow.rows[0].ma_cau_hoi],
  );
  const mainOptId = Number(optMain.rows[0].ma_lua_chon);
  const foreignOptId = Number(optForeign.rows[0].ma_lua_chon);

  // Archive any currently active PHAN_LOAI template so our fixture PHAN_LOAI is active
  const prevScreen = await query(
    `UPDATE maubieu SET trang_thai = 'NGUNG_DUNG'
     WHERE loai_mau = 'PHAN_LOAI' AND trang_thai = 'DANG_DUNG'
     RETURNING ma_mau`,
  );
  const prevScreenIds = prevScreen.rows.map((r) => Number(r.ma_mau));

  const screenRow = await query(
    `INSERT INTO maubieu (ma_code, phien_ban, loai_mau, ten_mau, trang_thai)
     VALUES ($1, 1, 'PHAN_LOAI', 'W6 Screening', 'NHAP') RETURNING ma_mau`,
    [screenCode],
  );
  const maMauScreen = Number(screenRow.rows[0].ma_mau);
  const sScreen = await query(
    `INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) VALUES ($1, 'Screening', 1) RETURNING ma_phan`,
    [maMauScreen],
  );
  const screenSecId = Number(sScreen.rows[0].ma_phan);

  const sq1 = `W6_SQ1_${utag}`;
  const sq2 = `W6_SQ2_${utag}`;
  const sq1Row = await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Duration?', 'CHON_MOT', TRUE, 1) RETURNING ma_cau_hoi`,
    [maMauScreen, screenSecId, sq1],
  );
  const sq2Row = await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Recurrent?', 'CHON_MOT', TRUE, 2) RETURNING ma_cau_hoi`,
    [maMauScreen, screenSecId, sq2],
  );

  const so1a = await query(`INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1, 'CHON_MOT', 'CHRONIC', '>=6w', 1) RETURNING ma_lua_chon`, [sq1Row.rows[0].ma_cau_hoi]);
  const so1b = await query(`INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1, 'CHON_MOT', 'ACUTE', '<6w', 2) RETURNING ma_lua_chon`, [sq1Row.rows[0].ma_cau_hoi]);
  const so2a = await query(`INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1, 'CHON_MOT', 'YES', 'Yes', 1) RETURNING ma_lua_chon`, [sq2Row.rows[0].ma_cau_hoi]);
  const so2b = await query(`INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1, 'CHON_MOT', 'NO', 'No', 2) RETURNING ma_lua_chon`, [sq2Row.rows[0].ma_cau_hoi]);

  await query(`UPDATE maubieu SET trang_thai = 'DANG_DUNG' WHERE ma_mau IN ($1, $2)`, [maMauMain, maMauScreen]);

  const sortedPairs = [[sq1, 'CHRONIC'], [sq2, 'YES']].sort((a, b) => a[0].localeCompare(b[0]));
  const matchKey = sortedPairs.map(([k, v]) => `${k}=${v}`).join('&');
  await hook({ screeningRule: { matchKey, templateId: tplCode, templateName: tplName } });

  const suiteFixtureId = `w6_suite_${tag}`;
  week6Fixtures.set(suiteFixtureId, {
    kind: 'suite',
    maMauIds: [maMauScreen, maMauMain, maMauInact, maMauOther],
    prevScreenIds,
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
          { id: Number(so1a.rows[0].ma_lua_chon), option_text: '>=6w', option_value: 'CHRONIC' },
          { id: Number(so1b.rows[0].ma_lua_chon), option_text: '<6w', option_value: 'ACUTE' },
        ],
      },
      {
        question_id: sq2,
        question_text: 'Recurrent?',
        type_question: 'single_choice',
        options: [
          { id: Number(so2a.rows[0].ma_lua_chon), option_text: 'Yes', option_value: 'YES' },
          { id: Number(so2b.rows[0].ma_lua_chon), option_text: 'No', option_value: 'NO' },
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
        { question_id: sq1, option_value: 'CHRONIC' },
        { question_id: sq2, option_value: 'YES' },
      ],
      noMatchAnswers: [
        { question_id: sq1, option_value: 'ACUTE' },
        { question_id: sq2, option_value: 'NO' },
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
  const record = await insert1512Record({ patientId, templateId, status, assignedDoctorId, createdBy });
  const id = record.id;
  const fixtureId = `w6_rec_${id}_${uniq()}`;
  week6Fixtures.set(fixtureId, { kind: 'record', recordId: id });
  return { fixtureId, medicalRecordId: id, record };
}

async function cleanupWeek6Fixtures({ fixtureIds = [], medicalRecordIds = [], patientIds = [] }) {
  await hook({ reset: true });
  for (const rid of medicalRecordIds) {
    await deleteRecordById(rid);
  }
  for (const pid of patientIds) {
    const recs = await query('SELECT ma_ho_so FROM hosobenhan WHERE ma_benh_nhan = $1', [pid]);
    for (const r of recs.rows) await deleteRecordById(r.ma_ho_so);
  }
  for (const fid of fixtureIds) {
    const entry = week6Fixtures.get(fid);
    if (!entry) continue;
    if (entry.kind === 'record') {
      await deleteRecordById(entry.recordId);
    } else if (entry.kind === 'suite') {
      for (const maMau of entry.maMauIds || []) {
        await query(`UPDATE maubieu SET trang_thai = 'NGUNG_DUNG' WHERE ma_mau = $1 AND trang_thai = 'DANG_DUNG'`, [maMau]);
      }
      for (const prevId of entry.prevScreenIds || []) {
        await query(`UPDATE maubieu SET trang_thai = 'DANG_DUNG' WHERE ma_mau = $1`, [prevId]);
      }
    }
    week6Fixtures.delete(fid);
  }
  return { cleaned: true };
}

async function prepareWeek7Fixtures({ uniquePrefix }) {
  await ensureLoaiMau();
  const tag = uniq();
  const tplCode = `W7_TPL_${tag.toUpperCase()}`;
  const tplRow = await query(
    `INSERT INTO maubieu (ma_code, phien_ban, loai_mau, ten_mau, trang_thai)
     VALUES ($1, 1, 'MAU_KHAM', $2, 'NHAP') RETURNING ma_mau`,
    [tplCode, `${uniquePrefix}_Template_${tag}`],
  );
  const maMau = Number(tplRow.rows[0].ma_mau);
  const sec = await query(
    `INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) VALUES ($1, 'W7 Main', 1) RETURNING ma_phan`,
    [maMau],
  );
  const secId = Number(sec.rows[0].ma_phan);
  const utag = tag.toUpperCase();
  const qChoice = `W7_QC_${utag}`;
  const qText = `W7_QT_${utag}`;
  const qJson = `W7_QJ_${utag}`;
  const qForeign = `W7_QF_${utag}`;

  const qChoiceRow = await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Choice', 'CHON_MOT', FALSE, 1) RETURNING ma_cau_hoi`,
    [maMau, secId, qChoice],
  );
  await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Text', 'CHU', FALSE, 2)`,
    [maMau, secId, qText],
  );
  await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'JSON', 'CHU', FALSE, 3)`,
    [maMau, secId, qJson],
  );
  const qForeignRow = await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'Foreign', 'CHON_MOT', FALSE, 4) RETURNING ma_cau_hoi`,
    [maMau, secId, qForeign],
  );

  const optChoice = await query(
    `INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1, 'CHON_MOT', 'OPT_A', 'Opt A', 1) RETURNING ma_lua_chon`,
    [qChoiceRow.rows[0].ma_cau_hoi],
  );
  const optForeign = await query(
    `INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1, 'CHON_MOT', 'OPT_F', 'Opt F', 1) RETURNING ma_lua_chon`,
    [qForeignRow.rows[0].ma_cau_hoi],
  );
  await query(`UPDATE maubieu SET trang_thai = 'DANG_DUNG' WHERE ma_mau = $1`, [maMau]);

  const fid = `w7_suite_${tag}`;
  week7Fixtures.set(fid, { kind: 'suite', maMau });
  return {
    fixtureIds: [fid],
    template: { id: tplCode, code: tplCode },
    questions: {
      choice: { question_id: qChoice, question_option_id: Number(optChoice.rows[0].ma_lua_chon) },
      text: { question_id: qText },
      json: { question_id: qJson },
      foreignOption: { question_id: qForeign, question_option_id: Number(optForeign.rows[0].ma_lua_chon) },
    },
    absentQuestionId: `w7_absent_q_${tag}`,
  };
}

async function prepareWeek7MedicalRecord({ patientId, templateId, status = 'pending', assignedDoctorId = null }) {
  const record = await insert1512Record({ patientId, templateId, status, assignedDoctorId });
  const id = record.id;
  const fixtureId = `w7_rec_${id}_${uniq()}`;
  week7Fixtures.set(fixtureId, { kind: 'record', recordId: id });
  return { fixtureId, medicalRecordId: id };
}

async function cleanupWeek7Fixtures({ fixtureIds = [] }) {
  for (const fid of fixtureIds) {
    const entry = week7Fixtures.get(fid);
    if (!entry) continue;
    if (entry.kind === 'record') {
      await deleteRecordById(entry.recordId);
    } else if (entry.kind === 'suite') {
      await query(`UPDATE maubieu SET trang_thai = 'NGUNG_DUNG' WHERE ma_mau = $1`, [entry.maMau]);
    }
    week7Fixtures.delete(fid);
  }
  return { cleaned: true };
}

const week8Fixtures = new Map();

async function prepareWeek8LesionPhoto({ patientId, medicalRecordId, episodeId, locationId }) {
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const uploadsDir = path.resolve(__dirname, '..', 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const storedName = `w8_${uniq()}.png`;
  fs.writeFileSync(path.join(uploadsDir, storedName), pngBytes);
  const storagePath = `uploads/${storedName}`;
  const accRes = await query(
    `SELECT ma_tai_khoan FROM taikhoan WHERE ma_nguoi = $1 ORDER BY ma_tai_khoan ASC LIMIT 1`,
    [patientId],
  );
  const accountId = accRes.rows[0]?.ma_tai_khoan ?? null;
  const attRes = await query(
    `INSERT INTO tepdinhkem (
       ma_ho_so, ma_tai_khoan, ten_tep_goc, duong_dan_luu_tru, duong_dan_url,
       dinh_dang_tep, loai_phuong_tien, dung_luong_byte
     ) VALUES ($1, $2, 'w8_photo.png', $3, '', 'image/png', 'image', $4)
     RETURNING ma_tep_dinh_kem`,
    [medicalRecordId, accountId, storagePath, pngBytes.length],
  );
  const attachmentId = Number(attRes.rows[0].ma_tep_dinh_kem);
  const fileUrl = `/api/v1/image-attachments/view/${attachmentId}`;
  await query('UPDATE tepdinhkem SET duong_dan_url = $1 WHERE ma_tep_dinh_kem = $2', [fileUrl, attachmentId]);
  const photoRes = await query(
    `INSERT INTO anhchuptonthuong (
       ma_tep_dinh_kem, ma_dot_ton_thuong_da, ma_vi_tri_ton_thuong, thoi_diem_chup, moc_tien_trien, url_anh
     ) VALUES ($1, $2, $3, CURRENT_TIMESTAMP, 'KHOI_PHAT', $4)
     RETURNING ma_anh`,
    [attachmentId, episodeId, locationId, fileUrl],
  );
  const photoId = Number(photoRes.rows[0].ma_anh);
  const fixtureId = `w8_photo_${photoId}_${uniq()}`;
  week8Fixtures.set(fixtureId, { photoId, attachmentId, storagePath });
  return { fixtureId, photoId: String(photoId), attachmentId: String(attachmentId), fileUrl };
}

async function cleanupWeek8Fixtures({ fixtureIds = [] }) {
  for (const fid of fixtureIds) {
    const entry = week8Fixtures.get(fid);
    if (!entry) continue;
    await query('DELETE FROM anhchuptonthuong WHERE ma_anh = $1', [entry.photoId]);
    await query('DELETE FROM tepdinhkem WHERE ma_tep_dinh_kem = $1', [entry.attachmentId]);
    if (entry.storagePath) {
      const fullPath = path.resolve(__dirname, '..', entry.storagePath);
      if (fs.existsSync(fullPath)) {
        try { fs.unlinkSync(fullPath); } catch {}
      }
    }
    week8Fixtures.delete(fid);
  }
  return { cleaned: true };
}

const week10Fixtures = new Map();

async function prepareWeek10Fixtures({ uniquePrefix }) {
  await ensureLoaiMau();
  const tag = uniq();
  const tplCode = `W10_TPL_${tag.toUpperCase()}`;
  const tplRow = await query(
    `INSERT INTO maubieu (ma_code, phien_ban, loai_mau, ten_mau, trang_thai)
     VALUES ($1, 1, 'MAU_KHAM', $2, 'NHAP') RETURNING ma_mau`,
    [tplCode, `${uniquePrefix}_Template_${tag}`],
  );
  const maMau = Number(tplRow.rows[0].ma_mau);
  const sec = await query(
    `INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) VALUES ($1, 'W10 Main', 1) RETURNING ma_phan`,
    [maMau],
  );
  const secId = Number(sec.rows[0].ma_phan);
  await query(
    `INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
     VALUES ($1, $2, $3, 'W10 Q', 'CHU', FALSE, 1)`,
    [maMau, secId, `W10_Q_${tag.toUpperCase()}`],
  );
  await query(`UPDATE maubieu SET trang_thai = 'DANG_DUNG' WHERE ma_mau = $1`, [maMau]);
  const suiteFixtureId = `w10_suite_${tag}`;
  week10Fixtures.set(suiteFixtureId, { kind: 'suite', maMau });
  return { fixtureIds: [suiteFixtureId], templateId: tplCode };
}

async function prepareWeek10MedicalRecord({
  patientId,
  templateId,
  status = 'in_progress',
  assignedDoctorId = null,
}) {
  const { id, record } = await insert1512Record({
    patientId,
    templateId,
    status,
    assignedDoctorId,
  });
  const fixtureId = `w10_rec_${id}_${uniq()}`;
  week10Fixtures.set(fixtureId, { kind: 'record', recordId: id });
  return { fixtureId, medicalRecordId: id, record };
}

async function prepareWeek10LabResult({
  labRequestItemId,
  resultValue = '12',
  resultNote = null,
}) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT i.ma_chi_tiet, i.ma_chi_dinh, i.ma_can_lam_sang, i.ma_ket_qua_can_lam_sang,
              cd.ma_phien_kham, pk.loai_benh_an
       FROM chitietchidinhcanlamsang i
       JOIN chidinhcanlamsang cd ON cd.ma_chi_dinh = i.ma_chi_dinh
       JOIN phienkham pk ON pk.ma_phien_kham = cd.ma_phien_kham
       WHERE i.ma_chi_tiet = $1
       LIMIT 1`,
      [labRequestItemId],
    );
    const row = found.rows[0];
    if (!row) {
      await client.query('ROLLBACK');
      return { fixtureId: `w10_lr_missing_${uniq()}` };
    }
    let kqId = row.ma_ket_qua_can_lam_sang;
    if (kqId) {
      await client.query(
        `UPDATE ketquacanlamsang
         SET xet_nghiem_khac = $1, can_lam_sang_khac_ghi_chu = $2, thoi_diem_cap_nhat = clock_timestamp()
         WHERE ma_ket_qua_can_lam_sang = $3`,
        [String(resultValue), resultNote, kqId],
      );
    } else {
      const visitType = row.loai_benh_an === 'CAP' ? 'CAP' : 'MAN';
      const ins = await client.query(
        `INSERT INTO ketquacanlamsang (
           ma_phien_kham, loai_ket_qua_can_lam_sang, xet_nghiem_khac, can_lam_sang_khac_ghi_chu, thoi_diem_thuc_hien
         ) VALUES ($1, $2, $3, $4, clock_timestamp())
         RETURNING ma_ket_qua_can_lam_sang`,
        [row.ma_phien_kham, visitType, String(resultValue), resultNote],
      );
      kqId = ins.rows[0].ma_ket_qua_can_lam_sang;
      if (visitType === 'CAP') {
        await client.query(`INSERT INTO ketquacanlamsangcap (ma_ket_qua_can_lam_sang) VALUES ($1)`, [kqId]);
      } else {
        await client.query(`INSERT INTO ketquacanlamsangman (ma_ket_qua_can_lam_sang) VALUES ($1)`, [kqId]);
      }
      await client.query(
        `SELECT fn_ghi_ket_qua_chi_dinh($1::bigint, $2::bigint, ARRAY[$3]::text[])`,
        [row.ma_chi_dinh, kqId, row.ma_can_lam_sang],
      );
    }
    await client.query('COMMIT');
    const fixtureId = `w10_lr_${kqId}_${uniq()}`;
    week10Fixtures.set(fixtureId, { kind: 'lab_result', kqId: Number(kqId) });
    return { fixtureId, labResultId: Number(kqId) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function cleanupWeek10Fixtures({ fixtureIds = [] }) {
  for (const fid of fixtureIds) {
    const entry = week10Fixtures.get(fid);
    if (!entry) continue;
    if (entry.kind === 'record') {
      await deleteRecordById(entry.recordId);
    } else if (entry.kind === 'suite') {
      await query(
        `UPDATE maubieu SET trang_thai = 'NGUNG_DUNG' WHERE ma_mau = $1 AND trang_thai = 'DANG_DUNG'`,
        [entry.maMau],
      );
    }
    week10Fixtures.delete(fid);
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
  prepareWeek10Fixtures,
  prepareWeek10MedicalRecord,
  prepareWeek10LabResult,
  cleanupWeek10Fixtures,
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

