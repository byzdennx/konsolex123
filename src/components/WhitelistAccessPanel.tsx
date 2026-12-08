import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Mail, RefreshCw, Send } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface SchoolAccessSettings {
  school_name: string;
  domain_url: string;
  access_key: string;
  whitelist_submitted_at: string | null;
  updated_at: string;
}

const FORMSUBMIT_ENDPOINT = 'https://formsubmit.co/ajax/deandrisiburian@gmail.com';

function generateAccessKey(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let out = 'MYX-';
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function WhitelistAccessPanel() {
  const [schoolName, setSchoolName] = useState('');
  const [domainUrl, setDomainUrl] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [savingLocal, setSavingLocal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    async function loadSettings() {
      setLoading(true);
      try {
        const res = await apiRequest<{ settings: SchoolAccessSettings }>(
          '/api/settings/access-key'
        );
        const s = res.settings;
        setSchoolName(s.school_name || '');
        setDomainUrl(s.domain_url || window.location.origin);
        setAccessKey(s.access_key || '');
        setSubmittedAt(s.whitelist_submitted_at || null);
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Gagal memuat konfigurasi kode akses.',
        });
      } finally {
        setLoading(false);
      }
    }
    void loadSettings();
  }, []);

  function copyKey() {
    if (!accessKey) return;
    void navigator.clipboard?.writeText(accessKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  async function handleSaveLocalOnly() {
    setFeedback(null);
    setSavingLocal(true);
    try {
      const res = await apiRequest<{ settings: SchoolAccessSettings }>(
        '/api/settings/access-key',
        {
          method: 'PUT',
          body: JSON.stringify({
            school_name: schoolName,
            domain_url: domainUrl,
            access_key: accessKey,
            mark_submitted: false,
          }),
        }
      );
      setSubmittedAt(res.settings.whitelist_submitted_at);
      setFeedback({
        type: 'ok',
        text: 'Kode Akses dan info server sekolah berhasil disimpan di database lokal.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan lokal.',
      });
    } finally {
      setSavingLocal(false);
    }
  }

  async function handleSubmitWhitelist(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSending(true);

    try {
      // 1. Simpan ke database server sekolah terlebih dahulu (validasi & audit log)
      const saved = await apiRequest<{ settings: SchoolAccessSettings }>(
        '/api/settings/access-key',
        {
          method: 'PUT',
          body: JSON.stringify({
            school_name: schoolName,
            domain_url: domainUrl,
            access_key: accessKey,
            mark_submitted: true,
          }),
        }
      );
      setSubmittedAt(saved.settings.whitelist_submitted_at);

      // 2. Kirim permohonan whitelist via FormSubmit.co ke deandrisiburian@gmail.com
      // Coba langsung dari browser dengan _url; jika terblokir CORS/adblocker (Failed to fetch),
      // otomatis fallback melalui relay server (/api/settings/relay-whitelist).
      let delivered = false;
      let directErrorMessage = '';

      try {
        const formRes = await fetch(FORMSUBMIT_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            nama_sekolah: schoolName.trim(),
            domain_url_server: domainUrl.trim(),
            kode_akses: accessKey.trim(),
            _subject: `[MyExam Whitelist] ${schoolName.trim()}`,
            _template: 'table',
            _captcha: 'false',
            _url: window.location.origin,
          }),
        });

        const formData = (await formRes.json().catch(() => ({}))) as {
          success?: string | boolean;
          message?: string;
        };

        if (formRes.ok && (formData.success === 'true' || formData.success === true)) {
          delivered = true;
        } else {
          directErrorMessage =
            formData.message || 'FormSubmit.co belum mengonfirmasi pengiriman langsung.';
        }
      } catch (directErr) {
        directErrorMessage =
          directErr instanceof Error ? directErr.message : 'Browser request blocked';
      }

      if (!delivered) {
        await apiRequest<{ ok: boolean; message?: string }>('/api/settings/relay-whitelist', {
          method: 'POST',
          body: JSON.stringify({
            school_name: schoolName.trim(),
            domain_url: domainUrl.trim(),
            access_key: accessKey.trim(),
          }),
        }).catch((relayErr) => {
          const relayMsg =
            relayErr instanceof Error ? relayErr.message : directErrorMessage;
          throw new Error(relayMsg || directErrorMessage);
        });
      }

      setFeedback({
        type: 'ok',
        text: 'Permohonan whitelist berhasil dikirim ke deandrisiburian@gmail.com melalui FormSubmit.co dan Kode Akses telah disimpan di server sekolah.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Pengaturan lokal tersimpan, namun pengiriman FormSubmit.co gagal: ${err.message}`
            : 'Gagal mengirim permohonan izin.',
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-semibold text-[#1C1D1A]">Minta &amp; Kirim Izin Whitelist</h2>
        <p className="text-sm text-[#5C5E57] mt-0.5">
          Daftarkan domain atau IP server sekolah agar ter-whitelist pada aplikasi ujian Android
          serta tetapkan Kode Akses siswa.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-md border px-4 py-3 text-sm leading-relaxed ${
            feedback.type === 'ok'
              ? 'border-[#15803D]/30 bg-[#15803D]/5 text-[#15803D]'
              : 'border-[#B91C1C]/30 bg-[#B91C1C]/5 text-[#B91C1C]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="bg-white border border-[#E4E4DF] rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[#E4E4DF]">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-[#1F6B4E]" />
            <h3 className="text-sm font-semibold text-[#1C1D1A]">
              Formulir Permohonan Whitelist Server &amp; Kode Akses
            </h3>
          </div>
          <span className="text-xs text-[#5C5E57]">
            Tujuan: <span className="font-mono text-[#1C1D1A]">deandrisiburian@gmail.com</span> · FormSubmit.co
          </span>
        </div>

        {loading ? (
          <div className="py-8 text-sm text-[#5C5E57]">Memuat konfigurasi server...</div>
        ) : (
          <form onSubmit={handleSubmitWhitelist} className="space-y-5">
            <div>
              <label
                htmlFor="whitelist-school-name"
                className="block text-xs font-medium text-[#5C5E57] mb-1.5"
              >
                Nama Sekolah / Institusi
              </label>
              <input
                id="whitelist-school-name"
                type="text"
                required
                minLength={3}
                maxLength={140}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Contoh: SMA Negeri 1 Nusantara"
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3.5 py-2 text-sm text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
              />
            </div>

            <div>
              <label
                htmlFor="whitelist-domain-url"
                className="block text-xs font-medium text-[#5C5E57] mb-1.5"
              >
                Domain / URL / IP Server Sekolah
              </label>
              <input
                id="whitelist-domain-url"
                type="text"
                required
                minLength={4}
                maxLength={240}
                value={domainUrl}
                onChange={(e) => setDomainUrl(e.target.value)}
                placeholder="https://ujian.sekolahanda.sch.id atau http://192.168.1.10:3000"
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3.5 py-2 text-sm font-mono text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
              />
              <p className="mt-1.5 text-xs text-[#5C5E57]">
                Alamat ini akan di-whitelist agar aplikasi klien Android dapat terhubung langsung ke
                server sekolah Anda.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="whitelist-access-key"
                  className="block text-xs font-medium text-[#5C5E57]"
                >
                  Kode Akses Sekolah (Access Key Siswa)
                </label>
                <button
                  type="button"
                  onClick={() => setAccessKey(generateAccessKey())}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1F6B4E] hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Buat Kode Acak</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-[#5C5E57] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="whitelist-access-key"
                    type="text"
                    required
                    minLength={4}
                    maxLength={64}
                    value={accessKey}
                    onChange={(e) => setAccessKey(e.target.value)}
                    placeholder="MYX-8K4P2M9Q"
                    className="w-full rounded-md border border-[#D4D4CE] bg-white pl-9 pr-3.5 py-2 text-sm font-mono text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
                  />
                </div>
                <button
                  type="button"
                  onClick={copyKey}
                  disabled={!accessKey}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] disabled:opacity-50 px-3 py-2 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#5C5E57]" />
                  )}
                  <span>{copied ? 'Disalin' : 'Salin'}</span>
                </button>
              </div>
              <p className="mt-1.5 text-xs text-[#5C5E57]">
                Kode ini wajib dimasukkan peserta di halaman <strong>Akses Key</strong> pada aplikasi
                Android sebelum menuju halaman Login Siswa (divalidasi via{' '}
                <span className="font-mono text-[#1C1D1A]">POST /api/auth/verify-access-key</span>).
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4DF]">
              <div className="text-xs text-[#5C5E57]">
                {submittedAt ? (
                  <span>
                    Terakhir dikirim: <span className="font-mono text-[#1C1D1A]">{submittedAt}</span>
                  </span>
                ) : (
                  <span>Belum pernah mengirimkan permohonan whitelist.</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingLocal || sending}
                  onClick={() => void handleSaveLocalOnly()}
                  className="rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] disabled:opacity-60 px-3.5 py-2 text-xs font-medium text-[#1C1D1A] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {savingLocal ? 'Menyimpan...' : 'Simpan Lokal Saja'}
                </button>
                <button
                  type="submit"
                  disabled={sending || savingLocal}
                  className="inline-flex items-center gap-2 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] disabled:opacity-60 px-4 py-2 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? 'Mengirim Izin...' : 'Kirim Izin via FormSubmit.co'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
