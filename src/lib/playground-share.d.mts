export type WorkspaceOption = null | boolean | number | string | WorkspaceOption[] | { [key: string]: WorkspaceOption };

export type SharedWorkspace = {
  files: { name: string; source: string }[];
  compiler: string;
  options: { [key: string]: WorkspaceOption };
  active?: string;
  entry?: string;
  folders?: string[];
  tabs?: string[];
};

/** Build a versioned, bounded, URL-safe fragment containing a workspace. */
export function encodeWorkspace(workspace: SharedWorkspace): Promise<string>;

/** Read and validate a fragment, or return null if it is not a workspace link. */
export function decodeWorkspace(fragment: string): Promise<SharedWorkspace | null>;

/** Validate source files, paths, editor state, and compiler options without creating a link. */
export function normalizeWorkspace(workspace: unknown): SharedWorkspace;
