import { RefreshCw, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface UpdatePromptProps {
  applying: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}

export function UpdatePrompt({ applying, onUpdate, onDismiss }: UpdatePromptProps) {
  const { t } = useI18n();
  return (
    <div className="update-prompt">
      <span className="update-prompt-text" role="status" aria-live="polite">
        {t('update.ready')}
      </span>
      <button type="button" className="update-prompt-action" onClick={onUpdate} disabled={applying}>
        <RefreshCw size={14} className={applying ? 'update-prompt-spin' : undefined} aria-hidden="true" />
        <span>{applying ? t('update.updating') : t('update.action')}</span>
      </button>
      <button
        type="button"
        className="update-prompt-dismiss"
        onClick={onDismiss}
        aria-label={t('update.later')}
        title={t('update.later')}
        disabled={applying}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
