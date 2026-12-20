export type DocumentStatus = 'open' | 'edited';
type Editor = {
  getOpenDocumentStatus(file: File): DocumentStatus | null;
  activateOpenLocalFile(file: File): boolean;
};
type Location = { section: 'models' | 'audio' } | { section: 'maps'; mode: 'inspect' | 'workshop' };
type EditorAccess = {
  models: () => Editor | null;
  audio: () => Editor | null;
  inspect: () => Editor | null;
  workshop: () => Editor | null;
};
type LibraryAsset = { id: number; category: string; file: File };
type OpenDocument = { id: number; status: DocumentStatus; location: Location; activate: () => boolean };

// A recent import is not necessarily still open. Only an editor matching
// the exact File object can provide status or activate that document.
export function createStudioDocumentSession(editors: EditorAccess) {
  function describe(entry: LibraryAsset): OpenDocument | null {
    if (entry.category === 'models') return match(entry, { section: 'models' }, editors.models());
    if (entry.category === 'audio') return match(entry, { section: 'audio' }, editors.audio());
    if (entry.category !== 'maps') return null;
    return match(entry, { section: 'maps', mode: 'workshop' }, editors.workshop())
      ?? match(entry, { section: 'maps', mode: 'inspect' }, editors.inspect());
  }
  return { describe };
}

function match(entry: LibraryAsset, location: Location, editor: Editor | null): OpenDocument | null {
  const status = editor?.getOpenDocumentStatus(entry.file);
  if (!editor || !status) return null;
  return { id: entry.id, status, location, activate: () => editor.activateOpenLocalFile(entry.file) };
}
