// Salvar/abrir projetos (.dsproj) — JSON com definição + arquivos de origem embutidos (base64).
// No app desktop usa diálogos nativos e grava direto no disco; no navegador, download/upload.
import type { Project } from '../types';
import { getBlob, putBlob } from '../engine/sources';
import { downloadBlob } from '../visuals/exportData';
import { fileName, isDesktop, pickProjectFile, pickSavePath, writeLocalText } from '../platform/desktop';
import { useStore } from './store';

interface ProjectFile {
  format: 'data-system-project';
  version: 1;
  savedAt: string;
  project: Project;
  blobs: Record<string, string>;
}

function toBase64(bytes: Uint8Array) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

function fromBase64(b64: string) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function serialize(project: Project): Promise<string> {
  const blobs: Record<string, string> = {};
  for (const q of project.queries) {
    if (q.source.type === 'file') {
      const b = await getBlob(q.source.blobKey);
      if (b) blobs[q.source.blobKey] = toBase64(b);
    }
  }
  const file: ProjectFile = { format: 'data-system-project', version: 1, savedAt: new Date().toISOString(), project, blobs };
  return JSON.stringify(file);
}

const safeName = (project: Project) => (project.name || 'relatorio').replace(/[\\/:*?"<>|]/g, '_') + '.dsproj';

/** Salvar (Ctrl+S). No desktop grava no arquivo atual; `saveAs` força escolher outro caminho. */
export async function saveProject(opts?: { saveAs?: boolean }) {
  const st = useStore.getState();
  const project = st.project;
  try {
    if (isDesktop) {
      let path = opts?.saveAs ? null : st.projectPath;
      if (!path) path = await pickSavePath(safeName(project));
      if (!path) return;
      await writeLocalText(path, await serialize(project));
      useStore.setState({ projectPath: path });
      st.toast(`Projeto salvo em ${fileName(path)}`, 'success');
      return;
    }
    downloadBlob(safeName(project), new Blob([await serialize(project)], { type: 'application/json' }));
  } catch (e: any) {
    st.toast('Falha ao salvar: ' + (e?.message ?? e), 'error');
  }
}

export async function readProjectText(text: string): Promise<Project> {
  const data = JSON.parse(text) as ProjectFile;
  if (data.format !== 'data-system-project' || !data.project) throw new Error('Arquivo de projeto inválido');
  for (const [key, b64] of Object.entries(data.blobs ?? {})) await putBlob(key, fromBase64(b64));
  return data.project;
}

export async function readProjectFile(file: File): Promise<Project> {
  return readProjectText(await file.text());
}

/** Abrir projeto: diálogo nativo no desktop; no navegador o chamador usa <input type=file>. */
export async function openProjectDesktop(): Promise<boolean> {
  const st = useStore.getState();
  const picked = await pickProjectFile();
  if (!picked) return true;
  try {
    const p = await readProjectText(picked.text);
    await st.setProject(p, { path: picked.path });
    st.toast(`Projeto "${p.name}" aberto`, 'success');
  } catch (e: any) {
    st.toast('Não foi possível abrir: ' + (e?.message ?? e), 'error');
  }
  return true;
}
