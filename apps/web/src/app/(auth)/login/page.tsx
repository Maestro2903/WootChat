"use client";

import { Suspense, useState, useEffect } from "react";
import { getBrowserClient } from "@/utils/supabase/browser-singleton";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";

/**
 * Detect if the browser is carrying too many Supabase cookie chunks.
 * Returns the count of sb-* cookies visible to JS (non-httpOnly ones).
 * httpOnly cookies (the actual auth tokens) are NOT visible here — but
 * the sheer count of document.cookie entries is still a useful signal.
 */
function countClientSideSupabaseCookies(): number {
  if (typeof document === 'undefined') return 0;
  return document.cookie
    .split(';')
    .map(c => c.trim())
    .filter(c => c.startsWith('sb-')).length;
}

async function shrinkOversizedUserMetadata(
  supabase: ReturnType<typeof getBrowserClient>,
  avatarUrl: unknown,
) {
  if (typeof avatarUrl !== 'string' || !avatarUrl.startsWith('data:')) return;

  try {
    await supabase.auth.updateUser({ data: { avatar_url: null } });
  } catch (metadataError) {
    console.warn('[Login] Failed to shrink oversized user metadata:', metadataError);
  }
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cookieWarning, setCookieWarning] = useState(false);
  const [cleared, setCleared] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  // On mount: wipe all sb-* localStorage/sessionStorage entries.
  // This prevents createBrowserClient from reading a stale session and
  // immediately re-writing 39 chunked cookies after the server cleared them.
  useEffect(() => {
    if (typeof window !== 'undefined') {
      // Clear sb-* from localStorage
      const lsKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('sb-') || k.startsWith('supabase'))) lsKeys.push(k);
      }
      lsKeys.forEach(k => localStorage.removeItem(k));

      // Clear sb-* from sessionStorage
      const ssKeys: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && (k.startsWith('sb-') || k.startsWith('supabase'))) ssKeys.push(k);
      }
      ssKeys.forEach(k => sessionStorage.removeItem(k));
    }
  }, []);

  // Handle URL params (errors, cleared flag, cookie warnings)
  useEffect(() => {
    const urlError = searchParams.get('error');
    if (urlError) setError(decodeURIComponent(urlError));

    // If redirected here by clear-cookies endpoint
    const clearedParam = searchParams.get('cleared');
    if (clearedParam) {
      setCleared(true);
    }

    // Detect cookie bloat client-side (non-httpOnly sb-* cookies)
    const sbCount = countClientSideSupabaseCookies();
    if (sbCount >= 5) {
      setCookieWarning(true);
    }
  }, [searchParams]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    
    const supabase = getBrowserClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      void shrinkOversizedUserMetadata(supabase, data.user?.user_metadata?.avatar_url);
      router.replace("/");
    }
  };

  const handleSignUp = async () => {
    setLoading(true);
    setError(null);
    
    const supabase = getBrowserClient();
    const { error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (error) {
      setError(error.message);
    } else {
      setError("Check your email for the confirmation link.");
    }
    setLoading(false);
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-white p-4">
      <div className="w-full flex flex-col items-center justify-center">
        <form onSubmit={handleLogin} className="md:w-96 w-full max-w-sm flex flex-col items-center justify-center">
          <div className="flex items-center gap-2 mb-6 self-start md:self-center">
            <img src="/logo.svg" alt="WootChat Logo" className="w-8 h-8 object-contain" />
            <span className="text-xl font-semibold text-gray-900 tracking-tight">WootChat</span>
          </div>

          <h2 className="text-4xl text-gray-900 font-medium">Sign in</h2>
          <p className="text-sm text-gray-500/90 mt-3 text-center">Welcome back! Please sign in to continue</p>

          {/* Cookie cleared success banner */}
          {cleared && (
            <div className="w-full mt-6 p-3 text-[13px] font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 mt-[1px] text-green-500 shrink-0" />
              Session cookies cleared. Please sign in again.
            </div>
          )}

          {/* Cookie bloat warning banner */}
          {cookieWarning && !cleared && (
            <div className="w-full mt-6 p-3 text-[13px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 mt-[1px] text-amber-500 shrink-0" />
              <span>
                Stale session detected.{" "}
                <a
                  href="/api/auth/clear-cookies"
                  className="underline hover:text-amber-900"
                >
                  Clear cookies
                </a>{" "}
                if you're seeing errors.
              </span>
            </div>
          )}

          {error && (
            <div className="w-full mt-6 p-3 text-[13px] font-medium text-red-600 bg-red-50 border border-red-100 rounded-lg flex items-start gap-2.5">
              <svg className="w-4 h-4 mt-[1px] text-red-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
              {error}
            </div>
          )}

          <div className="flex items-center mt-8 w-full bg-transparent border border-gray-300/60 h-12 rounded-full overflow-hidden pl-6 gap-2 focus-within:border-gray-500 transition-colors">
            <svg width="16" height="11" viewBox="0 0 16 11" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path fillRule="evenodd" clipRule="evenodd" d="M0 .55.571 0H15.43l.57.55v9.9l-.571.55H.57L0 10.45zm1.143 1.138V9.9h13.714V1.69l-6.503 4.8h-.697zM13.749 1.1H2.25L8 5.356z" fill="#6B7280"/>
            </svg>
            <input 
              type="email" 
              placeholder="Email id" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="bg-transparent text-gray-900 placeholder-gray-500/80 outline-none focus:outline-none focus:ring-0 text-sm w-full h-full" 
              required 
            />                 
          </div>

          <div className="flex items-center mt-6 w-full bg-transparent border border-gray-300/60 h-12 rounded-full overflow-hidden pl-6 gap-2 focus-within:border-gray-500 transition-colors">
            <svg width="13" height="17" viewBox="0 0 13 17" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M13 8.5c0-.938-.729-1.7-1.625-1.7h-.812V4.25C10.563 1.907 8.74 0 6.5 0S2.438 1.907 2.438 4.25V6.8h-.813C.729 6.8 0 7.562 0 8.5v6.8c0 .938.729 1.7 1.625 1.7h9.75c.896 0 1.625-.762 1.625-1.7zM4.063 4.25c0-1.406 1.093-2.55 2.437-2.55s2.438 1.144 2.438 2.55V6.8H4.061z" fill="#6B7280"/>
            </svg>
            <input 
              type="password" 
              placeholder="Password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="bg-transparent text-gray-900 placeholder-gray-500/80 outline-none focus:outline-none focus:ring-0 text-sm w-full h-full" 
              required 
            />
          </div>

          <div className="w-full flex items-center justify-between mt-8 text-gray-500/80">
            <div className="flex items-center gap-2">
              <input className="h-5" type="checkbox" id="checkbox" />
              <label className="text-sm cursor-pointer select-none" htmlFor="checkbox">Remember me</label>
            </div>
            <a className="text-sm underline hover:text-gray-900 transition-colors" href="#">Forgot password?</a>
          </div>

          <button 
            type="submit" 
            disabled={loading}
            className="mt-8 w-full flex justify-center items-center h-11 rounded-full text-white bg-indigo-500 hover:bg-indigo-600 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading ? <Loader2 size={20} className="animate-spin text-white/70" /> : "Login"}
          </button>
          
          <p className="text-gray-500/90 text-sm mt-4">
            Don't have an account?{" "}
            <a 
              href="/signup"
              className="text-indigo-500 hover:underline hover:text-indigo-600 font-medium"
            >
              Sign up
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
