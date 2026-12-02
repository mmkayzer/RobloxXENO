import { requireOptionalNativeModule } from 'expo';

export type AnalyzeResult = {
  /** Text recognized by Apple Vision (lines joined with \n). */
  text: string;
  /** 256-bit difference hash, 64 hex chars. */
  hash: string;
  width: number;
  height: number;
};

type Native = { analyzeAsync(assetId: string): Promise<AnalyzeResult> };

const native = requireOptionalNativeModule<Native>('ScreenBoxVision');

/** true only in a build that contains the native module (not in Expo Go, not on web). */
export const isVisionAvailable = native != null;

export async function analyzeAsset(assetId: string): Promise<AnalyzeResult> {
  if (!native) throw new Error('ScreenBoxVision native module is not available in this build');
  return native.analyzeAsync(assetId);
}
