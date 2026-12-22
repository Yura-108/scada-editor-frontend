import { Banner } from '@/shared/ui/Banner';
import { toast } from 'sonner';
import { RustHistoryDialog } from '@/core/project';
import { settingsVersions, settingsPreview, restoreSettings } from '../../api/rustSettingsHistory';

type Props = {
  id: number;
  current: number;
  prefix: string;
  allowed: () => boolean;
  onSaved?: () => void;
  back: () => void;
  close: () => void;
};
export function RustSettingsHistory({ id, current, prefix, allowed, onSaved, back, close }: Props) {
  return (
    <RustHistoryDialog
      title="История настроек"
      description={'Проект №' + id}
      returnLabel="К настройкам"
      current={current}
      scope={['settings', id]}
      back={back}
      versions={(before) => settingsVersions(id, before)}
      load={(selection) => settingsPreview(id, selection)}
      confirmation={(source, doc) => ({
        title: 'Восстановить настройки из версии №' + source + '?',
        description:
          'В проекте №' +
          id +
          ' появится новая версия настроек. Текущая версия №' +
          current +
          ' останется в истории. Префикс адресов — ' +
          (doc.addressPrefix || 'не задан') +
          '.',
      })}
      restore={async (source) => {
        const created = await restoreSettings(id, source, current, allowed);
        toast.success('Настройки восстановлены. Создана версия №' + created);
        close();
        onSaved?.();
      }}
      render={(doc) => (
        <>
          <p className="break-all">Префикс адресов — {doc.addressPrefix || 'не задан'}</p>
          {(doc.addressPrefix ?? '') !== prefix && (
            <Banner tone="warning">
              Префикс изменится. Проверьте доступность ветки перед восстановлением.
            </Banner>
          )}
          <pre className="max-h-[32vh] overflow-auto rounded-md bg-muted p-3 text-sm whitespace-pre-wrap break-all">
            {JSON.stringify(doc, null, 2)}
          </pre>
        </>
      )}
    />
  );
}
