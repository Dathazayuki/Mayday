import type { PrismaClient } from '../src/generated/prisma/client.js';

export interface ExtendedSeedResult {
  departments: number;
  prescriptions: number;
  labRequests: number;
  notifications: number;
  uas7Scores: number;
  lesionEpisodes: number;
}

/**
 * Seed dữ liệu demo bổ sung (idempotent) cho các phần ngoài lõi bệnh án:
 * Khoa/Phòng ban, Đơn thuốc, Xét nghiệm, Thông báo, UAS7 và Đợt tổn thương da.
 * Chỉ ghi thêm khi bảng tương ứng đang trống để chạy lại nhiều lần không trùng lặp.
 */
export async function seedExtendedDemoData(
  prisma: PrismaClient,
  branchId: number,
  adminId: number | null,
): Promise<ExtendedSeedResult> {
  const result: ExtendedSeedResult = {
    departments: 0,
    prescriptions: 0,
    labRequests: 0,
    notifications: 0,
    uas7Scores: 0,
    lesionEpisodes: 0,
  };

  // 1. Khoa / Phòng ban (w4_departments)
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS w4_departments (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      description TEXT,
      branch_id BIGINT NOT NULL REFERENCES chinhanh(ma_chi_nhanh) ON DELETE RESTRICT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (branch_id, name)
    )
  `;
  const existingDepts = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM w4_departments
  `;
  if (Number(existingDepts[0]?.count ?? 0) === 0) {
    const depts = [
      { name: 'Khoa Da liễu tổng quát', description: 'Khám và điều trị các bệnh lý da liễu' },
      { name: 'Khoa Dị ứng - Miễn dịch lâm sàng', description: 'Theo dõi mề đay cấp, mạn và test kích thích' },
      { name: 'Khoa Xét nghiệm cận lâm sàng', description: 'Xét nghiệm IgE, công thức máu, CRP' },
    ];
    for (const d of depts) {
      await prisma.$executeRaw`
        INSERT INTO w4_departments (name, description, branch_id)
        VALUES (${d.name}, ${d.description}, ${BigInt(branchId)})
        ON CONFLICT (branch_id, name) DO NOTHING
      `;
      result.departments += 1;
    }
  }

  // Tìm bác sĩ và hồ sơ bệnh án đang có trong DB
  const doctors = await prisma.$queryRaw<{ ma_nguoi: bigint }[]>`
    SELECT t.ma_nguoi
    FROM taikhoan t
    JOIN vaitro v ON v.ma_vai_tro = t.ma_vai_tro
    WHERE v.ten_vai_tro = 'bac_si'
    ORDER BY t.ma_nguoi ASC
    LIMIT 1
  `;
  const doctorId = doctors[0]?.ma_nguoi ?? (adminId !== null ? BigInt(adminId) : null);

  const records = await prisma.$queryRaw<
    { ma_ho_so: bigint; ma_benh_nhan: bigint; trang_thai: string }[]
  >`
    SELECT ma_ho_so, ma_benh_nhan, trang_thai
    FROM hosobenhan
    ORDER BY ma_ho_so ASC
    LIMIT 6
  `;
  if (records.length === 0 || !doctorId) return result;

  // 2. Đơn thuốc (prescriptions + prescription_items)
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS prescriptions (
      prescription_id BIGSERIAL PRIMARY KEY,
      medical_record_id BIGINT NOT NULL UNIQUE,
      created_by BIGINT NOT NULL,
      note TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS prescription_items (
      prescription_item_id BIGSERIAL PRIMARY KEY,
      prescription_id BIGINT NOT NULL REFERENCES prescriptions(prescription_id) ON DELETE CASCADE,
      medicine_name VARCHAR(255) NOT NULL,
      dosage VARCHAR(255) NULL,
      frequency VARCHAR(255) NULL,
      duration VARCHAR(255) NULL,
      instruction TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  const existingRx = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM prescriptions
  `;
  if (Number(existingRx[0]?.count ?? 0) === 0) {
    const targetRecords = records.filter((r) => r.trang_thai === 'in_progress' || r.trang_thai === 'completed').slice(0, 2);
    for (const rec of targetRecords) {
      const inserted = await prisma.$queryRaw<{ prescription_id: bigint }[]>`
        INSERT INTO prescriptions (medical_record_id, created_by, note)
        VALUES (${rec.ma_ho_so}, ${doctorId}, 'Uống thuốc đúng giờ, tái khám sau 7 ngày')
        ON CONFLICT (medical_record_id) DO NOTHING
        RETURNING prescription_id
      `;
      const rxId = inserted[0]?.prescription_id;
      if (rxId) {
        await prisma.$executeRaw`
          INSERT INTO prescription_items (prescription_id, medicine_name, dosage, frequency, duration, instruction)
          VALUES
            (${rxId}, 'Bilastine 20mg', '20mg', '1 viên/ngày', '14 ngày', 'Uống trước ăn 1 giờ hoặc sau ăn 2 giờ'),
            (${rxId}, 'Cetirizine 10mg', '10mg', '1 viên tối khi ngứa nhiều', '7 ngày', 'Tránh lái xe nếu buồn ngủ')
        `;
        result.prescriptions += 1;
      }
    }
  }

  // 3. Xét nghiệm (lab_requests + lab_request_items + lab_results)
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS lab_requests (
      id BIGSERIAL PRIMARY KEY,
      medical_record_id BIGINT NOT NULL,
      requested_by BIGINT NOT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      note TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS lab_request_items (
      id BIGSERIAL PRIMARY KEY,
      lab_request_id BIGINT NOT NULL REFERENCES lab_requests(id) ON DELETE CASCADE,
      test_name VARCHAR(255) NOT NULL,
      description TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS lab_results (
      id BIGSERIAL PRIMARY KEY,
      lab_request_item_id BIGINT NOT NULL UNIQUE REFERENCES lab_request_items(id) ON DELETE CASCADE,
      result_value TEXT NULL,
      concluded_by BIGINT NULL,
      result_note TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  const existingLabs = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM lab_requests
  `;
  if (Number(existingLabs[0]?.count ?? 0) === 0) {
    const rec = records[0]!;
    const reqRows = await prisma.$queryRaw<{ id: bigint }[]>`
      INSERT INTO lab_requests (medical_record_id, requested_by, status, note)
      VALUES (${rec.ma_ho_so}, ${doctorId}, 'in_progress', 'Kiểm tra chỉ số viêm và dị ứng')
      RETURNING id
    `;
    const reqId = reqRows[0]!.id;
    const item1 = await prisma.$queryRaw<{ id: bigint }[]>`
      INSERT INTO lab_request_items (lab_request_id, test_name, description)
      VALUES (${reqId}, 'IgE toàn phần', 'Định lượng IgE huyết thanh')
      RETURNING id
    `;
    await prisma.$executeRaw`
      INSERT INTO lab_request_items (lab_request_id, test_name, description)
      VALUES (${reqId}, 'Công thức máu (CBC)', 'Đánh giá bạch cầu ái toan')
    `;
    await prisma.$executeRaw`
      INSERT INTO lab_results (lab_request_item_id, result_value, concluded_by, result_note)
      VALUES (${item1[0]!.id}, '215 IU/mL', ${doctorId}, 'Tăng nhẹ so với ngưỡng tham chiếu')
    `;
    result.labRequests += 1;
  }

  // 4. Thông báo (notifications)
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS notifications (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      title VARCHAR(255) NOT NULL,
      body TEXT NOT NULL,
      type VARCHAR(50) NOT NULL DEFAULT 'general',
      avatar TEXT NULL,
      reference_id VARCHAR(64) NULL,
      is_read SMALLINT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  const existingNotifs = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM notifications
  `;
  if (Number(existingNotifs[0]?.count ?? 0) === 0) {
    const targetUsers = [doctorId, ...(adminId !== null ? [BigInt(adminId)] : []), records[0]!.ma_benh_nhan];
    const uniqueUsers = [...new Set(targetUsers.map((u) => String(u)))];
    for (const uid of uniqueUsers) {
      await prisma.$executeRaw`
        INSERT INTO notifications (user_id, title, body, type, reference_id, is_read)
        VALUES
          (${BigInt(uid)}, 'Hồ sơ bệnh án mới', 'Có hồ sơ bệnh án mới chờ tiếp nhận tại phòng khám.', 'medical_record', ${String(records[0]!.ma_ho_so)}, 0),
          (${BigInt(uid)}, 'Cập nhật kết quả xét nghiệm', 'Kết quả IgE toàn phần của bệnh án đã được cập nhật.', 'lab_result', ${String(records[0]!.ma_ho_so)}, 0)
      `;
      result.notifications += 2;
    }
  }

  // 5. UAS7 (w9_uas7_scores)
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS w9_uas7_scores (
      id BIGSERIAL PRIMARY KEY,
      patient_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
      medical_record_id BIGINT NOT NULL,
      score_date VARCHAR(20) NOT NULL,
      iss7 INTEGER NOT NULL,
      hss7 INTEGER NOT NULL,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (patient_id, score_date)
    )
  `;
  const existingUas7 = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM w9_uas7_scores
  `;
  if (Number(existingUas7[0]?.count ?? 0) === 0) {
    const rec = records[0]!;
    const sampleDays = [
      { offset: -4, iss7: 2, hss7: 2, note: 'Nổi sẩn buổi tối' },
      { offset: -3, iss7: 2, hss7: 1, note: 'Đỡ ngứa hơn sau uống thuốc' },
      { offset: -2, iss7: 1, hss7: 1, note: 'Ít mảng đỏ' },
      { offset: -1, iss7: 1, hss7: 0, note: 'Ổn định' },
    ];
    for (const d of sampleDays) {
      const date = new Date(Date.now() + d.offset * 86400_000).toISOString().slice(0, 10);
      await prisma.$executeRaw`
        INSERT INTO w9_uas7_scores (patient_id, medical_record_id, score_date, iss7, hss7, note)
        VALUES (${rec.ma_benh_nhan}, ${rec.ma_ho_so}, ${date}, ${d.iss7}, ${d.hss7}, ${d.note})
        ON CONFLICT (patient_id, score_date) DO NOTHING
      `;
      result.uas7Scores += 1;
    }
  }

  // 6. Đợt tổn thương & vị trí (w8_lesion_episodes, w8_lesion_locations)
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS w8_lesion_episodes (
      episode_id BIGSERIAL PRIMARY KEY,
      medical_record_id BIGINT NOT NULL,
      patient_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      occurred_at TEXT,
      context_tags TEXT,
      context_other TEXT,
      medication_name VARCHAR(255),
      medication_taken_ago VARCHAR(50),
      medication_unit VARCHAR(50),
      description TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `;
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS w8_lesion_locations (
      lesion_location_id BIGSERIAL PRIMARY KEY,
      episode_id BIGINT NOT NULL REFERENCES w8_lesion_episodes(episode_id) ON DELETE CASCADE,
      body_part VARCHAR(100) NOT NULL,
      occurred_at TEXT,
      context_tags TEXT,
      context_other TEXT,
      medication_name VARCHAR(255),
      medication_taken_ago VARCHAR(50),
      medication_unit VARCHAR(50),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `;
  const existingEpisodes = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM w8_lesion_episodes
  `;
  if (Number(existingEpisodes[0]?.count ?? 0) === 0) {
    const rec = records[0]!;
    const epRows = await prisma.$queryRaw<{ episode_id: bigint }[]>`
      INSERT INTO w8_lesion_episodes (
        medical_record_id, patient_id, name, occurred_at, context_tags,
        medication_name, medication_taken_ago, medication_unit, description
      ) VALUES (
        ${rec.ma_ho_so}, ${rec.ma_benh_nhan}, 'Đợt nổi sẩn sau ăn hải sản',
        ${new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 19).replace('T', ' ')},
        '["Sau ăn","Thời tiết thay đổi"]',
        'Cetirizine 10mg', '2', 'hour',
        'Sẩn phù rải rác vùng cẳng tay và đùi, ngứa mức trung bình'
      )
      RETURNING episode_id
    `;
    const epId = epRows[0]!.episode_id;
    await prisma.$executeRaw`
      INSERT INTO w8_lesion_locations (episode_id, body_part, occurred_at)
      VALUES
        (${epId}, 'Cẳng tay phải', ${new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 19).replace('T', ' ')}),
        (${epId}, 'Đùi trái', ${new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 19).replace('T', ' ')})
    `;
    result.lesionEpisodes += 1;
  }

  return result;
}
