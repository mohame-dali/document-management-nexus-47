import React from 'react';
import { Card } from '@/components/ui/card';

const MessageLoadingState: React.FC = () => {
  return (
    <Card className="p-6 bg-white border-slate-300 rounded-xl">
      <div className="animate-pulse space-y-4">
        <div className="h-4 bg-slate-200 rounded w-1/4" />
        <div className="h-4 bg-slate-200 rounded w-3/4" />
        <div className="h-20 bg-slate-200 rounded" />
      </div>
    </Card>
  );
};

export default MessageLoadingState;
