import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export function Modal({ title, onClose, children, footer, width = 560, className }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number; className?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal ' + (className ?? '')} style={{ width }} role="dialog" aria-modal="true">
        <div className="modal-head">
          <div className="modal-title">{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar"><X size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------- Menu de contexto / suspenso ----------

export interface MenuItem {
  label?: string;
  icon?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  checked?: boolean;
}

interface MenuState { x: number; y: number; items: MenuItem[] }
const MenuCtx = createContext<(e: { clientX: number; clientY: number } | DOMRect, items: MenuItem[]) => void>(() => {});

export function MenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const open = (e: { clientX: number; clientY: number } | DOMRect, items: MenuItem[]) => {
    const x = 'clientX' in e ? e.clientX : e.left;
    const y = 'clientY' in e ? e.clientY : e.bottom + 2;
    setPos(null);
    setMenu({ x, y, items });
  };
  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({ x: Math.min(menu.x, window.innerWidth - r.width - 6), y: Math.min(menu.y, window.innerHeight - r.height - 6) });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', k);
    window.addEventListener('blur', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', k); window.removeEventListener('blur', close); };
  }, [menu]);
  return (
    <MenuCtx.Provider value={open}>
      {children}
      {menu && createPortal(
        <div ref={ref} className="menu" style={{ left: pos?.x ?? menu.x, top: pos?.y ?? menu.y, visibility: pos ? 'visible' : 'hidden' }} onMouseDown={(e) => e.stopPropagation()}>
          {menu.items.map((it, i) => it.separator ? <div key={i} className="menu-sep" /> : (
            <button key={i} className={'menu-item' + (it.danger ? ' danger' : '')} disabled={it.disabled} onClick={() => { setMenu(null); it.onClick?.(); }}>
              <span className="menu-icon">{it.checked ? '✓' : it.icon}</span>{it.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </MenuCtx.Provider>
  );
}

export const useMenu = () => useContext(MenuCtx);

export function Field({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <button type="button" className={'switch' + (checked ? ' on' : '')} onClick={() => onChange(!checked)} aria-pressed={checked}><span /></button>
    </label>
  );
}

export function Collapsible({ title, children, defaultOpen = true, right }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="collapsible">
      <div className="collapsible-head" onClick={() => setOpen(!open)}>
        <span className={'chev' + (open ? ' open' : '')}>›</span>
        <span className="collapsible-title">{title}</span>
        {right && <span onClick={(e) => e.stopPropagation()}>{right}</span>}
      </div>
      {open && <div className="collapsible-body">{children}</div>}
    </div>
  );
}

/** Prompt simples baseado em modal */
export function PromptDialog({ title, label, initial, onSubmit, onClose }: { title: string; label: string; initial: string; onSubmit: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(initial);
  return (
    <Modal title={title} onClose={onClose} width={420} footer={<>
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn primary" disabled={!v.trim()} onClick={() => { onSubmit(v.trim()); onClose(); }}>OK</button>
    </>}>
      <Field label={label}>
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) { onSubmit(v.trim()); onClose(); } }} />
      </Field>
    </Modal>
  );
}
