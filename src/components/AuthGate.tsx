import { useState, type FormEvent } from 'react';
import { Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { StaffUser } from '../types/myexam';

interface AuthGateProps {
  needsSetup: boolean;
  onAuthenticated: (user: StaffUser) => void;
}

export function AuthGate({ needsSetup, onAuthenticated }: AuthGateProps) {
  const [setupMode, setSetupMode] = useState(needsSetup);
  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [email, setEmail] = useState(needsSetup ? 'admin@sekolah.sch.id' : '');
  const [fullName, setFullName] = useState(needsSetup ? 'Administrator Sekolah' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (setupMode && password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      if (setupMode) {
        const res = await apiRequest<{ user: StaffUser }>('/api/auth/bootstrap', {
          method: 'POST',
          body: JSON.stringify({
            username,
            email,
            full_name: fullName,
            password,
          }),
        });
        setSetupMode(false);
        onAuthenticated(res.user);
      } else {
        const res = await apiRequest<{ user: StaffUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autentikasi gagal.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F7F4] text-[#1C1D1A] flex flex-col justify-center items-center px-6 py-12">
      <div className="w-full max-w-[440px]">
        <div className="mb-8">
          <div className="flex items-center gap-2.5 mb-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#1F6B4E] text-white">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <span className="text-xl font-bold tracking-tight text-[#1C1D1A]">MyExam</span>
          </div>
          <p className="text-sm text-[#5C5E57]">
            Server ujian sekolah mandiri · Node.js &amp; SQLite
          </p>
        </div>

        <div className="bg-white border border-[#E4E4DF] rounded-lg p-7">
          <div className="mb-6">
            <h1 className="text-lg font-semibold text-[#1C1D1A] flex items-center gap-2">
              {setupMode ? (
                <>
                  <UserPlus className="w-4 h-4 text-[#1F6B4E]" />
                  <span>Setup Admin Pertama</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-[#1F6B4E]" />
                  <span>Masuk ke Panel Sekolah</span>
                </>
              )}
            </h1>
            <p className="mt-1.5 text-sm text-[#5C5E57] leading-relaxed">
              {setupMode
                ? 'Buat akun Administrator utama sekolah sebelum membuka akses ruang ujian. Langkah ini hanya berjalan satu kali.'
                : 'Masuk menggunakan akun Admin atau Guru untuk mengelola ruang ujian, bank soal, dan pemantauan peserta.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-md border border-[#B91C1C]/30 bg-[#B91C1C]/5 px-3.5 py-2.5 text-sm text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-username"
                className="block text-xs font-medium text-[#5C5E57] mb-1.5"
              >
                {setupMode ? 'Username Admin' : 'Username atau Email'}
              </label>
              <input
                id="auth-username"
                type="text"
                required
                maxLength={120}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={setupMode ? 'admin' : 'admin atau guru@sekolah.sch.id'}
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
              />
            </div>

            {setupMode && (
              <>
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-[#5C5E57] mb-1.5"
                  >
                    Email Sekolah
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    maxLength={120}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@sekolah.sch.id"
                    className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-fullname"
                    className="block text-xs font-medium text-[#5C5E57] mb-1.5"
                  >
                    Nama Lengkap
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Administrator Sekolah"
                    className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#5C5E57] mb-1.5"
              >
                Password {setupMode && '(Minimal 8 karakter)'}
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={setupMode ? 8 : 1}
                maxLength={128}
                autoComplete={setupMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
              />
            </div>

            {setupMode && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-[#5C5E57] mb-1.5"
                >
                  Konfirmasi Password
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] disabled:opacity-60 text-white text-sm font-medium px-4 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting
                ? 'Memproses...'
                : setupMode
                  ? 'Simpan Admin & Masuk'
                  : 'Masuk ke Dashboard'}
            </button>
          </form>
        </div>

        <p className="mt-5 text-xs text-[#5C5E57] leading-relaxed">
          Sesi dilindungi cookie HttpOnly, pembatasan percobaan login (rate-limit), dan enkripsi
          password scrypt.
        </p>
      </div>
    </div>
  );
}
