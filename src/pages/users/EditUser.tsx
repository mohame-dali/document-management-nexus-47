import React, { useState } from 'react';
import { useParams, useNavigate, Link, Navigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getUser, updateUser, uploadUserPhoto } from '@/services/userService';
import { getDepartments } from '@/services/departmentService';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { AlertCircle, Upload, ArrowRight, User as UserIcon, Info, Shield, Printer } from 'lucide-react';
import { formatLongDate } from '@/utils/formatDate';
import UserForm, { UserFormData } from '@/components/users/UserForm';
import UserAccessSheetDialog, { cacheUserAccessPassword } from '@/components/users/UserAccessSheetDialog';
import { User } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Department } from '@/types';

const EditUser: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [accessSheet, setAccessSheet] = useState<{ user: User; password?: string } | null>(null);
  const [navigateAfterSheet, setNavigateAfterSheet] = useState(false);
  
  const isAdmin = currentUser?.role === 'Admin';

  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ['users', id],
    queryFn: () => id ? getUser(id) : Promise.reject('No user ID provided'),
    enabled: Boolean(id) && isAdmin,
    refetchInterval: 30000,
  });

  const { data: departments, isLoading: departmentsLoading } = useQuery({
    queryKey: ['departments'],
    queryFn: getDepartments,
    enabled: isAdmin,
    refetchInterval: 60000,
  });
  
  const updateMutation = useMutation({
    mutationFn: (data: UserFormData) => id ? updateUser(id, data) : Promise.reject('No user ID provided'),
    onSuccess: (updatedUser, variables) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['users', id] });
      queryClient.invalidateQueries({ queryKey: ['organization-chart'] });
      toast.success('تم تحديث المستخدم بنجاح');

      // If a new password was submitted, cache it and show the printable access sheet first;
      // navigation happens when the sheet is closed.
      const submittedPassword = variables?.password;
      if (submittedPassword && user) {
        const targetUser = updatedUser || user;
        cacheUserAccessPassword(targetUser, submittedPassword);
        setAccessSheet({ user: targetUser, password: submittedPassword });
        setNavigateAfterSheet(true);
        return;
      }
      navigate('/dashboard/admin/users');
    },
    onError: (error: unknown) => {
      console.error('Error updating user:', error);
      const errData =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { message?: string; error?: string } } }).response?.data
          : undefined;
      const errorMsg = errData?.message || errData?.error || 'فشل في تحديث المستخدم';
      toast.error(errorMsg);
    }
  });
  
  const uploadPhotoMutation = useMutation({
    mutationFn: () => id && photoFile ? uploadUserPhoto(id, photoFile) : Promise.reject('Missing ID or photo'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users', id] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['organization-chart'] });
      toast.success('تم رفع وتحديث الصورة الشخصية بنجاح');
      setPhotoFile(null);
    },
    onError: (error: unknown) => {
      console.error('Error uploading photo:', error);
      const errorMsg = error && typeof error === 'object' && 'response' in error && (error as { response?: { data?: { error?: string } } }).response?.data?.error
        ? (error as { response?: { data?: { error?: string } } }).response!.data!.error!
        : 'فشل في رفع الصورة';
      toast.error(errorMsg);
    }
  });
  
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 5 * 1024 * 1024) {
        toast.error('حجم الصورة كبير جداً. الحد الأقصى 5 ميجابايت');
        return;
      }
      if (!file.type.startsWith('image/')) {
        toast.error('يرجى اختيار ملف صورة صحيح (JPG, PNG, GIF)');
        return;
      }
      setPhotoFile(file);
    }
  };
  
  const handlePhotoUpload = () => {
    if (photoFile) {
      uploadPhotoMutation.mutate();
    }
  };
  
  const handleSubmit = (data: UserFormData) => {
    updateMutation.mutate(data);
  };

  const canEditUser = () => {
    return Boolean(currentUser && user && isAdmin);
  };

  const getPhotoUrl = (photoPath: string) => {
    if (!photoPath) return '';
    if (photoPath.startsWith('http')) return photoPath;
    const baseUrl = import.meta.env.VITE_API_URL || '';
    const cleanPath = photoPath.startsWith('/') ? photoPath : `/${photoPath}`;
    return `${baseUrl}${cleanPath}`;
  };

  if (!isAdmin) {
    return <Navigate to="/403" replace />;
  }

  if (userLoading || departmentsLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] w-full" dir="rtl">
        <div className="flex flex-col items-center gap-4 p-8 bg-white border border-border rounded">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary"></div>
          <p className="text-base text-gray-600 font-medium">جاري تحميل بيانات المستخدم...</p>
        </div>
      </div>
    );
  }
  
  if (!user) {
    return (
      <div className="w-full max-w-[1200px] mx-auto p-6" dir="rtl">
        <div className="bg-red-50 border border-red-200 text-red-800 p-5 rounded flex items-center gap-3">
          <AlertCircle className="h-6 w-6 text-red-600 shrink-0" />
          <div>
            <h3 className="font-bold text-base">المستخدم غير موجود</h3>
            <p className="text-sm mt-1">تعذر العثور على الحساب المطلوب في قاعدة البيانات.</p>
          </div>
        </div>
      </div>
    );
  }

  if (!canEditUser()) {
    return (
      <div className="w-full max-w-[1200px] mx-auto p-6" dir="rtl">
        <div className="bg-red-50 border border-red-200 text-red-800 p-5 rounded flex items-center gap-3">
          <AlertCircle className="h-6 w-6 text-red-600 shrink-0" />
          <div>
            <h3 className="font-bold text-base">غير مصرح لك بالوصول</h3>
            <p className="text-sm mt-1">ليس لديك الصلاحيات الكافية لتعديل بيانات هذا المستخدم.</p>
          </div>
        </div>
      </div>
    );
  }
  
  return (
    <div className="w-full max-w-[1200px] mx-auto p-4 sm:p-6 lg:p-8 space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <UserIcon className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
              تعديل بيانات المستخدم: <span className="text-primary">{user.username}</span>
            </h1>
            <p className="text-base text-gray-600 mt-1">تحديث الدور والصلاحيات والمصالح التابعة للحساب</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setAccessSheet({ user });
              setNavigateAfterSheet(false);
            }}
            className="inline-flex items-center gap-2 h-11 px-5 bg-white border border-border hover:bg-gray-100 text-foreground text-base font-medium rounded"
          >
            <Printer className="h-4 w-4" />
            <span>بطاقة الدخول</span>
          </Button>
          <Link
            to="/dashboard/admin/users"
            className="inline-flex items-center gap-2 h-11 px-5 bg-white border border-border hover:bg-gray-100 text-foreground text-base font-medium rounded transition-colors w-fit"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة للمستخدمين</span>
          </Link>
        </div>
      </div>

      {/* User Photo Section */}
      <Card className="bg-white border border-border rounded shadow-sm">
        <CardHeader className="pb-4 border-b border-border">
          <CardTitle className="flex items-center gap-3 text-lg sm:text-xl font-bold text-foreground">
            <div className="w-9 h-9 rounded bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Upload className="h-5 w-5" />
            </div>
            <span>الصورة الشخصية للحساب</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
            <Avatar className="h-24 w-24 border-2 border-border rounded-full overflow-hidden bg-gray-50 shrink-0">
              {user.photo ? (
                <AvatarImage src={getPhotoUrl(user.photo)} alt={user.username} className="object-cover" />
              ) : (
                <AvatarFallback className="text-xl font-bold bg-primary/10 text-primary">
                  {user.username.substring(0, 2).toUpperCase()}
                </AvatarFallback>
              )}
            </Avatar>
            
            <div className="flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept="image/*"
                  id="edit-user-photo"
                  className="hidden"
                  onChange={handlePhotoChange}
                />
                <label htmlFor="edit-user-photo" className="cursor-pointer">
                  <div className="inline-flex items-center gap-2 h-11 px-5 bg-white hover:bg-amber-50 border border-border hover:border-gold text-foreground font-medium text-base rounded transition-colors">
                    <Upload className="h-4 w-4 text-primary" />
                    <span>{photoFile ? 'تغيير الصورة المحددة' : 'اختيار صورة جديدة'}</span>
                  </div>
                </label>

                {photoFile && (
                  <Button 
                    type="button" 
                    onClick={handlePhotoUpload} 
                    disabled={uploadPhotoMutation.isPending}
                    className="h-11 px-6 bg-primary hover:bg-primary-dark text-white text-base font-semibold rounded shadow-none"
                  >
                    {uploadPhotoMutation.isPending ? 'جاري رفع الصورة...' : 'حفظ الصورة الجديدة'}
                  </Button>
                )}
              </div>

              {photoFile && (
                <div className="p-4 bg-slate-50 border border-border rounded text-sm text-gray-700">
                  <p className="font-semibold text-foreground">الصورة المختارة: {photoFile.name}</p>
                  <p className="text-xs text-slate-700 mt-0.5">الحجم: {(photoFile.size / 1024 / 1024).toFixed(2)} ميجابايت</p>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* User Information Summary Card */}
      <Card className="bg-white border border-border rounded shadow-sm">
        <CardHeader className="pb-4 border-b border-border">
          <CardTitle className="flex items-center gap-3 text-lg sm:text-xl font-bold text-foreground">
            <div className="w-9 h-9 rounded bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Info className="h-5 w-5" />
            </div>
            <span>معلومات الحساب الإضافية</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-base">
            <div className="p-4 bg-slate-50 border border-border rounded space-y-1.5">
              <span className="text-sm font-semibold text-slate-700 block">تاريخ الإنشاء</span>
              <p className="font-medium text-foreground tabular-nums">
                <bdi dir="rtl" className="tabular-nums">{formatLongDate(user.createdAt, 'ar')}</bdi>
              </p>
            </div>
            
            <div className="p-4 bg-slate-50 border border-border rounded space-y-1.5">
              <span className="text-sm font-semibold text-slate-700 block">الحالة الحالية</span>
              <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
                user.isActive 
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' 
                  : 'bg-red-100 text-red-800 border border-red-200'
              }`}>
                {user.isActive ? 'حساب نشط' : 'حساب معطل'}
              </span>
            </div>

            <div className="p-4 bg-slate-50 border border-border rounded space-y-1.5">
              <span className="text-sm font-semibold text-slate-700 block">الدور المسجل</span>
              <div>
                {user.role === 'Director' ? (
                  <Badge className="bg-gold text-foreground border border-amber-400 font-bold text-xs px-2.5 py-0.5">
                    مدير الإدارة
                  </Badge>
                ) : user.role === 'Admin' ? (
                  <Badge className="bg-gold text-foreground border border-amber-400 font-bold text-xs px-2.5 py-0.5">
                    مدير
                  </Badge>
                ) : user.role === 'AdminDepartment' ? (
                  <Badge className="bg-primary text-white font-medium text-xs px-2.5 py-0.5">
                    آمر المصلحة
                  </Badge>
                ) : user.role === 'AdminTuningDesk' ? (
                  <Badge className="bg-purple-100 text-purple-900 border border-purple-200 font-semibold text-xs px-2.5 py-0.5">
                    مدير المكتب
                  </Badge>
                ) : (
                  <Badge className="bg-gray-100 text-gray-800 border border-gray-200 font-medium text-xs px-2.5 py-0.5">
                    مستخدم
                  </Badge>
                )}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-border rounded space-y-1.5">
              <span className="text-sm font-semibold text-slate-700 block">المصالح المرتبطة</span>
              <p className="font-medium text-foreground truncate">
                {user.departments && user.departments.length > 0 
                  ? user.departments.map((d: Department) => d.name).join('، ')
                  : 'لا توجد مصلحة محددة'
                }
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
      
      {/* User Form */}
      <UserForm 
        user={user}
        onSubmit={handleSubmit} 
        isSubmitting={updateMutation.isPending} 
        departments={departments || []}
        currentUserRole={currentUser?.role || ''}
        currentUserDepartment={
          typeof currentUser?.activeDepartment === 'object' && currentUser?.activeDepartment
            ? currentUser.activeDepartment._id
            : typeof currentUser?.activeDepartment === 'string'
              ? currentUser.activeDepartment
              : ''
        }
      />

      {/* Printable access sheet (password may have been set during this edit) */}
      <UserAccessSheetDialog
        open={Boolean(accessSheet)}
        onOpenChange={(open) => {
          if (!open) {
            const shouldNavigate = navigateAfterSheet;
            setAccessSheet(null);
            setNavigateAfterSheet(false);
            if (shouldNavigate) navigate('/dashboard/admin/users');
          }
        }}
        user={accessSheet?.user ?? null}
        initialPassword={accessSheet?.password ?? null}
      />
    </div>
  );
};

export default EditUser;
