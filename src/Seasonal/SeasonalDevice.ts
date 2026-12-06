import {NativeModules} from 'react-native';

export const MINIMUM_SEASONAL_MEMORY_BYTES = 4_000_000_000;
export const SEASONAL_MEMORY_NOTICE = 'Для сезонных анимаций необходимо не менее 4 ГБ оперативной памяти!';

export const supportsSeasonalEffects = (totalMemory: unknown = NativeModules.MpeiDeviceMemory?.totalMemory): boolean =>
  typeof totalMemory === 'number' && Number.isFinite(totalMemory) && totalMemory >= MINIMUM_SEASONAL_MEMORY_BYTES;
