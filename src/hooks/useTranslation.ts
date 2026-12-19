import { useCallback, useSyncExternalStore } from 'react';
import {
  getLanguage,
  setLanguage,
  subscribeLanguage,
  t,
  type Language,
} from '../lib/i18n';

const subscribe = subscribeLanguage;
const getSnapshot = () => getLanguage();

/**
 * 读取当前界面语言，并在语言切换时重新渲染组件。
 *
 * 为什么不用 useState：语言改变时只需要触发一次重渲染，
 * useSyncExternalStore 能在外部事件（setLanguage）与 React 状态之间保持一致。
 */
export function useTranslation() {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const changeLanguage = useCallback((next: Language) => {
    setLanguage(next);
  }, []);

  return { lang, changeLanguage, t };
}