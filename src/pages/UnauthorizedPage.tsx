
import React from 'react';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getDefaultLandingRoute } from '@/utils/roleUtils';

const UnauthorizedPage = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const homeRoute = getDefaultLandingRoute(currentUser);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50" dir="rtl">
      <div className="text-center p-8 bg-white border border-border rounded shadow-sm max-w-md w-full mx-4">
        <div className="flex justify-center mb-4">
          <ShieldAlert className="h-16 w-16 text-destructive" />
        </div>
        <h1 className="text-2xl font-bold text-foreground mb-3">غير مصرح بالوصول</h1>
        <p className="text-slate-700 text-sm leading-relaxed mb-6">
          ليس لديك صلاحية للوصول إلى هذه الصفحة. يرجى التواصل مع مسؤول النظام إذا كنت تعتقد أن هذا خطأ.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button 
            onClick={() => navigate(homeRoute)}
            className="h-11 px-6 bg-primary text-white hover:bg-primary-dark rounded font-medium"
          >
            الصفحة الرئيسية
          </Button>
          <Button 
            variant="outline" 
            onClick={() => navigate(-1)}
            className="h-11 px-6 border-border text-slate-700 hover:bg-slate-50 rounded font-medium"
          >
            العودة
          </Button>
        </div>
      </div>
    </div>
  );
};

export default UnauthorizedPage;
