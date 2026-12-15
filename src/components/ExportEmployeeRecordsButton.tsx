import React, { useState } from 'react';
import { excelExportService, ExportResult } from '../services/excelExportService';

interface ExportEmployeeRecordsButtonProps {
  businessCode: string;
  className?: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'compact';
  onSuccess?: (result: ExportResult) => void;
  onError?: (err: Error) => void;
}

export const ExportEmployeeRecordsButton: React.FC<ExportEmployeeRecordsButtonProps> = ({
  businessCode,
  className = '',
  variant = 'outline',
  onSuccess,
  onError
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleExport = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isExporting) return;

    if (!businessCode) {
      alert('Authenticated business code is required to export employee records.');
      return;
    }

    try {
      setIsExporting(true);
      setStatusMessage('Querying Supabase database...');

      // Executes fresh authoritative queries against Supabase
      const result = await excelExportService.exportEmployeeRecords(businessCode);

      setStatusMessage(`Downloaded ${result.filename}!`);
      setTimeout(() => setStatusMessage(null), 4000);

      if (onSuccess) {
        onSuccess(result);
      }
    } catch (err: any) {
      console.error('[ExportEmployeeRecordsButton] Export failed:', err);
      const msg = err?.message || 'Failed to export employee records from Supabase.';
      alert(msg);
      if (onError) {
        onError(err);
      }
    } finally {
      setIsExporting(false);
    }
  };

  if (variant === 'compact') {
    return (
      <button
        onClick={handleExport}
        disabled={isExporting}
        title="Export Employee Records (.xlsx) from Supabase"
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-xs border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isExporting 
            ? 'bg-emerald-50 text-emerald-800 border-emerald-300' 
            : 'bg-surface text-on-surface hover:bg-surface-container-high border-outline-variant/30 text-primary'
        } ${className}`}
      >
        {isExporting ? (
          <>
            <span className="material-symbols-outlined text-[16px] animate-spin text-emerald-600">sync</span>
            <span>Querying Supabase...</span>
          </>
        ) : (
          <>
            <span className="text-[14px]">📊</span>
            <span>Export Excel</span>
          </>
        )}
      </button>
    );
  }

  if (variant === 'primary') {
    return (
      <button
        onClick={handleExport}
        disabled={isExporting}
        title="Export authoritative employee records directly from Supabase"
        className={`w-full sm:w-auto h-11 px-5 rounded-xl font-bold flex items-center justify-center gap-2 transition-all shadow-sm bg-primary text-on-primary hover:bg-primary/95 active:scale-98 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        {isExporting ? (
          <>
            <span className="material-symbols-outlined text-[18px] animate-spin">sync</span>
            <span className="text-sm">Exporting from Supabase...</span>
          </>
        ) : (
          <>
            <span className="text-base">📊</span>
            <span className="text-sm">Export Employee Records</span>
          </>
        )}
      </button>
    );
  }

  // Default outline variant
  return (
    <button
      onClick={handleExport}
      disabled={isExporting}
      title="Export authoritative employee and attendance records from Supabase to Excel"
      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all border shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        isExporting
          ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
          : 'bg-surface-container-lowest text-on-surface hover:bg-surface-container-low border-outline-variant/30 text-primary hover:border-primary/40'
      } ${className}`}
    >
      {isExporting ? (
        <>
          <span className="material-symbols-outlined text-[18px] animate-spin text-emerald-600">sync</span>
          <span className="font-semibold text-emerald-900">Querying Supabase...</span>
        </>
      ) : (
        <>
          <span className="text-base">📊</span>
          <span className="font-bold">Export Employee Records</span>
        </>
      )}
    </button>
  );
};

export default ExportEmployeeRecordsButton;
