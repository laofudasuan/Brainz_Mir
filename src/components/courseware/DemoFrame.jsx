import React, { useEffect, useRef, useState } from 'react';
import './DemoFrame.css';

export function DemoButton({ variant = 'normal', children, ...props }) {
  return <button type="button" className={'demo-ui-button demo-ui-button-' + variant} {...props}>{children}</button>;
}

export function DemoSelect({ label, children, ...props }) {
  return <label className="demo-ui-select">{label}<select {...props}>{children}</select></label>;
}

export function DemoSteps({ step, count, onBack, onNext, onReset, nextLabel = '下一步', children }) {
  return <footer className="demo-ui-steps">
    <DemoButton disabled={step === 0} onClick={onBack}>上一步</DemoButton>
    <DemoButton variant="primary" disabled={step >= count - 1} onClick={onNext}>{step >= count - 1 ? '已完成' : nextLabel}</DemoButton>
    {children}
    <DemoButton disabled={step === 0} onClick={onReset}>重置</DemoButton>
    <small aria-label={'第 ' + (step + 1) + ' 步，共 ' + count + ' 步'}>{step + 1} / {count}</small>
  </footer>;
}

export default function DemoFrame({ title, tools, note, controls, expandable = false, className = '', children }) {
  const host = useRef(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expandable) return;
    const change = () => setExpanded(document.fullscreenElement === host.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, [expandable]);
  const zoomLabel = expanded ? '退出放大' : '放大演示';
  return <section ref={host} aria-label={title} className={'demo-ui-demo ' + className}>
    <header className="demo-ui-header"><strong className="demo-ui-title">{title}</strong>
      {tools && <div className="demo-ui-tools">{tools}</div>}
      {expandable && globalThis.document?.fullscreenEnabled && <DemoButton variant="icon" aria-label={zoomLabel} title={zoomLabel}
        onClick={() => expanded ? document.exitFullscreen() : host.current.requestFullscreen()}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d={expanded ? 'M3 9h6V3m12 12h-6v6M9 9 3 3m12 12 6 6' : 'M9 3H3v6m12 12h6v-6M3 3l6 6m12 12-6-6'} />
        </svg>
      </DemoButton>}
    </header>
    <div className="demo-ui-body">{children}</div>
    {note != null && <p className="demo-ui-note" aria-live="polite">{note}</p>}
    {controls}
  </section>;
}
