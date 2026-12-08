import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, FileSpreadsheet, Plus, Trash2, Upload, UserCheck } from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiRequest } from '../lib/api';
import type { StaffRole, StaffUserRow, StudentRow } from '../types/myexam';

interface UsersStudentsPanelProps {
  currentRole: StaffRole;
  currentUserId: number;
}

export function UsersStudentsPanel({ currentRole, currentUserId }: UsersStudentsPanelProps) {
  const [subTab, setSubTab] = useState<'students' | 'staff'>('students');
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Student form
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [nisn, setNisn] = useState('');
  const [stUsername, setStUsername] = useState('');
  const [stName, setStName] = useState('');
  const [stClass, setStClass] = useState('');
  const [stPassword, setStPassword] = useState('');

  // Bulk student import
  const [showBulkStudent, setShowBulkStudent] = useState(false);
  const [bulkJson, setBulkJson] = useState('');

  // Staff form (Admin only)
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [staffUsername, setStaffUsername] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffFullName, setStaffFullName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('teacher');
  const [staffPassword, setStaffPassword] = useState('');

  async function loadAll() {
    setLoading(true);
    try {
      const stRes = await apiRequest<{ students: StudentRow[] }>('/api/students');
      setStudents(stRes.students);
      if (currentRole === 'admin') {
        const uRes = await apiRequest<{ users: StaffUserRow[] }>('/api/users');
        setStaffUsers(uRes.users);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat data pengguna.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [currentRole]);

  async function handleCreateStudent(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/students', {
        method: 'POST',
        body: JSON.stringify({
          nisn,
          username: stUsername,
          full_name: stName,
          class_name: stClass,
          password: stPassword,
        }),
      });
      setNisn('');
      setStUsername('');
      setStName('');
      setStClass('');
      setStPassword('');
      setShowStudentForm(false);
      setFeedback({ type: 'ok', text: 'Akun peserta ujian berhasil ditambahkan.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah peserta.',
      });
    }
  }

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username: staffUsername,
          email: staffEmail,
          full_name: staffFullName,
          role: staffRole,
          password: staffPassword,
        }),
      });
      setStaffUsername('');
      setStaffEmail('');
      setStaffFullName('');
      setStaffPassword('');
      setShowStaffForm(false);
      setFeedback({ type: 'ok', text: 'Akun staf (Admin/Guru) berhasil dibuat.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat akun staf.',
      });
    }
  }

  async function toggleStaffActive(user: StaffUserRow) {
    setFeedback(null);
    try {
      await apiRequest(`/api/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: user.is_active === 1 ? false : true }),
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status akun.',
      });
    }
  }

  async function deleteStaff(id: number) {
    setFeedback(null);
    try {
      await apiRequest(`/api/users/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: 'Akun staf dihapus.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus akun staf.',
      });
    }
  }

  async function deleteStudent(id: number) {
    setFeedback(null);
    try {
      await apiRequest(`/api/students/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: 'Peserta ujian dihapus.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus peserta.',
      });
    }
  }

  function downloadStudentTemplate() {
    const sample = [
      {
        nisn: '0089911223',
        username: 'rizky.ananda',
        full_name: 'Rizky Ananda Pratama',
        class_name: 'XII IPA 1',
        password: 'PasswordSiswa123',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Peserta');
    XLSX.writeFile(wb, 'myexam_template_peserta.xlsx');
  }

  async function handleStudentExcelUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      setBulkJson(JSON.stringify(rows, null, 2));
      setFeedback({
        type: 'ok',
        text: `Berhasil mengonversi ${rows.length} baris peserta dari Excel/CSV ke JSON.`,
      });
    } catch {
      setFeedback({
        type: 'err',
        text: 'Gagal membaca berkas Excel/CSV peserta.',
      });
    }
  }

  async function handleBulkStudentSubmit() {
    setFeedback(null);
    try {
      const parsed = JSON.parse(bulkJson);
      const studentsArr = Array.isArray(parsed) ? parsed : parsed.students;
      const res = await apiRequest<{
        inserted: number;
        skipped: number;
        errors: Array<{ row: number; reason: string }>;
      }>('/api/students/bulk', {
        method: 'POST',
        body: JSON.stringify({ students: studentsArr }),
      });
      setShowBulkStudent(false);
      setBulkJson('');
      setFeedback({
        type: res.inserted > 0 ? 'ok' : 'err',
        text: `Import peserta selesai: ${res.inserted} tersimpan, ${res.skipped} dilewati.${
          res.errors.length > 0 ? ` (${res.errors[0].reason})` : ''
        }`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Payload JSON peserta tidak valid.',
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1D1A]">Peserta Ujian &amp; Akun RBAC</h2>
          <p className="text-sm text-[#5C5E57] mt-0.5">
            Kelola akun siswa untuk login aplikasi Android serta manajemen peran Admin dan Guru.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EAEAE4] rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('students')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'students'
                ? 'bg-white text-[#1C1D1A] shadow-xs'
                : 'text-[#5C5E57] hover:text-[#1C1D1A]'
            }`}
          >
            Peserta Ujian ({students.length})
          </button>
          {currentRole === 'admin' && (
            <button
              type="button"
              onClick={() => setSubTab('staff')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'staff'
                  ? 'bg-white text-[#1C1D1A] shadow-xs'
                  : 'text-[#5C5E57] hover:text-[#1C1D1A]'
              }`}
            >
              Admin &amp; Guru ({staffUsers.length})
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-2.5 text-sm ${
            feedback.type === 'ok'
              ? 'border-[#15803D]/30 bg-[#15803D]/5 text-[#15803D]'
              : 'border-[#B91C1C]/30 bg-[#B91C1C]/5 text-[#B91C1C]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {subTab === 'students' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowBulkStudent((v) => !v);
                setShowStudentForm(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3.5 py-2 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#1F6B4E]" />
              <span>Import Massal Peserta</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowStudentForm((v) => !v);
                setShowBulkStudent(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-2 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Peserta</span>
            </button>
          </div>

          {showBulkStudent && (
            <div className="bg-white border border-[#E4E4DF] rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[#1C1D1A]">
                  Import Peserta Massal (`POST /api/students/bulk`)
                </h3>
                <button
                  type="button"
                  onClick={downloadStudentTemplate}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#1C1D1A] hover:bg-[#F2F2EE] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Template Excel</span>
                </button>
              </div>
              <label className="flex items-center gap-2 rounded-md border border-dashed border-[#B8B8B0] bg-[#FAFAF8] px-3 py-2 text-xs text-[#1C1D1A] hover:border-[#1F6B4E] cursor-pointer w-fit">
                <Upload className="w-3.5 h-3.5 text-[#1F6B4E]" />
                <span>Unggah Excel (.xlsx / .csv) daftar peserta...</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleStudentExcelUpload}
                  className="hidden"
                />
              </label>
              <textarea
                rows={6}
                value={bulkJson}
                onChange={(e) => setBulkJson(e.target.value)}
                placeholder='[{"nisn":"0081112223","username":"budi.santoso","full_name":"Budi Santoso","class_name":"XII IPA 1","password":"SandiSiswa123"}]'
                className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#1F6B4E]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulkStudent(false)}
                  className="rounded-md border border-[#D4D4CE] px-3.5 py-1.5 text-xs font-medium text-[#5C5E57] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!bulkJson.trim()}
                  onClick={() => void handleBulkStudentSubmit()}
                  className="rounded-md bg-[#1F6B4E] hover:bg-[#18553E] disabled:opacity-60 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  Kirim ke /api/students/bulk
                </button>
              </div>
            </div>
          )}

          {showStudentForm && (
            <form
              onSubmit={handleCreateStudent}
              className="bg-white border border-[#E4E4DF] rounded-lg p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-[#1C1D1A]">Tambah Akun Peserta Ujian</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">NISN</label>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    value={nisn}
                    onChange={(e) => setNisn(e.target.value)}
                    placeholder="0081234567"
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">Username</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={stUsername}
                    onChange={(e) => setStUsername(e.target.value)}
                    placeholder="nadia.lestari"
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={stName}
                    onChange={(e) => setStName(e.target.value)}
                    placeholder="Nadia Lestari"
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">Kelas</label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={stClass}
                    onChange={(e) => setStClass(e.target.value)}
                    placeholder="XII IPA 1"
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">
                    Password (min. 8 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={stPassword}
                    onChange={(e) => setStPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowStudentForm(false)}
                  className="rounded-md border border-[#D4D4CE] px-3.5 py-1.5 text-xs font-medium text-[#5C5E57] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  Simpan Peserta
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                    <th className="py-2.5 px-5">NISN</th>
                    <th className="py-2.5 px-4">Nama Lengkap</th>
                    <th className="py-2.5 px-4">Username</th>
                    <th className="py-2.5 px-4">Kelas</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4DF] text-sm">
                  {loading && students.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#5C5E57]">
                        Memuat daftar peserta...
                      </td>
                    </tr>
                  ) : students.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#5C5E57]">
                        Belum ada akun peserta ujian. Tambahkan manual atau import dari Excel/CSV.
                      </td>
                    </tr>
                  ) : (
                    students.map((st) => (
                      <tr key={st.id} className="hover:bg-[#FAFAF8]">
                        <td className="py-2.5 px-5 font-mono text-xs tabular-nums">{st.nisn}</td>
                        <td className="py-2.5 px-4 font-medium text-[#1C1D1A]">{st.full_name}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-[#5C5E57]">
                          {st.username}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-[#5C5E57]">{st.class_name}</td>
                        <td className="py-2.5 px-4 text-xs font-medium">
                          {st.is_active === 1 ? (
                            <span className="text-[#15803D]">Aktif</span>
                          ) : (
                            <span className="text-[#B91C1C]">Nonaktif</span>
                          )}
                        </td>
                        <td className="py-2.5 px-5 text-right">
                          {currentRole === 'admin' && (
                            <button
                              type="button"
                              onClick={() => void deleteStudent(st.id)}
                              className="text-[#5C5E57] hover:text-[#B91C1C] cursor-pointer"
                              title="Hapus peserta"
                            >
                              <Trash2 className="w-4 h-4 inline" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowStaffForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-2 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Tambah Akun Admin / Guru</span>
            </button>
          </div>

          {showStaffForm && (
            <form
              onSubmit={handleCreateStaff}
              className="bg-white border border-[#E4E4DF] rounded-lg p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-[#1C1D1A]">Buat Akun Staf Sekolah</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">Username</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={staffUsername}
                    onChange={(e) => setStaffUsername(e.target.value)}
                    placeholder="guru.matematika"
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">Email</label>
                  <input
                    type="email"
                    required
                    maxLength={120}
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="budi.santoso@sekolah.sch.id"
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">
                    Nama Lengkap &amp; Gelar
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={staffFullName}
                    onChange={(e) => setStaffFullName(e.target.value)}
                    placeholder="Drs. Budi Santoso, M.Pd."
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">Peran RBAC</label>
                  <select
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                    className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  >
                    <option value="teacher">Guru / Pengawas Ujian</option>
                    <option value="admin">Administrator Penuh</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5E57] mb-1">
                    Password (min. 8 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowStaffForm(false)}
                  className="rounded-md border border-[#D4D4CE] px-3.5 py-1.5 text-xs font-medium text-[#5C5E57] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  Simpan Akun
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                    <th className="py-2.5 px-5">Nama Lengkap</th>
                    <th className="py-2.5 px-4">Username</th>
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Peran</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4DF] text-sm">
                  {staffUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-[#FAFAF8]">
                      <td className="py-2.5 px-5 font-medium text-[#1C1D1A]">{u.full_name}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-[#5C5E57]">{u.username}</td>
                      <td className="py-2.5 px-4 text-xs text-[#5C5E57]">{u.email}</td>
                      <td className="py-2.5 px-4 text-xs font-medium text-[#1C1D1A]">
                        {u.role === 'admin' ? 'Admin' : 'Guru'}
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        <button
                          type="button"
                          disabled={u.id === currentUserId}
                          onClick={() => void toggleStaffActive(u)}
                          className={`font-medium cursor-pointer disabled:opacity-50 ${
                            u.is_active === 1 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {u.is_active === 1 ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </td>
                      <td className="py-2.5 px-5 text-right">
                        {u.id !== currentUserId && (
                          <button
                            type="button"
                            onClick={() => void deleteStaff(u.id)}
                            className="text-[#5C5E57] hover:text-[#B91C1C] cursor-pointer"
                            title="Hapus akun staf"
                          >
                            <Trash2 className="w-4 h-4 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
