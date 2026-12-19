export type StudioBytes = ArrayBuffer | ArrayBufferView;
export type StudioVec3 = [number, number, number];
export interface StudioBounds { min: StudioVec3; max: StudioVec3; }
export interface StudioBone {
  name:string; parent:number; flags:number; controllers:number[]; values:number[]; scales:number[];
}
export interface StudioController { bone:number; type:number; start:number; end:number; rest:number; index:number; }
export interface StudioHitbox extends StudioBounds { bone:number; group:number; }
export interface StudioAttachment { name:string; type:number; bone:number; origin:StudioVec3; vectors:StudioVec3[]; }
export interface StudioEvent { frame:number; event:number; type:number; options:string; }
export interface StudioSequenceGroup { name:string; filename:string; index:number; data:number; }
export interface StudioSequence extends StudioBounds {
  name:string; fps:number; flags:number; activity:number; activityWeight:number; frames:number; blends:number; group:number;
  motionType:number; motionBone:number; linearMovement:StudioVec3;
  blendTypes:[number,number]; blendStart:[number,number]; blendEnd:[number,number];
  entryNode:number; exitNode:number; nodeFlags:number; nextSequence:number;
  events:StudioEvent[]; pivots:{ origin:StudioVec3; start:number; end:number }[]; available:boolean;
}
export interface StudioTexture { name:string; flags:number; width:number; height:number; pixels:Uint8Array; palette:Uint8Array; }
export interface StudioMesh {
  /** CCW triangle soup in each vertex/normal's local bone space; UVs are raw texture pixels. */
  triangles:number; skinRef:number; positions:Float32Array; normals:Float32Array; uvs:Float32Array;
  vertexBones:Uint16Array; normalBones:Uint16Array;
}
export interface StudioSubmodel { name:string; radius:number; vertexCount:number; normalCount:number; meshes:StudioMesh[]; }
export interface StudioBodyPart { name:string; base:number; models:StudioSubmodel[]; }
export interface StudioModel {
  name:string; version:10; flags:number; eyePosition:StudioVec3; bounds:StudioBounds; hull:StudioBounds;
  bones:StudioBone[]; boneControllers:StudioController[]; hitboxes:StudioHitbox[]; attachments:StudioAttachment[];
  sequenceGroups:StudioSequenceGroup[]; sequences:StudioSequence[]; textures:StudioTexture[]; skinFamilies:number[][];
  bodyParts:StudioBodyPart[]; warnings:string[]; transitionNodes:number; transitions:Uint8Array;
}
export interface StudioInputOptions { name?:string; companions?:Map<string,StudioBytes>|Record<string,StudioBytes>; }
export interface StudioPoseOptions {
  /** -1 selects the reference pose. A sequence with a missing group also returns this pose. */
  sequence?:number; frame?:number; blend?:number[]; blendIndex?:number; controllers?:number[]; mouth?:number;
}
export interface StudioColorOptions { topColor?:number; bottomColor?:number; }
export const STUDIO_FLAGS: Readonly<{FLATSHADE:1;CHROME:2;FULLBRIGHT:4;NOMIPS:8;ALPHA:16;ADDITIVE:32;MASKED:64}>;
export const STUDIO_LIMITS: Readonly<Record<'fileBytes'|'bundleBytes'|'triangles'|'sourceVertices'|'texels'|'tracks'|'runs'|'objects',number>>;
export function parseStudioModel(bytes:StudioBytes,options?:StudioInputOptions):StudioModel;
/** Column-major world matrices in native XYZ/Z-up, 16 floats per bone. Frame time is in absolute frames. */
export function sampleStudioPose(model:StudioModel,options?:StudioPoseOptions):Float32Array;
/** Top-origin RGBA; optional player color values in GoldSrc's 0–255 range. */
export function studioTextureRgba(texture:StudioTexture,options?:StudioColorOptions):Uint8Array;

