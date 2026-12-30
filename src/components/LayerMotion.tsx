import { createContext, useContext } from 'react';

export const LayerMotion = createContext({ index: 0, exiting: false, replacing: false, covered: false });
export const useLayerMotion = () => useContext(LayerMotion);
export const layerZ = (index: number) => 40 + Math.min(index, 12) * 2;
