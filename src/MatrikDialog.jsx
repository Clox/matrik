import React, { useEffect, useRef, useState } from "react";
import { dialogCopy } from "./dialog-copy.js";
import { t } from "./language.jsx";

let nextDialogId = 0;

export default function MatrikDialog({ title, children, confirmLabel, destructive = false, showCancel = true, initialValue, inputLabel, matchValue, onConfirm, onCancel }) {
  const dialogRef = useRef(null);
  const id = useRef(`matrik-dialog-${++nextDialogId}`);
  const finishing = useRef(null);
  const completed = useRef(false);
  const [value, setValue] = useState(initialValue ?? "");
  const valueRef = useRef(value);
  valueRef.current = value;
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    window.history.pushState({ ...window.history.state, matrikDialogId: id.current }, "", window.location.href);
    const popstate = () => {
      if (completed.current) return;
      completed.current = true;
      const callback = finishing.current || cancelRef.current;
      finishing.current = null;
      callback?.(valueRef.current);
    };
    window.addEventListener("popstate", popstate);
    return () => {
      window.removeEventListener("popstate", popstate);
      dialog?.close();
    };
  }, []);

  const finish = (callback) => {
    if (finishing.current || completed.current) return;
    if (window.history.state?.matrikDialogId === id.current) {
      finishing.current = callback;
      window.history.back();
    } else { completed.current = true; callback?.(value); }
  };
  const backdropClick = (event) => {
    if (event.target !== event.currentTarget) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) finish(onCancel);
  };

  return <dialog ref={dialogRef} className="matrik-dialog" aria-labelledby={`${id.current}-title`}
    onCancel={(event) => { event.preventDefault(); finish(onCancel); }}
    onClick={backdropClick}>
    <h2 id={`${id.current}-title`}>{title}</h2>
    {children && <div className="matrik-dialog-content">{children}</div>}
    {inputLabel && <label className="field"><span>{inputLabel}</span><input autoFocus value={value} onChange={(event) => setValue(event.target.value)} /></label>}
    <div className="matrik-dialog-actions">
      {showCancel && <button type="button" className="secondary" onClick={() => finish(onCancel)}>{t(dialogCopy.cancel)}</button>}
      <button type="button" className={destructive ? "matrik-destructive" : "primary"}
        disabled={Boolean(inputLabel) && (matchValue === undefined ? !value.trim() : value.trim() !== matchValue)}
        onClick={() => finish(onConfirm)}>{confirmLabel}</button>
    </div>
  </dialog>;
}
