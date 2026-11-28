import { create } from 'zustand';
import { produce } from 'immer';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import type { ColumnInfo, CrossFilter, Project } from '../types';
import { invalidateAllSources, refreshAll } from '../engine/pipeline';
import { getDB } from '../engine/duckdb';
import type { ModelInfo } from '../engine/queryBuilder';

export type View = 'report' | 'data' | 'model' | 'transform' | 'sql';

export const uid = (prefix = '') => prefix + Math.random().toString(36).slice(2, 10);

export function emptyProject(): Project {
  return {
    version: 1,
    name: 'Novo relatório',
    queries: [],
    relationships: [],
    measures: [],
    columnSettings: {},
    modelLayout: {},
    pages: [{ id: uid('p'), name: 'Página 1', visuals: [], filters: [] }],
    reportFilters: [],
    bookmarks: [],
    theme: 'padrao',
  };
}

interface Toast { id: string; text: string; kind: 'info' | 'error' | 'success' }

interface State {
  project: Project;
  past: Project[];
  future: Project[];
  view: View;
  activePageId: string;
  selectedVisualId: string | null;
  focusVisualId: string | null;
  schemas: Record<string, ColumnInfo[]>;
  queryErrors: Record<string, string>;
  dataVersion: number;
  refreshing: boolean;
  engineReady: boolean;
  engineError: string | null;
  loaded: boolean;
  crossFilters: Record<string, CrossFilter | null>;
  toasts: Toast[];
  editingQueryId: string | null;
  dataViewTable: string | null;
  /** caminho do arquivo .dsproj aberto (app desktop) */
  projectPath: string | null;
  dialog: { kind: string; payload?: any } | null;

  mutate: (recipe: (p: Project) => void, opts?: { history?: boolean }) => void;
  setProject: (p: Project, opts?: { refresh?: boolean; path?: string | null }) => Promise<void>;
  undo: () => void;
  redo: () => void;
  setView: (v: View) => void;
  setActivePage: (id: string) => void;
  selectVisual: (id: string | null) => void;
  setFocusVisual: (id: string | null) => void;
  setCrossFilter: (pageId: string, cf: CrossFilter | null) => void;
  refresh: (only?: string[]) => Promise<void>;
  toast: (text: string, kind?: Toast['kind']) => void;
  openDialog: (kind: string, payload?: any) => void;
  closeDialog: () => void;
  setEditingQuery: (id: string | null) => void;
  init: () => Promise<void>;
}

const HISTORY_LIMIT = 60;
let initStarted = false;

