import { useState } from 'react';
import { ArrowLeft, Coffee, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { setCrmSession, type CrmSessionUser } from '../../lib/crmAuth.ts';
import { parseApiJson } from '../../lib/http.ts';

interface CrmAuthGateProps {
  initialized: boolean;
  onAuthenticated: (user: CrmSessionUser, token: string) => void;
  onExitToSite: () => void;
}

export function CrmAuthGate({
  initialized,
  onAuthenticated,
  onExitToSite,
}: CrmAuthGateProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = initialized ? '/api/auth/login' : '/api/auth/setup-admin';
      const body = initialized
        ? { email: email.trim(), password }
        : { name: name.trim(), email: email.trim(), phone: phone.trim(), password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await parseApiJson<{
        token?: string;
        user?: CrmSessionUser;
      }>(res);
      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Authentication failed');
      }
      setCrmSession(data.token, data.user);
      onAuthenticated(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1B1815] flex flex-col justify-between">
      <header className="border-b border-[#3B2314]/12 bg-[#FAF6F0]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#3B2314] text-[#FAF6F0]">
              <Coffee className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-lg font-bold tracking-tight text-[#3B2314]">
                CAFETINA ERP
              </p>
              <p className="text-[11px] font-medium text-[#3B2314]/60">
                POS · Kitchen Display · CRM
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitToSite}
            className="inline-flex items-center gap-2 rounded-lg border border-[#3B2314]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#3B2314] hover:bg-[#EFE7D8] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Public Website</span>
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-6 py-12">
        <div className="grid w-full overflow-hidden rounded-2xl border border-[#3B2314]/15 bg-white shadow-xl lg:grid-cols-12">
          <div className="flex flex-col justify-between bg-[#3B2314] p-8 text-[#FAF6F0] lg:col-span-5 lg:p-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#C87A3B]">
                CAFETINA Operations Suite
              </p>
              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight">
                {initialized ? 'Staff ERP & POS Sign-In' : 'Claim Super Admin Workspace'}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#FAF6F0]/75">
                {initialized
                  ? 'Sign in with your assigned staff email and password to access POS billing, live kitchen tickets, inventory, loyalty CRM, and GST reports.'
                  : 'Set up the primary Super Admin owner account for CAFETINA. Once created, you can issue role-scoped credentials for Managers, Cashiers, Baristas, and Kitchen Staff.'}
              </p>
            </div>

            <div className="mt-8 space-y-2.5 border-t border-[#FAF6F0]/15 pt-6 text-xs text-[#FAF6F0]/75">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
                <span>Role-based access across 5 hospitality teams</span>
              </div>
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
                <span>Scrypt-hashed credentials &amp; rotating local backups</span>
              </div>
            </div>
          </div>

          <div className="p-8 lg:col-span-7 lg:p-10">
            <h2 className="font-display text-2xl font-bold text-[#3B2314]">
              {initialized ? 'Enter Staff Credentials' : 'Create Owner Super Admin'}
            </h2>
            <p className="mt-1 text-xs text-[#1B1815]/60">
              {initialized
                ? 'Authorized personnel only. Activity and POS bills are attributed to your profile.'
                : 'This one-time setup links your Super Admin login to the CAFETINA staff directory.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {!initialized && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#3B2314] mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Priya Nair"
                      className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0]/50 px-3.5 py-2.5 text-sm focus:border-[#C87A3B] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#3B2314] mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98200 00001"
                      className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0]/50 px-3.5 py-2.5 text-sm focus:border-[#C87A3B] focus:bg-white focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#3B2314] mb-1">
                  Work Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@cafetina.in"
                  className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0]/50 px-3.5 py-2.5 text-sm focus:border-[#C87A3B] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B2314] mb-1">
                  Password * {!initialized && <span className="font-normal text-[#1B1815]/50">(min 8 characters)</span>}
                </label>
                <input
                  type="password"
                  required
                  minLength={initialized ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0]/50 px-3.5 py-2.5 text-sm focus:border-[#C87A3B] focus:bg-white focus:outline-none"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-lg bg-[#C63D2F]/10 px-3.5 py-2.5 text-xs font-medium text-[#C63D2F]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2E4F38] px-5 py-3 text-sm font-semibold text-[#FAF6F0] transition-colors hover:bg-[#243f2c] disabled:opacity-60 cursor-pointer"
              >
                {initialized ? (
                  <Lock className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {loading
                    ? 'Verifying...'
                    : initialized
                      ? 'Sign In to CAFETINA ERP'
                      : 'Create Super Admin & Open ERP'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
