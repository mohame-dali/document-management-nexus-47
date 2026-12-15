import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ShieldAlert, ArrowLeft, Home, RotateCcw } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getDefaultLandingRoute } from '@/utils/roleUtils';

const ForbiddenPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useAuth();
  const homeRoute = getDefaultLandingRoute(currentUser);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 text-start" dir="rtl">
      <div className="max-w-md w-full bg-white border border-border rounded shadow-sm p-8 text-center space-y-5">
        <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto border border-red-100">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div>
          <span className="text-xs font-bold text-red-600 uppercase tracking-widest bg-red-50 px-2.5 py-1 rounded-full border border-red-200">
            خطأ 403 — وصول غير مسموح
          </span>
          <h1 className="text-xl font-bold text-foreground mt-3">
            ليس لديك صلاحية للوصول إلى هذه الصفحة
          </h1>
          <p className="text-xs text-slate-700 mt-2 leading-relaxed">
            حسابك الحالي لا يمتلك الأذونات الكافية لعرض هذا المسار أو تنفيذ هذا الإجراء.
          </p>
        </div>

        {currentUser && (
          <div className="bg-slate-50 border border-border rounded p-3 text-xs text-slate-700 text-start space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-700 font-medium">المستخدم الحالي:</span>
              <span className="font-semibold text-foreground">{currentUser.username}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-700 font-medium">الدور الوظيفي:</span>
              <span className="font-semibold text-primary">{currentUser.role}</span>
            </div>
            {location.state?.from && (
              <div className="flex justify-between pt-1 border-t border-border">
                <span className="text-slate-700 font-medium">المسار المطلوب:</span>
                <span className="font-mono text-[13px] text-red-500">{location.state.from.pathname}</span>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Button
            onClick={() => navigate(homeRoute)}
            className="w-full sm:w-auto bg-primary hover:bg-primary-dark text-white text-xs h-9 px-4"
          >
            <Home className="w-4 h-4 me-1.5" />
            الصفحة الرئيسية
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(-1)}
            className="w-full sm:w-auto border-border text-slate-700 hover:bg-slate-50 text-xs h-9 px-4"
          >
            <ArrowLeft className="w-4 h-4 me-1.5" />
            الرجوع للخلف
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ForbiddenPage;
