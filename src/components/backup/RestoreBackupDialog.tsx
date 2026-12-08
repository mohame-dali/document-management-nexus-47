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
        className="max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-lg text-left"
      >
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>Restaurer une sauvegarde</span>
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-2">
            <strong>Avertissement :</strong> cette opération va{' '}
            <strong>remplacer les données actuelles</strong> par le contenu de cette sauvegarde.
            <br />
            Une sauvegarde de sécurité sera automatiquement créée avant la restauration.
          </DialogDescription>
        </DialogHeader>

        {backupInfo && (
          <div className="bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/70 rounded-lg p-3.5 text-sm space-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-slate-700 dark:text-slate-300">Fichier :</span>
              <span className="font-semibold font-mono text-slate-800 dark:text-slate-100 truncate">
                {backupInfo.fileName}
              </span>
            </div>
            {backupInfo.createdAt && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-700 dark:text-slate-300">Date :</span>
                <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                  {formatDateTime(backupInfo.createdAt, 'fr')}
                </span>
              </div>
            )}
            {typeof backupInfo.fileSize === 'number' && backupInfo.fileSize > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-700 dark:text-slate-300">Taille :</span>
                <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                  {(backupInfo.fileSize / 1024 / 1024).toFixed(2)} MB
                </span>
              </div>
            )}
          </div>
        )}

        <div className="space-y-2 pt-2">
          <Label htmlFor="confirm-restore" className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Pour confirmer, saisissez{' '}
            <code className="bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200/70 dark:border-red-900/60 px-1.5 py-0.5 rounded font-mono text-xs">
              RESTORE
            </code>{' '}
            ci-dessous :
          </Label>
          <Input
            id="confirm-restore"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="RESTORE"
            className="h-11 font-mono rounded-lg bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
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
            className="h-11 rounded-lg border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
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
