// Salvar/abrir projetos (.dsproj) — JSON com definição + arquivos de origem embutidos (base64).
import type { Project } from '../types';
import { getBlob, putBlob } from '../engine/sources';
import { downloadBlob } from '../visuals/exportData';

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

export async function saveProjectFile(project: Project) {
  const blobs: Record<string, string> = {};
  for (const q of project.queries) {
    if (q.source.type === 'file') {
      const b = await getBlob(q.source.blobKey);
      if (b) blobs[q.source.blobKey] = toBase64(b);
    }
  }
  const file: ProjectFile = { format: 'data-system-project', version: 1, savedAt: new Date().toISOString(), project, blobs };
  const name = (project.name || 'relatorio').replace(/[\\/:*?"<>|]/g, '_') + '.dsproj';
  downloadBlob(name, new Blob([JSON.stringify(file)], { type: 'application/json' }));
}

export async function readProjectFile(file: File): Promise<Project> {
  const text = await file.text();
  const data = JSON.parse(text) as ProjectFile;
  if (data.format !== 'data-system-project' || !data.project) throw new Error('Arquivo de projeto inválido');
  for (const [key, b64] of Object.entries(data.blobs ?? {})) await putBlob(key, fromBase64(b64));
  return data.project;
}
