import React from 'react';
import { useNavigate, useParams } from 'react-router';
import { AlertCircle } from 'lucide-react';
import { usePlayerStore, useUserDataStore } from '../stores';
import { EmptyState, ScreenHeader } from '../design/ui';
import { SyncStudioWorkspace } from '../components/SyncStudioOverlay';

export const SyncStudioPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const recitations = usePlayerStore((s) => s.recitations);

  const isAuthorized = user?.role === 'owner' || user?.role === 'reader';
  const targetRec = recitations.find((r) => r.id === id) || null;

  if (!isAuthorized) {
    return (
      <div className="min-h-dvh flex flex-col">
        <ScreenHeader title="استوديو التزامن" backTo="/more" />
        <div className="max-w-lg mx-auto px-4 py-12 w-full">
          <EmptyState
            icon={<AlertCircle className="w-7 h-7 text-[var(--danger)]" />}
            title="الوصول مخصص للقارئ المعتمد"
            description="يتطلب فتح استوديو التزامن صلاحية قارئ معتمد."
            actionLabel="العودة للمزيد"
            onAction={() => navigate('/more')}
          />
        </div>
      </div>
    );
  }

  if (!targetRec) {
    return (
      <div className="min-h-dvh flex flex-col">
        <ScreenHeader title="استوديو التزامن" backTo="/studio" />
        <div className="max-w-lg mx-auto px-4 py-12 w-full">
          <EmptyState
            icon={<AlertCircle className="w-7 h-7 text-[var(--warning)]" />}
            title="التلاوة المطلوبة غير موجودة"
            description="قد تكون حُذفت أو لم يكتمل تحميل بياناتها بعد."
            actionLabel="العودة للاستوديو"
            onAction={() => navigate('/studio')}
          />
        </div>
      </div>
    );
  }

  return (
    <SyncStudioWorkspace
      isOpen={true}
      embedded={true}
      recitation={targetRec}
      settings={settings}
      currentUserId={user?.uid}
      onClose={() => navigate('/studio')}
      onSaved={() => {}}
    />
  );
};
