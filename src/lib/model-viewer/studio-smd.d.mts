import type { StudioModel } from './studio-model.mjs';

export interface StudioSmdSelection {
  /** Submodel index per body part. Unspecified entries use the first submodel. */
  bodygroups?: readonly (number | undefined)[] | Uint16Array;
  skin?: number;
}
export interface StudioSmdPose {
  blend?: readonly [number, number] | readonly number[];
  blendIndex?: number;
  controllers?: readonly (number | undefined)[] | Float32Array;
  mouth?: number;
}
export interface StudioSmdReferenceOptions extends StudioSmdSelection, StudioSmdPose {
  /** Defaults to the model's rest sample; -1 explicitly selects it. */
  sequence?: number;
  frame?: number;
}
export interface StudioSmdSequenceOptions extends StudioSmdPose {
  /** Zero-based source frames; exported SMD time starts at 0. */
  startFrame?: number;
  endFrame?: number;
  maxFrames?: number;
}
export interface StudioSmdMaterial {
  textureIndex: number;
  sourceName: string;
  /** Safe BMP filename that also appears in the SMD triangle section. */
  name: string;
  width: number;
  height: number;
}
export const STUDIO_SMD_LIMITS: Readonly<Record<'frames' | 'poseRows' | 'triangles' | 'textBytes', number>>;
export function studioSmdMaterials(model: StudioModel, options?: StudioSmdSelection): StudioSmdMaterial[];
export function inspectStudioSmdReference(model: StudioModel, options?: StudioSmdSelection): {
  triangles: number;
  materials: StudioSmdMaterial[];
  normalBoneMismatches: number;
};
export function exportStudioReferenceSmd(model: StudioModel, options?: StudioSmdReferenceOptions): string;
export function exportStudioSequenceSmd(model: StudioModel, sequenceIndex: number, options?: StudioSmdSequenceOptions): string;
export function studioSmdStarterQc(model: StudioModel, options?: { name?:string; sequenceIndices?:readonly number[] }): {
  qc: string;
  referenceFile: string;
  modelFile: string;
  sequences: { index:number; name:string; file:string }[];
};
