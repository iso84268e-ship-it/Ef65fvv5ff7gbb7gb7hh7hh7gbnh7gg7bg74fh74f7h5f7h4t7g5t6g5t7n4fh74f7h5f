import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, Lock, Mail, User } from 'lucide-react';
import {
  loginWithEmail,
  loginWithGoogle,
  registerWithEmail,
  requestPasswordReset,
} from '../services/firebase';
import { isNativePlatform } from '../platform';
import { Button, Sheet, Surface } from '../design/ui';

interface AuthSheetProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  onOpenLegal?: () => void;
}

export const AuthSheet: React.FC<AuthSheetProps> = ({
  open,
  onClose,
  onSuccess,
  onOpenLegal,
}) => {
  const isNative = isNativePlatform();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const profile = await loginWithGoogle();
      if (profile) {
        onSuccess?.();
        onClose();
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/native-google-unsupported') {
        setErrorMsg(
          'زر Google داخل نسخة التطبيق المثبتة يعمل فور ربط إضافة المصادقة الأصلية (GoogleAuth / Credential Manager) وملف google-services.json وبصمة SHA-1، لأن Google تمنع نوافذ الويب داخل WebView. ويمكنك الدخول فورًا الآن بالبريد وكلمة المرور أو عبر «تعيين كلمة مرور» لحسابك.'
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg('تعذر الاتصال بخدمة تسجيل الدخول، يرجى التحقق من اتصال الإنترنت.');
      } else if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setErrorMsg('تم إغلاق نافذة تسجيل الدخول قبل إتمام المصادقة.');
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setErrorMsg(
          'تم حظر النافذة المنبثقة؛ جاري التحويل أو يمكنك الدخول بالبريد الإلكتروني وكلمة المرور.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMsg(
          'هذا النطاق غير مضاف بعد ضمن Authorized Domains في Firebase Console. أضفه من إعدادات المصادقة أو ادخل بالبريد الإلكتروني وكلمة المرور.'
        );
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('تمت محاولات كثيرة متتالية؛ يرجى الانتظار قليلًا ثم إعادة المحاولة.');
      } else {
        setErrorMsg('تعذر تسجيل الدخول بحساب Google حاليًا، يمكنك الدخول مباشرة بالبريد الإلكتروني.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني.');
      return;
    }

    if (mode !== 'reset' && !password) {
      setErrorMsg('يرجى إدخال كلمة المرور.');
      return;
    }

    if (mode === 'register' && password.length < 6) {
      setErrorMsg('يجب أن تتكون كلمة المرور من ٦ أحرف على الأقل.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'reset') {
        await requestPasswordReset(cleanEmail);
        setInfoMsg(
          'تم إرسال رابط تعيين/استعادة كلمة المرور إلى بريدك الإلكتروني. افتح الرسالة وأنشئ كلمة مرورك ثم عد لتسجيل الدخول هنا داخل التطبيق.'
        );
        return;
      }

      if (mode === 'register') {
        await registerWithEmail(cleanEmail, password, name.trim());
      } else {
        await loginWithEmail(cleanEmail, password);
      }
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (
        code === 'auth/user-not-found' ||
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential'
      ) {
        setErrorMsg(
          'البريد الإلكتروني أو كلمة المرور غير صحيحة. إن كنت قد سجلت سابقًا بحساب Google ولم تنشئ كلمة مرور بعد، اختر «نسيت كلمة المرور؟» لتعيين كلمة مرور جديدة.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg(
          'هذا البريد الإلكتروني مسجل بالفعل؛ يمكنك تسجيل الدخول مباشرة أو استعادة كلمة المرور.'
        );
      } else if (code === 'auth/weak-password') {
        setErrorMsg('كلمة المرور ضعيفة؛ يجب أن تتكون من ٦ أحرف على الأقل.');
      } else if (code === 'auth/invalid-email') {
        setErrorMsg('صيغة البريد الإلكتروني غير صحيحة.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg(
          'تم تعليق المحاولات مؤقتًا لكثرة الإدخالات؛ يرجى المحاولة بعد دقائق أو إعادة تعيين كلمة المرور.'
        );
      } else if (code === 'auth/user-disabled') {
        setErrorMsg('تم إيقاف هذا الحساب من الإدارة؛ يرجى التواصل مع مشرف التطبيق.');
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg('طريقة الدخول هذه غير مفعّلة حاليًا في إعدادات الخادم.');
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg('تعذر الاتصال بالخادم، يرجى التحقق من اتصال الإنترنت.');
      } else {
        setErrorMsg('تعذر إتمام الطلب، يرجى التحقق من البيانات والمحاولة مجددًا.');
      }
    } finally {
      setLoading(false);
    }
  };

  const title =
    mode === 'register'
      ? 'إنشاء حساب جديد'
      : mode === 'reset'
      ? 'تعيين أو استعادة كلمة المرور'
      : 'تسجيل الدخول';

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="space-y-4">
        <p className="text-xs text-[var(--ink-2)]">
          مزامنة العلامات والسجل بين الأجهزة، وصلاحيات الاستوديو والديوان.
        </p>

        {errorMsg && (
          <Surface variant="inset" padding="sm" className="border-[var(--danger)]">
            <div className="flex items-start gap-2 text-xs text-[var(--danger)]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          </Surface>
        )}

        {infoMsg && (
          <Surface variant="inset" padding="sm" className="border-[var(--success)]">
            <div className="flex items-start gap-2 text-xs text-[var(--success)]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{infoMsg}</span>
            </div>
          </Surface>
        )}

        {isNative && mode === 'login' && (
          <Surface variant="inset" padding="sm" className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)]">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>دخول مباشر داخل التطبيق</span>
            </div>
            <p className="text-xs text-[var(--ink-2)] leading-relaxed">
              أدخل بريدك الإلكتروني وكلمة المرور للدخول فورًا داخل التطبيق دون فتح المتصفح. وإن كان حسابك مرتبطًا بـ Google سابقًا، اضغط{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className="font-semibold text-[var(--primary)] underline cursor-pointer"
              >
                تعيين كلمة مرور لحسابك
              </button>
              .
            </p>
          </Surface>
        )}

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full min-h-[48px] flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-md border border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--ink)] text-sm font-semibold transition cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>المتابعة باستخدام Google</span>
            </button>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--line)]" />
              <span className="text-xs text-[var(--ink-2)]">أو بالبريد الإلكتروني</span>
              <div className="h-px flex-1 bg-[var(--line)]" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="block text-xs font-semibold text-[var(--ink)]">
                الاسم الكريم
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[var(--ink-2)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: عبد الله محمد"
                  autoComplete="name"
                  className="w-full min-h-[46px] ps-10 pe-3.5 py-2.5 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="block text-xs font-semibold text-[var(--ink)]">
              البريد الإلكتروني
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--ink-2)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                required
                autoComplete="email"
                dir="ltr"
                className="w-full min-h-[46px] ps-10 pe-3.5 py-2.5 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)] text-start focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="auth-password" className="text-xs font-semibold text-[var(--ink)]">
                  كلمة المرور
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className="text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    نسيت كلمة المرور؟
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--ink-2)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  dir="ltr"
                  className="w-full min-h-[46px] ps-10 pe-3.5 py-2.5 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)] text-start focus:outline-none focus:border-[var(--primary)]"
                />
              </div>
            </div>
          )}

          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري التحقق...</span>
              </>
            ) : mode === 'register' ? (
              'إنشاء حساب'
            ) : mode === 'reset' ? (
              'إرسال رابط التعيين والاستعادة'
            ) : (
              'تسجيل الدخول'
            )}
          </Button>
        </form>

        <div className="pt-3 border-t border-[var(--line)] text-center space-y-2">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className="text-xs text-[var(--primary)] hover:underline font-semibold cursor-pointer py-1"
          >
            {mode === 'register'
              ? 'لديك حساب بالفعل؟ تسجيل الدخول'
              : mode === 'reset'
              ? 'العودة إلى تسجيل الدخول'
              : 'ليس لديك حساب؟ أنشئ حسابًا جديدًا'}
          </button>

          <p className="text-xs text-[var(--ink-2)] leading-relaxed">
            التطبيق مجاني بالكامل.{' '}
            {onOpenLegal && (
              <button
                type="button"
                onClick={onOpenLegal}
                className="underline text-[var(--primary)] font-semibold cursor-pointer"
              >
                سياسة الخصوصية والشروط
              </button>
            )}
          </p>
        </div>
      </div>
    </Sheet>
  );
};
