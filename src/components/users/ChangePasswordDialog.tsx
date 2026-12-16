
import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateUserPassword } from '@/services/userService';
import { User } from '@/types';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from"@/components/ui/dialog";
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Eye, EyeOff, Key } from 'lucide-react';
import { cacheUserAccessPassword } from '@/components/users/UserAccessSheetDialog';

interface ChangePasswordDialogProps {
  user: User;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPasswordChanged?: (user: User, newPassword: string) => void;
}

const ChangePasswordDialog: React.FC<ChangePasswordDialogProps> = ({
  user,
  open,
  onOpenChange,
  onPasswordChanged
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const queryClient = useQueryClient();

  const updatePasswordMutation = useMutation({
    mutationFn: () => updateUserPassword(user._id, newPassword),
    onSuccess: () => {
      const savedPassword = newPassword;
      queryClient.invalidateQueries({ queryKey: ['users'] });
      cacheUserAccessPassword(user, savedPassword);
      toast.success('تم تحديث كلمة المرور بنجاح');
      handleClose();
      onPasswordChanged?.(user, savedPassword);
    },
    onError: (error: unknown) => {
      console.error('Error updating password:', error);
      const errData =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { message?: string; error?: string } } }).response?.data
          : undefined;
      const errorMsg = errData?.message || errData?.error || 'فشل في تحديث كلمة المرور';
      toast.error(errorMsg);
    }
  });

  const handleClose = () => {
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    onOpenChange(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newPassword.trim()) {
      toast.error('يرجى إدخال كلمة المرور الجديدة');
      return;
    }
    
    if (newPassword.length < 8) {
      toast.error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
      return;
    }

    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(newPassword)) {
      toast.error('كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل، تشمل حرفاً كبيراً وحرفاً صغيراً ورقماً');
      return;
    }
    
    if (newPassword !== confirmPassword) {
      toast.error('كلمة المرور وتأكيدها غير متطابقين');
      return;
    }
    
    updatePasswordMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:w-[90vw] sm:max-w-[720px] p-6 sm:p-7 bg-white border border-slate-300 rounded-xl shadow-lg">
        <DialogHeader className="pb-4 border-b border-slate-300 text-start">
          <DialogTitle className="flex items-center gap-3 text-xl sm:text-2xl font-bold text-primary">
            <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <Key className="h-5 w-5" />
            </div>
            تغيير كلمة المرور
          </DialogTitle>
          <DialogDescription className="text-base text-slate-700 text-start mt-1.5">
            تغيير كلمة المرور للمستخدم: <strong className="text-foreground font-bold">{user.username}</strong>
          </DialogDescription>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-5 pt-3">
          <div className="space-y-2">
            <Label htmlFor="newPassword" className="text-base font-bold text-foreground">كلمة المرور الجديدة</Label>
            <div className="relative">
              <Input
                id="newPassword"
                type={showPassword ?"text" :"password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="أدخل كلمة المرور الجديدة"
                className="h-12 text-base pe-12 bg-white border-slate-300 text-slate-900 placeholder:text-slate-600 rounded-lg focus:border-primary"
                required
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute end-1 top-1 bottom-1 px-3 hover:bg-slate-100 rounded-lg text-slate-700"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword" className="text-base font-bold text-foreground">تأكيد كلمة المرور</Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirmPassword ?"text" :"password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="أعد إدخال كلمة المرور للتأكيد"
                className="h-12 text-base pe-12 bg-white border-slate-300 text-slate-900 placeholder:text-slate-600 rounded-lg focus:border-primary"
                required
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute end-1 top-1 bottom-1 px-3 hover:bg-slate-100 rounded-lg text-slate-700"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </Button>
            </div>
          </div>

          <div className="text-sm text-slate-700 bg-slate-100 p-4 rounded-lg border border-slate-300 space-y-1">
            <p className="flex items-center gap-2 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block"></span>
              كلمة المرور يجب أن تتكون من 8 خانات على الأقل
            </p>
            <p className="flex items-center gap-2 font-medium text-slate-700">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400 inline-block"></span>
              يجب أن تشمل حرفاً كبيراً وحرفاً صغيراً ورقماً على الأقل
            </p>
          </div>

          <DialogFooter className="pt-4 border-t border-slate-300 flex-row-reverse justify-start gap-3">
            <Button 
              type="submit" 
              disabled={updatePasswordMutation.isPending || !newPassword || !confirmPassword}
              className="h-11 px-7 bg-primary hover:bg-primary-dark text-white text-base font-semibold rounded-lg shadow-none"
            >
              {updatePasswordMutation.isPending ? 'جاري التحديث...' : 'تحديث كلمة المرور'}
            </Button>
            <Button 
              type="button" 
              variant="outline" 
              onClick={handleClose}
              className="h-11 px-6 border-slate-300 hover:bg-slate-100 text-base font-medium rounded-lg text-slate-700"
            >
              إلغاء
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ChangePasswordDialog;
