import { createContext, useContext } from 'react';
import type { Settings, Topic } from './lib/types';

export interface AppData {
  topics: Topic[];
  settings: Settings;
  reloadSettings: () => Promise<void>;
  email: string;
}

export const DataContext = createContext<AppData | null>(null);
export const useData = () => {
  const d = useContext(DataContext);
  if (!d) throw new Error('No app data');
  return d;
};
