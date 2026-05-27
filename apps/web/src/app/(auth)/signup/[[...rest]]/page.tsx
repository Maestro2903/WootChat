"use client";

import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-white p-4">
      <div className="w-full flex flex-col items-center justify-center gap-6">
        {/* WootChat branding */}
        <div className="flex items-center gap-2">
          <img src="/logo.svg" alt="WootChat Logo" className="w-8 h-8 object-contain" />
          <span className="text-xl font-semibold text-gray-900 tracking-tight">WootChat</span>
        </div>

        <SignUp
          appearance={{
            elements: {
              rootBox: "w-full max-w-sm",
              card: "shadow-none border border-gray-200/60 rounded-2xl p-8",
              headerTitle: "text-gray-900 font-medium",
              headerSubtitle: "text-gray-500",
              formButtonPrimary:
                "bg-indigo-500 hover:bg-indigo-600 text-sm normal-case rounded-full h-11",
              formFieldInput:
                "border border-gray-300/60 rounded-full pl-4 h-12 text-sm focus:border-gray-500 focus:ring-0",
              footerActionLink: "text-indigo-500 hover:text-indigo-600 font-medium",
            },
          }}
        />
      </div>
    </div>
  );
}
