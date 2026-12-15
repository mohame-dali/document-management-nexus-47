import { useLocation, Link, useNavigate } from"react-router-dom";
import { Button } from"@/components/ui/button";
import { Home, AlertTriangle, ArrowLeft } from"lucide-react";
import { useAuth } from"@/contexts/AuthContext";
import { getDefaultLandingRoute } from"@/utils/roleUtils";

const NotFound = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const homeRoute = currentUser ? getDefaultLandingRoute(currentUser) :"/";

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 text-start" dir="rtl">
      <div className="text-center max-w-md w-full bg-white border border-border rounded shadow-sm p-8 space-y-5">
        <div className="w-16 h-16 bg-amber-50 text-amber-500 rounded-full flex items-center justify-center mx-auto border border-amber-100">
          <AlertTriangle className="h-8 w-8" />
        </div>
        
        <div>
          <span className="text-xs font-bold text-amber-700 uppercase tracking-widest bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
            خطأ 404 — الصفحة غير موجودة
          </span>
          <h1 className="text-xl font-bold text-foreground mt-3">
            الصفحة التي تبحث عنها غير متوفرة
          </h1>
          <p className="text-xs text-slate-700 mt-2 leading-relaxed">
            قد يكون الرابط خاطئاً أو تم نقل الصفحة أو حذفها من النظام.
          </p>
        </div>

        <div className="bg-slate-50 border border-border rounded p-2.5 text-xs text-slate-700">
          المسار المطلوب: <span className="font-mono text-[13px] text-primary font-semibold">{location.pathname}</span>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Button 
            asChild 
            className="w-full sm:w-auto bg-primary hover:bg-primary-dark text-white text-xs h-9 px-4 font-medium"
          >
            <Link to={homeRoute}>
              <Home className="h-4 w-4 me-1.5" />
              الصفحة الرئيسية
            </Link>
          </Button>
          <Button 
            variant="outline" 
            onClick={() => navigate(-1)}
            className="w-full sm:w-auto border-border text-slate-700 hover:bg-slate-50 text-xs h-9 px-4 font-medium"
          >
            <ArrowLeft className="h-4 w-4 me-1.5" />
            الرجوع للخلف
          </Button>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
