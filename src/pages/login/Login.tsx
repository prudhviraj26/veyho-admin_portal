import React, { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../lib/axios';
import { getApiErrorMessage } from '../../lib/errors';
import { Eye, EyeOff, Loader2, ArrowRight } from 'lucide-react';

export const Login: React.FC = () => {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please fill in all fields');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await apiClient.post('/auth/login', {
        email: email.trim(),
        password,
        platform: 'web',
        code,
      });

      if (res.data.recovered) {
        setChallenge(false);
        setCode('');
        setPassword('');
        setError('Recovery complete. Sign in again and set up a new authenticator.');
        return;
      }
      if (res.data.requiresCode) {
        setChallenge(true);
        return;
      }
      const { user, accessToken } = res.data;

      // Verify the user is a platform owner
      if (['platform_owner', 'sales', 'support', 'finance'].includes(user.role)) {
        login(accessToken, user);
        navigate('/', { replace: true });
      } else {
        setError('Unauthorized. Only authorized team members can access this portal.');
      }
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Invalid email or password'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh grid lg:grid-cols-2 bg-white">
      <section className="relative overflow-hidden hidden lg:flex flex-col justify-center p-[8vw] bg-[#0c2145] text-white">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,#1659bb,transparent_70%)]" />
        <div className="relative mb-32">
          <img src="/favicon.svg" alt="" width="60" />
          <h1 className="text-5xl font-bold mt-6 tracking-tight">Veyho Admin</h1>
          <p className="mt-4 text-xl text-blue-100 leading-relaxed">
            Manage schools, respond to support requests and share updates across Veyho Campus.
          </p>
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 640 220"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="absolute bottom-0 left-0 w-full text-blue-200/50"
        >
          <path d="M0 210H640M70 210V110H230V90L320 42L410 90V110H570V210M230 210V110H410V210M320 42V6L360 16L320 26M290 210V154H350V210M320 154V210M52 110H230M410 110H588" />
          <circle cx="320" cy="82" r="15" />
          <path d="M320 72V82L328 87" />
          {[94, 148, 202, 454, 508, 562].map((x) => (
            <path
              key={x}
              transform={'translate(' + (x - 12) + ' 132)'}
              d="M0 0h14v19H0zM0 38h14v19H0z"
            />
          ))}
        </svg>
      </section>
      <div className="flex items-center justify-center px-6 py-12">
        <form className="w-full max-w-sm space-y-6" onSubmit={handleSubmit}>
          <div className="lg:hidden flex items-center gap-2 font-bold text-lg">
            <img src="/favicon.svg" alt="" width="36" />
            Veyho Admin
          </div>
          <div>
            <h2 className="font-bold text-3xl tracking-tight">Sign in</h2>
            <p className="muted mt-2">Use your Veyho platform administrator account.</p>
          </div>
          {error && (
            <p role="alert" className="bg-red-50 text-red-800 p-3 rounded-lg">
              {error}
            </p>
          )}
          <label className="block font-medium">
            Email address
            <input
              required
              type="email"
              autoComplete="username"
              className="field w-full mt-2 h-12"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <div>
            <label htmlFor="password" className="font-medium">
              Password
            </label>
            <div className="relative mt-2">
              <input
                id="password"
                required
                autoComplete="current-password"
                className="field w-full pr-12 h-12"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-4 top-3.5 text-slate-500"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </div>
          {challenge && (
            <label className="block">
              Authenticator code or single-use recovery code
              <input
                autoFocus
                required
                autoComplete="one-time-code"
                inputMode="text"
                pattern="[0-9]{6}|[A-Fa-f0-9]{32}"
                className="field w-full mt-2"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          )}
          <button disabled={loading} className="cta w-full h-12">
            {loading ? (
              <>
                <Loader2 className="animate-spin" size={18} />
                Signing in...
              </>
            ) : (
              <>
                Sign in <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
