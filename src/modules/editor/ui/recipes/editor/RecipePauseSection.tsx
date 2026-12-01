import React, { type Dispatch, type SetStateAction } from 'react';
import { coerceActionValue } from '../../../lib/recipeValidation';
import type { RecipeStepAction, RecipeTag } from '@/core/project';
import { sectionTitle } from './styles';
import { TagWriteRow } from './TagWriteRow';

/**
 * Безопасное состояние на паузе — поле рецепта, а не шага: оно одно на всю процедуру.
 * Пусто — допустимо: пауза остановит продвижение по шагам, но ничего в ПЛК не запишет.
 */
export function RecipePauseSection({
  tags,
  pauseAction,
  setPauseAction,
}: {
  tags: RecipeTag[];
  pauseAction: RecipeStepAction[];
  setPauseAction: Dispatch<SetStateAction<RecipeStepAction[]>>;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className={sectionTitle}>Безопасное состояние на паузе ({pauseAction.length})</span>
        <button
          type="button"
          className="text-xs text-primary hover:underline disabled:opacity-40"
          disabled={tags.length === 0}
          title={tags.length === 0 ? 'Сначала добавьте теги рецепта' : undefined}
          onClick={() =>
            setPauseAction((prev) => [
              ...prev,
              { tag: tags[0].name, value: coerceActionValue('', tags[0].value_type) },
            ])
          }
        >
          + запись тега
        </button>
      </div>

      <p className="text-xs text-muted-foreground">
        Что записать, когда рецепт приостанавливается вручную или из-за аварии. Обычно это остановка
        подачи и нагрева; клапаны сюда не включают, чтобы пауза не сливала контур. При снятии паузы
        к значениям текущего шага вернутся <b>только</b> перечисленные здесь теги — остальное шаг не
        переприменяет.
      </p>

      {pauseAction.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">
          Пусто — пауза остановит продвижение по шагам, но ничего в ПЛК не запишет.
        </p>
      ) : (
        pauseAction.map((action, ai) => (
          <TagWriteRow
            key={ai}
            action={action}
            tags={tags}
            onChange={(next) => setPauseAction((prev) => prev.map((a, i) => (i === ai ? next : a)))}
            onRemove={() => setPauseAction((prev) => prev.filter((_, i) => i !== ai))}
          />
        ))
      )}
    </section>
  );
}
