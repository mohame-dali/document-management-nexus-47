
import React from 'react';
import { IncomingDocument, OutgoingDocument } from '@/types';
import { TableCell, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { FileInput, FileOutput, Clock, AlertTriangle, Activity } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatShortDate, formatShortDayMonth } from '@/utils/formatDate';
import DocumentActions from './DocumentActions';
import { getActivityUrgency } from '@/utils/activityUtils';

interface DocumentTableRowProps {
  doc: IncomingDocument | OutgoingDocument;
  type: 'incoming' | 'outgoing';
  index: number;
  onMouseEnter: (docId: string, event: React.MouseEvent) => void;
  onMouseLeave: () => void;
  translations: {
    documentDetails: string;
    serialNumber: string;
    date: string;
    source: string;
    type: string;
    subject: string;
    responsible: string;
    assignedTo: string;
    viewFullDetails: string;
    downloadPDF: string;
  };
}

const DocumentTableRow: React.FC<DocumentTableRowProps> = ({
  doc,
  type,
  index,
  onMouseEnter,
  onMouseLeave,
  translations
}) => {
  const navigate = useNavigate();

  const isIncomingDocument = (doc: IncomingDocument | OutgoingDocument): doc is IncomingDocument => {
    return type === 'incoming';
  };

  // Get activity urgency for incoming documents
  const activityUrgency = isIncomingDocument(doc) ? getActivityUrgency(doc) : null;

  const handleRowClick = () => {
    navigate(`/dashboard/${type}-documents/${doc._id}`);
  };

  const handleRowMouseEnter = (event: React.MouseEvent) => {
    // Only trigger preview if document has a scanned document
    if (doc.scannedDocument) {
      onMouseEnter(doc._id, event);
    }
  };

  // Determine row styling based on activity urgency
  const getRowClasses = () => {
    let baseClasses = `cursor-pointer transition-colors duration-150 ease-in-out hover:bg-slate-100 border-b border-slate-300 group ${
      index % 2 === 0 ? 'bg-white' : 'bg-slate-100'
    }`;

    if (activityUrgency) {
      baseClasses += ` ${activityUrgency.color} border-s-4 border-solid`;
    }

    return baseClasses;
  };

  return (
    <TableRow
      className={getRowClasses()}
      onMouseEnter={handleRowMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={handleRowClick}
    >
      <TableCell className="font-medium text-start px-2.5 py-2 xl:px-4 xl:py-3 w-[115px] tabular-nums whitespace-nowrap">
        <div className="flex items-center gap-2 justify-end">
          <div className="text-start">
            <div className="font-mono font-bold text-xs xl:text-sm text-slate-900 group-hover:text-primary transition-colors duration-200 tabular-nums whitespace-nowrap">
              <bdi dir="ltr">#{doc.serialNumber} / {doc.year}</bdi>
            </div>
          </div>
          <div className="flex-shrink-0 relative">
            {isIncomingDocument(doc) ? (
              <div className="p-1.5 xl:p-2 rounded-lg bg-blue-50 border border-blue-300 text-primary transition-colors duration-200">
                <FileInput className="h-4 w-4" />
              </div>
            ) : (
              <div className="p-1.5 xl:p-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-700 transition-colors duration-200">
                <FileOutput className="h-4 w-4" />
              </div>
            )}
            {/* Activity urgency indicator */}
            {activityUrgency && (
              <div className="absolute -top-1 -start-1 bg-white rounded-full p-0.5 shadow-xs">
                {activityUrgency.type === 'overdue' ? (
                  <AlertTriangle className="h-3 w-3 text-red-600" />
                ) : (
                  <Clock className="h-3 w-3 text-amber-600" />
                )}
              </div>
            )}
          </div>
        </div>
      </TableCell>
      
      <TableCell className="text-start px-2.5 py-2 xl:px-4 xl:py-3 min-w-[200px] max-w-[320px]">
        <div>
          <div
            className="font-medium text-xs xl:text-sm text-slate-900 line-clamp-2 mb-1.5 text-start leading-relaxed group-hover:text-primary transition-colors duration-200"
            title={doc.subject}
          >
            {doc.subject}
          </div>
          <div className="flex gap-1.5 flex-wrap justify-end">
            {doc.typeDocument && (
              <Badge variant="secondary" className="text-xs font-normal px-2.5 py-0.5 rounded-full">
                {doc.typeDocument}
              </Badge>
            )}
            {/* Activity urgency badge */}
            {activityUrgency && (
              <Badge className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${activityUrgency.badgeColor}`}>
                <Clock className="h-3 w-3 me-1" />
                {activityUrgency.label}
              </Badge>
            )}
            {/* Answer indicator for incoming documents */}
            {isIncomingDocument(doc) && doc.answer && (
              <Badge variant="success" className="text-xs font-medium px-2.5 py-0.5 rounded-full">
                <FileOutput className="h-3 w-3 me-1" />
                مُجاب
              </Badge>
            )}
          </div>
        </div>
      </TableCell>
      
      <TableCell className="text-start px-2.5 py-2 xl:px-4 xl:py-3 w-[125px] whitespace-nowrap tabular-nums">
        <div className="inline-block text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-300 tabular-nums">
          <bdi dir="ltr">
            {formatShortDate(isIncomingDocument(doc) ? doc.arrivalDate : doc.issueDate)}
          </bdi>
        </div>
      </TableCell>
      
      <TableCell className="text-start px-2.5 py-2 xl:px-4 xl:py-3 min-w-[130px] max-w-[180px]">
        <div
          className="text-xs xl:text-sm truncate font-normal text-slate-600 group-hover:text-slate-900 transition-colors duration-200"
          title={
            isIncomingDocument(doc)
              ? doc.source || 'غير معروف'
              : (doc as OutgoingDocument).source?.name || 'غير معروف'
          }
        >
          {isIncomingDocument(doc) 
            ? doc.source || 'غير معروف'
            : (doc as OutgoingDocument).source?.name || 'غير معروف'
          }
        </div>
      </TableCell>
      
      {/* Activity column for incoming documents */}
      {type === 'incoming' && (
        <TableCell className="text-start px-2.5 py-2 xl:px-4 xl:py-3 tabular-nums">
          {isIncomingDocument(doc) && doc.activity ? (
            <div className="flex items-center gap-1.5 justify-end bg-blue-50 px-2.5 py-1 rounded-full border border-blue-300 inline-flex">
              <Activity className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs truncate max-w-[120px] font-medium text-primary" title={doc.activity}>
                {doc.activity}
              </span>
              {doc.dateActivity && (
                <span className="text-[13px] text-primary/80 tabular-nums">
                  (<bdi dir="ltr">{formatShortDayMonth(doc.dateActivity)}</bdi>)
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-700 text-xs xl:text-sm font-medium">-</span>
          )}
        </TableCell>
      )}
      
      {type === 'incoming' && (
        <TableCell className="text-start px-2.5 py-2 xl:px-4 xl:py-3">
          {isIncomingDocument(doc) && doc.responsibleUser && typeof doc.responsibleUser === 'object' ? (
            <div className="text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-300 truncate inline-block">
              {doc.responsibleUser.username}
            </div>
          ) : (
            <span className="text-slate-700 text-xs xl:text-sm font-medium">-</span>
          )}
        </TableCell>
      )}
      
      {type === 'outgoing' && (
        <TableCell className="text-start px-2.5 py-2 xl:px-4 xl:py-3 min-w-[130px] max-w-[180px]">
          {!isIncomingDocument(doc) && (doc as OutgoingDocument).assignedTo && (doc as OutgoingDocument).assignedTo.length > 0 ? (
            <div className="flex gap-1.5 justify-end">
              <Badge variant="outline" className="text-xs max-w-[100px] truncate bg-purple-50/90 text-purple-800 border-purple-200/80 font-medium px-2.5 py-0.5 rounded-full">
                {(doc as OutgoingDocument).assignedTo[0]}
              </Badge>
              {(doc as OutgoingDocument).assignedTo.length > 1 && (
                <Badge variant="outline" className="text-xs bg-purple-50/90 text-purple-800 border-purple-200/80 font-medium px-2.5 py-0.5 rounded-full tabular-nums">
                  <bdi dir="ltr">+{(doc as OutgoingDocument).assignedTo.length - 1}</bdi>
                </Badge>
              )}
            </div>
          ) : (
            <span className="text-slate-700 text-xs xl:text-sm font-medium">-</span>
          )}
        </TableCell>
      )}
      
      <TableCell
        className={`sticky end-0 z-10 text-center px-2.5 py-2 xl:px-4 xl:py-3 border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] transition-colors duration-150 ${
          index % 2 === 0 ? 'bg-white' : 'bg-slate-100'
        } group-hover:bg-slate-100`}
      >
        <div onClick={(e) => e.stopPropagation()} className="transition-transform duration-200">
          <DocumentActions doc={doc} type={type} translations={translations} />
        </div>
      </TableCell>
    </TableRow>
  );
};

export default DocumentTableRow;
