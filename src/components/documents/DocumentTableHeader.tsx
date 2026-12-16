
import React from 'react';
import { TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface DocumentTableHeaderProps {
  type: 'incoming' | 'outgoing';
  translations: {
    serialNumber: string;
    subject: string;
    date: string;
    source: string;
    responsible: string;
    assignedTo: string;
    actions: string;
  };
}

const DocumentTableHeader: React.FC<DocumentTableHeaderProps> = ({ type, translations }) => {
  return (
    <TableHeader>
      <TableRow className="bg-slate-100 border-b border-slate-300 hover:bg-slate-100">
        <TableHead className="text-start font-semibold text-slate-800 text-[11px] xl:text-xs px-2 py-2 xl:px-3 xl:py-2.5 w-[105px] 2xl:w-[115px] whitespace-nowrap">
          {translations.serialNumber}
        </TableHead>
        <TableHead className="text-start font-semibold text-slate-800 text-[11px] xl:text-xs px-2 py-2 xl:px-3 xl:py-2.5 min-w-[175px] max-w-[240px] xl:max-w-[300px] 2xl:max-w-[340px]">
          {translations.subject}
        </TableHead>
        <TableHead className="text-start font-semibold text-slate-800 text-[11px] xl:text-xs px-2 py-2 xl:px-3 xl:py-2.5 w-[110px] 2xl:w-[125px] whitespace-nowrap">
          {type === 'incoming' ? 'تاريخ الوصول' : 'تاريخ الإصدار'}
        </TableHead>
        <TableHead className="text-start font-semibold text-slate-800 text-[11px] xl:text-xs px-2 py-2 xl:px-3 xl:py-2.5 min-w-[115px] max-w-[150px] 2xl:min-w-[130px] 2xl:max-w-[180px] whitespace-nowrap">
          {translations.source}
        </TableHead>
        {type === 'incoming' && (
          <>
            <TableHead className="text-start font-semibold text-slate-800 text-[11px] xl:text-xs px-2 py-2 xl:px-3 xl:py-2.5 min-w-[120px] whitespace-nowrap">
              النشاط
            </TableHead>
            <TableHead className="text-start font-semibold text-slate-800 text-[11px] xl:text-xs px-2 py-2 xl:px-3 xl:py-2.5 min-w-[135px] whitespace-nowrap">
              {translations.responsible}
            </TableHead>
          </>
        )}
        {type === 'outgoing' && (
          <TableHead className="text-start font-semibold text-slate-800 text-[11px] xl:text-xs px-2 py-2 xl:px-3 xl:py-2.5 min-w-[135px] max-w-[170px] whitespace-nowrap">
            {translations.assignedTo}
          </TableHead>
        )}
        <TableHead className="sticky end-0 z-20 bg-slate-100 text-center font-semibold text-slate-800 text-[11px] xl:text-xs px-2 py-2 xl:px-3 xl:py-2.5 whitespace-nowrap border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)]">
          {translations.actions}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
};

export default DocumentTableHeader;
