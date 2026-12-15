import React, { useState } from 'react';
import { usePWAInstall } from '../utils/usePWAInstall';
import { Download, Smartphone } from 'lucide-react';
import { IOSInstallModal } from './IOSInstallModal';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'primary' | 'outline' | 'ghost' | 'header';
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  variant = 'primary',
  label = 'Install App',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);

  // If already running as an installed PWA, hide install button
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSModal(true);
    } else {
      // General browser fallback or trigger install
      const success = await install();
      if (!success) {
        setShowIOSModal(true);
      }
    }
  };

  const getVariantStyles = () => {
    switch (variant) {
      case 'header':
        return 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/60 transition shadow-xs';
      case 'outline':
        return 'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border-2 border-blue-600 text-blue-600 hover:bg-blue-50 transition shadow-xs';
      case 'ghost':
        return 'inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 transition';
      case 'primary':
      default:
        return 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/25 transition active:scale-95';
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`${getVariantStyles()} ${className}`}
        aria-label="Install Business & Wages app"
      >
        {isIOS ? (
          <Smartphone className="w-4 h-4 shrink-0" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span>{isIOS ? 'Install on iOS' : label}</span>
      </button>

      <IOSInstallModal isOpen={showIOSModal} onClose={() => setShowIOSModal(false)} />
    </>
  );
};
