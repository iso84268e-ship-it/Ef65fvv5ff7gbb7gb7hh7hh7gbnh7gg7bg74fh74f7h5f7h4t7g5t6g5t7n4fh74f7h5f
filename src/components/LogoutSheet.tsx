import React, { useState } from 'react';
import { AlertTriangle, Loader2, LogOut, Trash2 } from 'lucide-react';
import { deleteCurrentUserAccount, logoutUser } from '../services/firebase';
import { Button, Sheet, Surface } from '../design/ui';

interface LogoutSheetProps {
  open: boolean;
  userName?: string | null;
  userEmail?: string | null;
  onCancel: () => void;
  onCompleteLogout: () => Promise<void> | void;
  onAccountDeleted?: () => void;
}

export const LogoutSheet: React.FC<LogoutSheetProps> = ({
  open,
  userName,
  userEmail,
  onCancel,
  onCompleteLogout,
  onAccountDeleted,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleClose = () => {
    setConfirmDelete(false);
    setErrorMsg('');
    onCancel();
  };

  const handleLogout = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await logoutUser();
      await onCompleteLogout();
      handleClose();
    } catch {
      setErrorMsg('تعذر تسجيل الخروج حاليًا، يرجى المحاولة مجددًا.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await deleteCurrentUserAccount();
      setConfirmDelete(false);
      onAccountDeleted?.();
      handleClose();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/requires-recent-login') {
        setErrorMsg(
          'لأسباب أمنية، يرجى تسجيل الخروج ثم إعادة الدخول حديثًا قبل طلب حذف الحساب.'
        );
      } else {
        setErrorMsg('تعذر إتمام حذف الحساب حاليًا، يرجى المحاولة لاحقًا.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title={confirmDelete ? 'حذف الحساب نهائيًا' : 'إدارة الحساب الحالي'}
      footer={
        confirmDelete ? (
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setConfirmDelete(false);
                setErrorMsg('');
              }}
            >
              تراجع
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              icon={
                busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />
              }
              onClick={handleDeleteAccount}
            >
              تأكيد الحذف النهائي
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="secondary" disabled={busy} onClick={handleClose}>
              البقاء في الحساب
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              icon={
                busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />
              }
              onClick={handleLogout}
            >
              تسجيل الخروج
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {errorMsg && (
          <Surface variant="inset" padding="sm" className="border-[var(--danger)]">
            <p className="text-xs text-[var(--danger)] leading-relaxed">{errorMsg}</p>
          </Surface>
        )}

        {confirmDelete ? (
          <Surface variant="inset" padding="md" className="space-y-2 border-[var(--danger)]">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--danger)]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>تحذير: لا يمكن التراجع عن حذف الحساب</span>
            </div>
            <p className="text-xs text-[var(--ink-2)] leading-relaxed">
              سيؤدي هذا الإجراء إلى مسح بيانات ملفك الشخصي من الخادم وإلغاء ربط حساب المصادقة نهائيًا. تبقى مفضلاتك المحلية وتلاواتك المحفوظة على جهازك فقط.
            </p>
          </Surface>
        ) : (
          <>
            <p className="text-sm text-[var(--ink)] leading-relaxed">
              أنت مسجّل الآن باسم{' '}
              <span className="font-semibold">{userName || 'مستخدم كريم'}</span>
              {userEmail ? ` (${userEmail})` : ''}. يمكنك تسجيل الخروج بأمان في أي وقت.
            </p>

            <div className="pt-2 border-t border-[var(--line)]">
              <Button
                variant="danger"
                fullWidth
                icon={<Trash2 className="w-4 h-4" />}
                onClick={() => {
                  setConfirmDelete(true);
                  setErrorMsg('');
                }}
              >
                حذف الحساب نهائيًا
              </Button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
};
