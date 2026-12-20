import React from 'react';
import { Segmented, Sheet } from '../design/ui';

interface LegalSheetProps {
  open: boolean;
  activeDoc: 'privacy' | 'terms';
  onSwitchDoc: (doc: 'privacy' | 'terms') => void;
  onClose: () => void;
}

export const LegalSheet: React.FC<LegalSheetProps> = ({
  open,
  activeDoc,
  onSwitchDoc,
  onClose,
}) => {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={activeDoc === 'privacy' ? 'سياسة الخصوصية' : 'شروط الاستخدام'}
    >
      <div className="space-y-4">
        <p className="text-xs text-[var(--ink-2)]">
          تطبيق القارئ فريد حسين — بقلم إسلام رمضان © ٢٠٢٦
        </p>

        <Segmented
          value={activeDoc}
          onChange={onSwitchDoc}
          ariaLabel="الوثائق القانونية"
          className="w-full"
          options={[
            { value: 'privacy', label: 'سياسة الخصوصية' },
            { value: 'terms', label: 'شروط الاستخدام' },
          ]}
        />

        {activeDoc === 'privacy' ? (
          <div className="space-y-3 text-sm text-[var(--ink)] leading-relaxed">
            <p>
              يحترم تطبيق «القارئ فريد حسين» خصوصية جميع المستمعين والزوار. لا يجمع التطبيق أي بيانات حساسة ولا يبيع أو يشارك بياناتك مع جهات إعلانية.
            </p>
            <p>
              <span className="font-semibold">١. البيانات المحفوظة محليًا:</span> تُحفظ إعدادات المظهر، حجم الخط، مواضع القراءة، العلامات، عداد المسبحة، والملفات الصوتية المُنزّلة داخل جهازك فقط عبر التخزين المحلي وCacheStorage.
            </p>
            <p>
              <span className="font-semibold">٢. الحساب السحابي (اختياري):</span> عند تسجيل الدخول عبر البريد أو Google، تُحفظ بيانات حسابك وتفضيلاتك (العلامات والسجل والإعدادات) في Firebase Authentication وFirestore لتتمكن من المزامنة بين أجهزتك أو إدارة التلاوات المصرح بها.
            </p>
            <p>
              <span className="font-semibold">٣. حذف الحساب:</span> يمكنك تصدير بياناتك أو حذف حسابك وملفك الشخصي نهائيًا في أي وقت من الإعدادات أو شاشة الحساب.
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-sm text-[var(--ink)] leading-relaxed">
            <p>
              يُتيح هذا التطبيق الاستماع إلى تلاوات القارئ فريد حسين وقراءة المصحف الشريف برواية حفص عن عاصم وأذكار حصن المسلم ومواقيت الصلاة لأغراض التعبد والتدبر الشخصي.
            </p>
            <p>
              <span className="font-semibold">١. سلامة النص القرآني:</span> جميع آيات المصحف الشريف منقولة ومُدقّقة وفق الرسم العثماني لرواية حفص عن عاصم، ولا يجوز تحريفها أو إعادة نشرها بصيغة منقوصة.
            </p>
            <p>
              <span className="font-semibold">٢. حقوق الصنعة والتسجيلات:</span> تصميم وبرمجة التطبيق بقلم إسلام رمضان © ٢٠٢٦ — جميع الحقوق محفوظة. وتعود حقوق التسجيلات الصوتية للقارئ فريد حسين.
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
};