export const useStore = create<State>((set, get) => ({
  project: emptyProject(),
  past: [],
  future: [],
  view: 'report',
  activePageId: '',
  selectedVisualId: null,
  focusVisualId: null,
  schemas: {},
  queryErrors: {},
  dataVersion: 0,
  refreshing: false,
  engineReady: false,
  engineError: null,
  loaded: false,
  crossFilters: {},
  toasts: [],
  editingQueryId: null,
  dataViewTable: null,
  projectPath: null,
  dialog: null,

  mutate: (recipe, opts) => {
    const prev = get().project;
    const next = produce(prev, recipe);
    if (next === prev) return;
    if (opts?.history === false) set({ project: next });
    else set({ project: next, past: [...get().past.slice(-HISTORY_LIMIT), prev], future: [] });
  },

  setProject: async (p, opts) => {
    set({
      project: p, past: [], future: [], activePageId: p.pages[0]?.id ?? '', selectedVisualId: null,
      crossFilters: {}, editingQueryId: null, focusVisualId: null, projectPath: opts?.path ?? null,
    });
    try { await idbSet('projectPath', opts?.path ?? null); } catch { /* ignora */ }
    if (opts?.refresh !== false) await get().refresh();
  },

  undo: () => {
    const { past, project, future } = get();
    if (!past.length) return;
    const prev = past[past.length - 1];
    set({ project: prev, past: past.slice(0, -1), future: [project, ...future] });
    fixActivePage();
  },
  redo: () => {
    const { past, project, future } = get();
    if (!future.length) return;
    set({ project: future[0], past: [...past, project], future: future.slice(1) });
    fixActivePage();
  },

  setView: (v) => set({ view: v }),
  setActivePage: (id) => set({ activePageId: id, selectedVisualId: null }),
  selectVisual: (id) => set({ selectedVisualId: id }),
  setFocusVisual: (id) => set({ focusVisualId: id }),
  setCrossFilter: (pageId, cf) => set({ crossFilters: { ...get().crossFilters, [pageId]: cf } }),

  refresh: async (only) => {
    if (get().refreshing) return;
    set({ refreshing: true });
    try {
      await getDB();
      if (!only) invalidateAllSources();
      const { schemas, errors } = await refreshAll(get().project, only);
      const merged = only ? { ...get().schemas, ...schemas } : schemas;
      const mergedErrors = only ? { ...get().queryErrors, ...errors } : errors;
      if (only) for (const id of only) if (!errors[id]) delete mergedErrors[id];
      // mantém apenas tabelas que ainda existem
      const names = new Set(get().project.queries.map((q) => q.name));
      for (const k of Object.keys(merged)) if (!names.has(k)) delete merged[k];
      set({ schemas: merged, queryErrors: mergedErrors, dataVersion: get().dataVersion + 1 });
      const nErr = Object.keys(errors).length;
      if (nErr) get().toast(`${nErr} consulta(s) com erro ao atualizar`, 'error');
    } catch (e: any) {
      get().toast('Falha ao atualizar: ' + (e?.message ?? e), 'error');
    } finally {
      set({ refreshing: false });
    }
  },

  toast: (text, kind = 'info') => {
    const t = { id: uid('t'), text, kind };
    set({ toasts: [...get().toasts, t] });
    setTimeout(() => set({ toasts: get().toasts.filter((x) => x.id !== t.id) }), kind === 'error' ? 6000 : 3000);
  },
  openDialog: (kind, payload) => set({ dialog: { kind, payload } }),
  closeDialog: () => set({ dialog: null }),
  setEditingQuery: (id) => set({ editingQueryId: id }),

  init: async () => {
    if (initStarted) return;
    initStarted = true;
    try {
      await getDB();
      set({ engineReady: true });
    } catch (e: any) {
      set({ engineError: String(e?.message ?? e) });
      return;
    }
    // app desktop aberto com duplo clique em um .dsproj
    const startup = await startupProjectFile();
    if (startup) {
      try {
        const { readProjectText } = await import('./projectFile');
        await get().setProject(await readProjectText(startup.text), { path: startup.path });
        set({ loaded: true });
        startAutosave();
        return;
      } catch (e: any) {
        get().toast('Não foi possível abrir o projeto: ' + (e?.message ?? e), 'error');
      }
    }
    let saved: Project | undefined;
    let savedPath: string | null = null;
    try {
      saved = (await idbGet('project')) as Project | undefined;
      savedPath = ((await idbGet('projectPath')) as string | null) ?? null;
    } catch { /* sem armazenamento */ }
    if (saved && saved.version === 1) await get().setProject(saved, { path: savedPath });
    else set({ activePageId: get().project.pages[0].id });
    set({ loaded: true });
    startAutosave();
  },
}));

async function startupProjectFile(): Promise<{ path: string; text: string } | null> {
  const { isDesktop, readLocalFile } = await import('../platform/desktop');
  if (!isDesktop) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const path = await invoke<string | null>('startup_file');
    if (!path) return null;
    return { path, text: new TextDecoder().decode(await readLocalFile(path)) };
  } catch { return null; }
}

function fixActivePage() {
  const s = useStore.getState();
  if (!s.project.pages.some((p) => p.id === s.activePageId)) useStore.setState({ activePageId: s.project.pages[0]?.id ?? '' });
}

let saveTimer: any = null;
function startAutosave() {
  let last = useStore.getState().project;
  useStore.subscribe((s) => {
    if (s.project === last) return;
    last = s.project;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { idbSet('project', last).catch(() => {}); }, 600);
  });
}

/** Informações do modelo usadas pelo construtor de consultas (somente tabelas carregadas). */
export function modelInfo(s: Pick<State, 'project' | 'schemas'>): ModelInfo {
  const tables: Record<string, ColumnInfo[]> = {};
  for (const q of s.project.queries) {
    if (q.load && s.schemas[q.name]) tables[q.name] = s.schemas[q.name];
  }
  return {
    tables,
    relationships: s.project.relationships,
    measures: s.project.measures,
    columnSettings: s.project.columnSettings,
  };
}

export const useActivePage = () => {
  const project = useStore((s) => s.project);
  const id = useStore((s) => s.activePageId);
  return project.pages.find((p) => p.id === id) ?? project.pages[0];
};
