import React from 'react';
import { ShieldAlert, Lock, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: string[];
  onRequireLogin: () => void;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  allowedRoles,
  onRequireLogin
}) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-slate-600 text-sm font-semibold">
          <Loader2 className="w-5 h-5 animate-spin text-[#08234D]" />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-lg p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#08234D]/10 flex items-center justify-center">
            <Lock className="w-6 h-6 text-[#08234D]" />
          </div>
          <h2 className="text-lg font-extrabold text-[#08234D]">Sign in required</h2>
          <p className="text-sm text-slate-600">
            This area contains protected citizen or administrative records. Please sign in to continue.
          </p>
          <button
            type="button"
            onClick={onRequireLogin}
            className="w-full py-3 rounded-xl bg-[#08234D] hover:bg-[#0F346C] text-white font-bold text-sm transition-colors cursor-pointer"
          >
            Sign In / Register
          </button>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 shadow-lg p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-rose-600" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900">Access Restricted</h2>
          <p className="text-sm text-slate-600">
            Your account role (<strong>{user.role}</strong>) does not have permission to view this page.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
