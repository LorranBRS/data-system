// Integração com o app desktop (Tauri). No navegador, todas as funções têm alternativa web.

export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** Lê um arquivo local pelo caminho (somente desktop). */
export async function readLocalFile(path: string): Promise<Uint8Array> {
  const buf = await invoke<ArrayBuffer>('read_file', { path });
  return new Uint8Array(buf);
}

export async function writeLocalText(path: string, contents: string) {
  await invoke('write_text_file', { path, contents });
}

export async function localFileInfo(path: string): Promise<{ modified: number; size: number } | null> {
  try {
    const [modified, size] = await invoke<[number, number]>('file_info', { path });
    return { modified, size };
  } catch { return null; }
}

/** Diálogo nativo para escolher arquivos de dados. */
export async function pickDataFiles(): Promise<{ path: string; name: string; bytes: Uint8Array }[]> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const sel = await open({
    multiple: true,
    title: 'Obter dados',
    filters: [
      { name: 'Dados', extensions: ['csv', 'txt', 'tsv', 'xlsx', 'xls', 'xlsm', 'ods', 'json', 'ndjson', 'jsonl', 'parquet'] },
      { name: 'Todos os arquivos', extensions: ['*'] },
    ],
  });
  if (!sel) return [];
  const paths = Array.isArray(sel) ? sel : [sel];
  return Promise.all(paths.map(async (path) => ({ path, name: fileName(path), bytes: await readLocalFile(path) })));
}

/** Diálogo nativo para abrir um projeto .dsproj — devolve caminho e conteúdo. */
export async function pickProjectFile(): Promise<{ path: string; text: string } | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const sel = await open({ multiple: false, title: 'Abrir projeto', filters: [{ name: 'Projeto do Data System', extensions: ['dsproj', 'json'] }] });
  if (!sel || Array.isArray(sel)) return null;
  const bytes = await readLocalFile(sel);
  return { path: sel, text: new TextDecoder().decode(bytes) };
}

/** Diálogo nativo "Salvar como". */
export async function pickSavePath(defaultName: string): Promise<string | null> {
  const { save } = await import('@tauri-apps/plugin-dialog');
  const path = await save({ title: 'Salvar projeto', defaultPath: defaultName, filters: [{ name: 'Projeto do Data System', extensions: ['dsproj'] }] });
  if (!path) return null;
  return /\.dsproj$/i.test(path) ? path : path + '.dsproj';
}

export async function setWindowTitle(title: string) {
  if (!isDesktop) { document.title = title; return; }
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setTitle(title);
  } catch { document.title = title; }
}
