import { visualDef } from './defs';
import type { VisualType } from '../types';
import { VisualIcon } from '../ui/VisualIcon';

export function VisualMessage({ text, error, type }: { text: string; error?: boolean; type?: VisualType }) {
  return (
    <div className={'visual-msg' + (error ? ' error' : '')}>
      {type && <div className="visual-msg-icon"><VisualIcon type={type} size={40} /></div>}
      {type && <div className="visual-msg-title">{visualDef(type).label}</div>}
      <div>{text}</div>
    </div>
  );
}
