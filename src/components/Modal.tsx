import { useId, useRef, type ReactNode } from 'react';
import { t } from '../lib/i18n';
import { discardQuestion, useDialog } from './dialogs';
import Icon from './Icon';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}

export default function Modal({ title, onClose, children, footer, wide }: Props) {
  const heading = useId();
  const changed = useRef(false);
  // Esc, × and clicking outside are easy to do by accident, so they ask first once something's been typed.
  const close = async () => {
    if (!changed.current || (await discardQuestion())) onClose();
  };
  const ref = useDialog(close);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={ref} className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={heading} tabIndex={-1}>
        <div className="modal-head">
          <h2 id={heading}>{title}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={close} aria-label={t('Close')}><Icon name="close" /></button>
        </div>
        <div className="modal-body" onChange={() => { changed.current = true; }}>{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
