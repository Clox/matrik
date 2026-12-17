import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import DateField from "../src/DateField.jsx";
import "../src/style.css";

function Harness() {
  const [value, setValue] = useState("2026-12-17");
  const [disabled, setDisabled] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [dialogDate, setDialogDate] = useState("2026-12-17");
  const dialog = useRef(null);
  return <main className="paper" style={{ maxWidth: 420, margin: "24px auto", padding: 18 }}>
    <h1>Datumväljare</h1>
    <div className="field">
      <label htmlFor="date">Datum</label>
      <DateField id="date" value={value} onChange={event => setValue(event.target.value)}
        disabled={disabled} readOnly={readOnly} language="sv" />
    </div>
    <output id="value" hidden>{value}</output>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
      <button className="secondary" id="disable" onClick={() => setDisabled(v => !v)}>Inaktivera</button>
      <button className="secondary" id="readonly" onClick={() => setReadOnly(v => !v)}>Skrivskydda</button>
      <button className="secondary" id="open-dialog" onClick={() => dialog.current.showModal()}>Öppna dialog</button>
    </div>
    <dialog ref={dialog} className="matrik-dialog">
      <DateField value={dialogDate} onChange={event => setDialogDate(event.target.value)} language="sv" />
      <button onClick={() => dialog.current.close()}>Stäng dialog</button>
    </dialog>
  </main>;
}
createRoot(document.getElementById("root")).render(<Harness />);
