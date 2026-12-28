import type { MonitorMenu } from '@/shared/contracts/rust/MonitorMenu';
import { monitorMenuStyles, readMonitorMenu } from './monitorMenu';

// Общая геометрия для предпросмотра в редакторе и меню оператора.
// Высота — минимум. Длинные подписи могут занимать несколько строк.
export function rustMonitorMenuStyles(value?: MonitorMenu) {
  const settings = readMonitorMenu(value);
  const styles = monitorMenuStyles(settings);
  if (!settings) return styles;
  return {
    ...styles,
    item: {
      ...styles.item,
      ...(settings.fontSize ? { lineHeight: 1.35 } : {}),
      ...(settings.itemHeight ? { display: 'flex', alignItems: 'center', paddingBlock: 2 } : {}),
    },
  };
}
