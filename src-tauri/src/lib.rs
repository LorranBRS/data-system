// Data System — camada nativa (Tauri).
// O motor de dados continua no front-end (DuckDB-WASM); aqui ficam só os acessos ao sistema
// de arquivos que o navegador não permite: ler arquivos pelo caminho (para "Atualizar" reler
// as fontes do disco) e salvar projetos diretamente no arquivo escolhido.

use std::time::UNIX_EPOCH;

/// Lê um arquivo do disco e devolve os bytes crus (sem codificação JSON).
#[tauri::command]
fn read_file(path: String) -> Result<tauri::ipc::Response, String> {
    std::fs::read(&path)
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("Não foi possível ler \"{}\": {}", path, e))
}

/// Grava um arquivo de texto (projetos .dsproj).
#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(&path, contents).map_err(|e| format!("Não foi possível salvar \"{}\": {}", path, e))
}

/// Data de modificação (ms desde 1970) e tamanho, para detectar se a fonte mudou.
#[tauri::command]
fn file_info(path: String) -> Result<(u64, u64), String> {
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok((modified, meta.len()))
}

/// Projeto passado na linha de comando (duplo clique em um arquivo .dsproj).
#[tauri::command]
fn startup_file() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| a.to_lowercase().ends_with(".dsproj") && std::path::Path::new(a).exists())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![read_file, write_text_file, file_info, startup_file])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Data System");
}
