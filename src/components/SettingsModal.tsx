import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Settings, Upload, X } from 'lucide-react';
import type { AppConfig } from '../types/crypto.ts';

interface SettingsModalProps {
  open: boolean;
  configSnapshot: Omit<AppConfig, 'updatedAt'>;
  onClose: () => void;
  onRestoreBackup: (rawConfig: unknown) => Promise<boolean>;
}

type SettingsTab = 'geral';

export function SettingsModal({
  open,
  configSnapshot,
  onClose,
  onRestoreBackup,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('geral');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [restoring, setRestoring] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatusMessage(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const handleDownloadBackup = () => {
    try {
      const payload = {
        ...configSnapshot,
        updatedAt: Date.now(),
        exportedAt: new Date().toISOString(),
        backupVersion: 1,
      };
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `criptomonitor-backup-${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setStatusMessage({
        type: 'success',
        text: 'Backup gerado e baixado com sucesso.',
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Não foi possível gerar o arquivo de backup.',
      });
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoring(true);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const ok = await onRestoreBackup(parsed);
      if (ok) {
        setStatusMessage({
          type: 'success',
          text: 'Backup restaurado com sucesso! Todas as configurações e dados foram carregados.',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: 'Arquivo de backup inválido ou incompatível.',
        });
      }
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Erro ao ler o arquivo JSON de backup.',
      });
    } finally {
      setRestoring(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="flex max-h-[90vh] w-full max-w-[460px] flex-col overflow-hidden rounded-md border border-[#3F3F46]/70 bg-[#121215] shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#27272A] bg-[#18181B] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#3B82F6]/30 bg-[#3B82F6]/12 text-[#60A5FA]">
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h2
              id="settings-modal-title"
              className="truncate text-sm font-semibold text-[#F4F4F5]"
            >
              Configurações
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Abas de configurações"
          className="flex items-center gap-1 border-b border-[#27272A] bg-[#141418] px-4 pt-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'geral'}
            onClick={() => setActiveTab('geral')}
            className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
              activeTab === 'geral'
                ? 'border-[#3B82F6] text-[#F4F4F5]'
                : 'border-transparent text-[#71717A] hover:text-[#E4E4E7]'
            }`}
          >
            Geral
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeTab === 'geral' && (
            <div className="flex flex-col gap-3">
              <div className="rounded border border-[#27272A] bg-[#18181B] p-3.5">
                <h3 className="text-xs font-semibold text-[#F4F4F5]">
                  Backup dos dados e configurações
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-[#A1A1AA]">
                  Exporte uma cópia completa das suas moedas, portfólio, alertas, indicadores e
                  desenhos do gráfico para restaurar quando precisar.
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    className="inline-flex h-8 items-center gap-1.5 rounded border border-[#3B82F6] bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Fazer Backup
                  </button>

                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded border border-[#27272A] bg-[#121215] px-3.5 text-xs font-medium text-[#E4E4E7] transition-colors hover:border-[#3F3F46] hover:bg-[#202026] disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                    {restoring ? 'Restaurando...' : 'Carregar Backup'}
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => void handleFileSelected(e)}
                    className="hidden"
                    aria-label="Selecionar arquivo de backup JSON"
                  />
                </div>
              </div>

              {statusMessage && (
                <div
                  role="status"
                  className={`flex items-center gap-2 rounded border px-3 py-2 text-xs ${
                    statusMessage.type === 'success'
                      ? 'border-[#84A93C]/40 bg-[#84A93C]/10 text-[#A3BE67]'
                      : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#F87171]'
                  }`}
                >
                  {statusMessage.type === 'success' && (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{statusMessage.text}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
