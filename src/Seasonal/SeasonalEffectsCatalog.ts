export const SEASONAL_EFFECTS = [
  {id: 'autumn', kind: 'season', title: 'Осень', description: 'Красные и янтарные листья'},
  {id: 'winter', kind: 'season', title: 'Зима', description: 'Снежинки двух форм'},
  {id: 'spring', kind: 'season', title: 'Весна', description: 'Розовые и белые лепестки сакуры'},
  {id: 'halloween', kind: 'holiday', title: 'Хэллоуин', description: 'Тыквы и редкие призраки'},
  {id: 'new-year', kind: 'holiday', title: 'Новый год и Рождество', description: 'Снежинки, звёзды, шапки Санты и наряженные ёлочки'},
  {id: 'valentine', kind: 'holiday', title: 'День святого Валентина', description: 'Сердечки и редкие купидоны'},
  {id: 'easter', kind: 'holiday', title: 'Пасха', description: 'Крашеные яйца и редкие кролики'},
] as const;

export type SeasonalEffect = typeof SEASONAL_EFFECTS[number];
export type SeasonalEffectId = SeasonalEffect['id'];
export type SeasonalHolidayId = Extract<SeasonalEffect, {kind: 'holiday'}>['id'];

export const isSeasonalHoliday = (id: unknown): id is SeasonalHolidayId =>
  SEASONAL_EFFECTS.some(effect => effect.kind === 'holiday' && effect.id === id);
