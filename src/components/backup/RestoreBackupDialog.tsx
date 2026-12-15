import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { formatDateTime } from '@/utils/formatDate';

interface RestoreBackupDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  backupInfo?: {
    fileName?: string;
    createdAt?: string;
    fileSize?: number;
  };
  isLoading?: boolean;
}

export const RestoreBackupDialog: React.FC<RestoreBackupDialogProps> = ({
  open,
  onClose,
  onConfirm,
  backupInfo,
  isLoading = false,
}) => {
  const [confirmText, setConfirmText] = useState('');

  useEffect(() => {
    if (!open) setConfirmText('');
  }, [open]);

  const isConfirmed = confirmText === 'RESTORE';

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        dir="ltr"
        className="max-w-lg rounded-xl bg-white border border-slate-300 shadow-lg text-left"
      >
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-red-600">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>Restaurer une sauvegarde</span>
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600 leading-relaxed pt-2">
            <strong>Avertissement :</strong> cette opération va{' '}
            <strong>remplacer les données actuelles</strong> par le contenu de cette sauvegarde.
            <br />
            Une sauvegarde de sécurité sera automatiquement créée avant la restauration.
          </DialogDescription>
        </DialogHeader>

        {backupInfo && (
          <div className="bg-amber-50 border border-amber-300 rounded-lg p-3.5 text-sm space-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-slate-700">Fichier :</span>
              <span className="font-semibold font-mono text-slate-800 truncate">
                {backupInfo.fileName}
              </span>
            </div>
            {backupInfo.createdAt && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-700">Date :</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {formatDateTime(backupInfo.createdAt, 'fr')}
                </span>
              </div>
            )}
            {typeof backupInfo.fileSize === 'number' && backupInfo.fileSize > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-700">Taille :</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {(backupInfo.fileSize / 1024 / 1024).toFixed(2)} MB
                </span>
              </div>
            )}
          </div>
        )}

        <div className="space-y-2 pt-2">
          <Label htmlFor="confirm-restore" className="text-sm font-medium text-slate-800">
            Pour confirmer, saisissez{' '}
            <code className="bg-red-100 text-red-700 border border-red-300 px-1.5 py-0.5 rounded font-mono text-xs">
              RESTORE
            </code>{' '}
            ci-dessous :
          </Label>
          <Input
            id="confirm-restore"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="RESTORE"
            className="h-11 font-mono rounded-lg bg-white border-slate-300 text-slate-900 placeholder:text-slate-600"
            dir="ltr"
            autoComplete="off"
          />
        </div>

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isLoading}
            className="h-11 rounded-lg border-slate-300 text-slate-700 hover:bg-slate-100"
          >
            Annuler
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={!isConfirmed || isLoading}
            className="h-11 rounded-lg bg-red-600 hover:bg-red-700 text-white flex items-center gap-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Restauration en cours...</span>
              </>
            ) : (
              <>
                <RotateCcw className="w-4 h-4" />
                <span>Confirmer la restauration</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default RestoreBackupDialog;
