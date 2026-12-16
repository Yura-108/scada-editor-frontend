import { useState } from 'react';
import { Banner } from '@/shared/ui/Banner';
import type { SkippedScene } from '@/shared/contracts/rust/SkippedScene';
import type { UpgradeReport } from '@/shared/contracts/rust/UpgradeReport';

function SkippedDetails({ scene, single }: { scene: SkippedScene; single: boolean }) {
  // До 1000 ошибок на каждую из 1000 схем. Создаём строки только при раскрытии.
  const [open, setOpen] = useState(single);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">
        {scene.name} (№{scene.id}) · ошибок: {scene.errors.length}
      </summary>
      {open && (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {scene.errors.map(({ field, message }, index) => (
            <li key={index}>
              {field && (
                <>
                  <code className="text-xs">{field}</code> —{' '}
                </>
              )}
              {message}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

export function RustUpgradeReport({ report }: { report: UpgradeReport }) {
  const { scenes, skipped, droppedArgs } = report;
  if (!skipped.length && !scenes.length && !droppedArgs.length)
    return <p role="status">Изменений нет</p>;
  return (
    <div className="space-y-4 wrap-anywhere">
      {skipped.length > 0 && (
        <>
          <Banner
            tone="warning"
            title={
              <span className="text-foreground">
                {scenes.length
                  ? 'Шаблон обновлён не во всех схемах'
                  : 'Не удалось обновить ни одну схему'}
              </span>
            }
          >
            Обновлено схем: {scenes.length}. Пропущено: {skipped.length}. Пропущенные схемы остались
            без изменений.
          </Banner>
          <section className="space-y-2">
            <h3 className="font-medium">Пропущенные схемы</h3>
            {skipped.map((scene) => (
              <SkippedDetails key={scene.id} scene={scene} single={skipped.length === 1} />
            ))}
          </section>
        </>
      )}
      {scenes.length > 0 && (
        <section>
          <h3 className="font-medium">Обновлённые схемы</h3>
          <ul className="list-disc space-y-1 pl-5">
            {scenes.map((scene) => (
              <li key={scene.id}>
                {scene.name} · версия {scene.versionNo} · экземпляров: {scene.instances}
              </li>
            ))}
          </ul>
        </section>
      )}
      {droppedArgs.length > 0 && (
        <section>
          <h3 className="font-medium">Удалённые аргументы</h3>
          <ul className="list-disc pl-5">
            {droppedArgs.map((row, index) => (
              <li key={index}>
                Схема {row.sceneId}, экземпляр {row.instance} · {row.param}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
