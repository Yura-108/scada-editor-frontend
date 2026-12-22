import { DeviceParamsLayoutType } from '../../types/nodeTypes';
import { useModalStore } from '@/shared/ui/dialog/modalStore';
import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Select } from '@/shared/ui/field/Select';
import { useCloseModal } from '@/shared/ui/dialog/useCloseModal';
import { DialogBody, DialogFooter, DialogHeader } from '@/shared/ui/dialog/DialogParts';
import { addParam } from '../../model/deviceActions';
import { getParamTypes } from '../../model/deviceDictionaries';
import { useDeviceSelection } from '../../model/deviceSelectionStore';

interface Props {
  onLoadAction: (param: {
    id: number;
    value: string;
    parentKey: string;
  }) => Promise<string | undefined>;
  paramTypesList: DeviceParamsLayoutType[];
}

export function ChooseParamTypeContent({ onLoadAction, paramTypesList }: Props) {
  const closeModal = useCloseModal();
  const { selectedDevice } = useDeviceSelection.getState();

  // Состояния для селекта и инпута
  const [selectedValue, setSelectedValue] = useState<string>(paramTypesList[0].id);
  const [inputValue, setInputValue] = useState<string>('');

  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const handleConfirm = async () => {
    if (!selectedDevice) return;
    if (!inputValue.trim()) return; // Проверка на пустую строку

    const newParam = {
      id: Number(selectedValue),
      value: inputValue,
      parentKey: selectedDevice,
    };

    setSaving(true);
    try {
      const message = await onLoadAction(newParam);
      if (message) setError(message);
      else closeModal();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader
        title="Создание параметра"
        description="Выберите тип параметра и введите значение."
      />

      <DialogBody className="space-y-5">
        <Field label="Тип параметра">
          <Select
            defaultValue={selectedValue}
            disabled={saving}
            onValueChange={(next) => {
              setSelectedValue(next);
              setError(undefined);
            }}
            placeholder="Выберите тип..."
            options={paramTypesList.map((paramType) => ({
              value: paramType.id,
              label: paramType.name,
            }))}
          />
        </Field>
        <Field label="Значение параметра" error={error}>
          <Input
            disabled={saving}
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              setError(undefined);
            }}
            placeholder="Введите текст..."
          />
        </Field>
      </DialogBody>

      {/* Кнопки внизу */}
      <DialogFooter>
        <Button onClick={closeModal}>Отмена</Button>
        <Button variant="primary" onClick={handleConfirm} disabled={saving || !inputValue.trim()}>
          Выбрать
        </Button>
      </DialogFooter>
    </>
  );
}

export function openChooseParamTypeModal() {
  const { openModal } = useModalStore.getState();
  const paramsTypes = getParamTypes();

  if (paramsTypes.length > 0) {
    openModal(<ChooseParamTypeContent onLoadAction={addParam} paramTypesList={paramsTypes} />, {
      size: 'md',
      closeOnOverlay: false,
    });
  }
}
