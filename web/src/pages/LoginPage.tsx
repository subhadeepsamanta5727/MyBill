import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@mybill/shared';
import { z } from 'zod';
import { Lock, Mail, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuthStore, type AuthUser } from '../store/authStore';

type LoginForm = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  { label: 'Owner (Admin)', email: 'admin@mybill.in', role: 'ADMIN' },
  { label: 'POS Cashier', email: 'cashier@mybill.in', role: 'CASHIER' },
  { label: 'Accountant (CA)', email: 'accountant@mybill.in', role: 'ACCOUNTANT' },
];

export function LoginPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [error, setError] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: 'admin@mybill.in', password: '' },
  });

  const doLogin = async (values: LoginForm) => {
    setError('');
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setAuth(res.token, res.user);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  };

  const quickFill = (email: string) => {
    setValue('email', email);
    setValue('password', 'admin123');
    void doLogin({ email, password: 'admin123' });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-red-50 via-white to-red-50/70 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-red-200 bg-white shadow-xl shadow-red-900/5">
        <div className="bg-red-600 px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-lg font-extrabold text-red-600 shadow">
              MB
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">MyBill Cloud POS</h1>
              <p className="text-xs text-red-100">
                GST Billing • Dual-Unit Inventory • Dynamic UPI QR
              </p>
            </div>
          </div>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit(doLogin)} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-neutral-700">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-red-400" />
                <input
                  {...register('email')}
                  type="email"
                  className="w-full rounded-lg border border-red-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100"
                  placeholder="admin@mybill.in"
                />
              </div>
              {errors.email && (
                <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-neutral-700">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-red-400" />
                <input
                  {...register('password')}
                  type="password"
                  className="w-full rounded-lg border border-red-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100"
                  placeholder="••••••••"
                />
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
              )}
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-red-600 py-2.5 text-sm font-bold text-white shadow-sm shadow-red-600/20 transition hover:bg-red-700 disabled:opacity-60"
            >
              {isSubmitting ? 'Signing in...' : 'Sign In to Workspace'}
            </button>
          </form>

          <div className="mt-6 border-t border-red-100 pt-4">
            <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              <ShieldCheck className="h-3.5 w-3.5 text-red-600" />
              Quick Role Sign-In (Password: admin123)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => quickFill(acc.email)}
                  className="rounded-lg border border-red-200 bg-red-50/50 px-2 py-2 text-center transition hover:border-red-600 hover:bg-red-600 hover:text-white group"
                >
                  <div className="text-[11px] font-bold text-red-700 group-hover:text-white">
                    {acc.role}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-neutral-600 group-hover:text-red-100">
                    {acc.label}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
