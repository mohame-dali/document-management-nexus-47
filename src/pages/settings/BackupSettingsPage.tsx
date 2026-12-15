import React from 'react';
import BackupManagementPanel from '@/components/settings/BackupManagementPanel';

const BackupSettingsPage: React.FC = () => {
  return (
    <div className="w-full max-w-[1200px] mx-auto p-4 sm:p-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-xs">
        <BackupManagementPanel standalone />
      </div>
    </div>
  );
};

export default BackupSettingsPage;
