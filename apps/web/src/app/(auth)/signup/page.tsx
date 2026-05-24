"use client";

import { useState } from "react";
import { getBrowserClient } from "@/utils/supabase/browser-singleton";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function SignUpPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [avatarBase64, setAvatarBase64] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const router = useRouter();

  const handleProfilePicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      setAvatarBase64(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    
    // Use the singleton — never recreate the browser client
    const supabase = getBrowserClient();
    const { data: signUpData, error } = await supabase.auth.signUp({
      email,
      password,
      // CRITICAL: Do NOT store avatar_url as base64 here.
      // A base64-encoded image stored in user_metadata bloats the JWT by
      // 50-200KB, causing @supabase/ssr to split it into 39 cookie chunks
      // → HTTP 431. We upload to Storage after signup and store only the URL.
      options: { data: {} }
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Upload avatar to Storage after successful signup (if one was selected)
    if (avatarBase64 && signUpData.user) {
      try {
        // Convert base64 Data URI → Blob
        const [meta, b64] = avatarBase64.split(',');
        const mime = meta.match(/:(.*?);/)?.[1] ?? 'image/png';
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: mime });
        const ext = mime.split('/')[1] ?? 'png';
        const filePath = `avatars/${signUpData.user.id}/avatar.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from('media')
          .upload(filePath, blob, { upsert: true });

        if (!uploadError) {
          const { data: urlData } = supabase.storage.from('media').getPublicUrl(filePath);
          // Store only the short URL — not the multi-KB base64 string
          await supabase.auth.updateUser({ data: { avatar_url: urlData.publicUrl } });
        }
      } catch (avatarErr) {
        // Avatar upload is non-blocking — user is already signed up
        console.warn('[SignUp] Avatar upload failed (non-fatal):', avatarErr);
      }
    }

    router.push("/");
    setLoading(false);
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-white p-4">
      <div className="w-full flex flex-col items-center justify-center">
        <form onSubmit={handleSignUp} className="md:w-96 w-full max-w-sm flex flex-col items-center justify-center">
          <div className="flex items-center gap-2 mb-6 self-start md:self-center">
            <img src="/logo.svg" alt="WootChat Logo" className="w-8 h-8 object-contain" />
            <span className="text-xl font-semibold text-gray-900 tracking-tight">WootChat</span>
          </div>

          <h2 className="text-4xl text-gray-900 font-medium">Create an account</h2>
          <p className="text-sm text-gray-500/90 mt-3 mb-6 text-center">Welcome! Please sign up to continue</p>

          <div className="flex flex-col items-center gap-2 w-full">
            <div className="w-20 h-20 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-400 flex items-center justify-center flex-shrink-0 relative overflow-hidden group">
              {avatarBase64 ? (
                <img src={avatarBase64} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <svg className="w-8 h-8 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>
              )}
              <label className="absolute inset-0 bg-black/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity text-[10px] font-medium backdrop-blur-sm">
                Upload
                <input type="file" accept="image/*" className="hidden" onChange={handleProfilePicUpload} />
              </label>
            </div>
            <span className="text-[11px] text-gray-400 font-medium tracking-wide uppercase">Profile Picture (Optional)</span>
          </div>

          {error && (
            <div className="w-full mt-6 p-3 text-[13px] font-medium text-red-600 bg-red-50 border border-red-100 rounded-lg flex items-start gap-2.5">
              <svg className="w-4 h-4 mt-[1px] text-red-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
              {error}
            </div>
          )}

          {success && (
            <div className="w-full mt-6 p-3 text-[13px] font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg flex items-start gap-2.5">
              <svg className="w-4 h-4 mt-[1px] text-green-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
              {success}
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

          <button 
            type="submit" 
            disabled={loading}
            className="mt-8 w-full flex justify-center items-center h-11 rounded-full text-white bg-indigo-500 hover:bg-indigo-600 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading ? <Loader2 size={20} className="animate-spin text-white/70" /> : "Sign up"}
          </button>
          
          <p className="text-gray-500/90 text-sm mt-4">
            Already have an account?{" "}
            <a 
              href="/login"
              className="text-indigo-500 hover:underline hover:text-indigo-600 font-medium"
            >
              Log in
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}
