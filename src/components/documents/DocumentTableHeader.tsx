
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
        <TableHead className="text-start font-semibold text-slate-800 text-xs xl:text-sm px-2.5 py-2 xl:px-4 xl:py-3 w-[115px] whitespace-nowrap">
          {translations.serialNumber}
        </TableHead>
        <TableHead className="text-start font-semibold text-slate-800 text-xs xl:text-sm px-2.5 py-2 xl:px-4 xl:py-3 min-w-[200px] max-w-[320px]">
          {translations.subject}
        </TableHead>
        <TableHead className="text-start font-semibold text-slate-800 text-xs xl:text-sm px-2.5 py-2 xl:px-4 xl:py-3 w-[125px] whitespace-nowrap">
          {type === 'incoming' ? 'تاريخ الوصول' : 'تاريخ الإصدار'}
        </TableHead>
        <TableHead className="text-start font-semibold text-slate-800 text-xs xl:text-sm px-2.5 py-2 xl:px-4 xl:py-3 min-w-[130px] max-w-[180px] whitespace-nowrap">
          {translations.source}
        </TableHead>
        {type === 'incoming' && (
          <>
            <TableHead className="text-start font-semibold text-slate-800 text-xs xl:text-sm px-2.5 py-2 xl:px-4 xl:py-3 w-[140px] whitespace-nowrap">
              النشاط
            </TableHead>
            <TableHead className="text-start font-semibold text-slate-800 text-xs xl:text-sm px-2.5 py-2 xl:px-4 xl:py-3 w-[120px] whitespace-nowrap">
              {translations.responsible}
            </TableHead>
          </>
        )}
        {type === 'outgoing' && (
          <TableHead className="text-start font-semibold text-slate-800 text-xs xl:text-sm px-2.5 py-2 xl:px-4 xl:py-3 min-w-[130px] max-w-[180px] whitespace-nowrap">
            {translations.assignedTo}
          </TableHead>
        )}
        <TableHead className="sticky end-0 z-20 bg-slate-100 text-center font-semibold text-slate-800 text-xs xl:text-sm px-2.5 py-2 xl:px-4 xl:py-3 whitespace-nowrap border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)]">
          {translations.actions}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
};

export default DocumentTableHeader;
