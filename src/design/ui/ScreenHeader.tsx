import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router';
import { IconButton } from './IconButton';

export interface ScreenHeaderProps {
  title: string;
  backTo?: string;
  onBack?: () => void;
  action?: React.ReactNode;
  className?: string;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  backTo,
  onBack,
  action,
  className = '',
}) => {
  const navigate = useNavigate();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (backTo) {
      navigate(backTo);
      return;
    }
    navigate(-1);
  };

  return (
    <header
      className={`sticky top-0 z-20 bg-[var(--glass)] backdrop-blur-md border-b border-[var(--line)] pt-safe ${className}`}
    >
      <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          {(onBack || backTo) && (
            <IconButton label="رجوع" variant="ghost" onClick={handleBack}>
              <ChevronRight className="w-5 h-5" />
            </IconButton>
          )}
          <h1 className="font-amiri text-lg sm:text-xl font-bold text-[var(--ink)] truncate">
            {title}
          </h1>
        </div>
        {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
      </div>
    </header>
  );
};
