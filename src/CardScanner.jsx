import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

function readCard(canvas, source, width, height) {
  const scale = Math.min(1, 960 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, canvas.width, canvas.height, {
    inversionAttempts: "attemptBoth",
  })?.data;
}

export default function CardScanner({ accept, close }) {
  const videoRef = useRef(null);
  const acceptRef = useRef(accept);
  const [message, setMessage] = useState("");
  useEffect(() => {
    acceptRef.current = accept;
  }, [accept]);
  useEffect(() => {
    let closed = false,
      stream,
      timer;
    let heldCode = "",
      lastSeen = 0;
    const canvas = document.createElement("canvas");
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        });
        if (closed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        const scan = () => {
          if (closed) return;
          if (video.videoWidth) {
            const code = readCard(
              canvas,
              video,
              video.videoWidth,
              video.videoHeight,
            );
            if (code) {
              lastSeen = Date.now();
              if (code !== heldCode) {
                const accepted = acceptRef.current(code);
                if (accepted !== null) {
                  heldCode = code;
                  setMessage(
                    accepted
                      ? "Kortet registrerades. Visa nästa kort."
                      : "Koden matchar inget aktivt Matrik-kort.",
                  );
                }
              }
            } else if (Date.now() - lastSeen > 900) heldCode = "";
          }
          timer = setTimeout(scan, 180);
        };
        scan();
      } catch {
        if (!closed)
          setMessage(
            "Kameran kunde inte öppnas. Ta ett foto eller välj en bild.",
          );
      }
    })();
    return () => {
      closed = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function readPhoto(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const image = await createImageBitmap(file);
      try {
        const code = readCard(
          document.createElement("canvas"),
          image,
          image.width,
          image.height,
        );
        if (!code || !acceptRef.current(code))
          setMessage("Ingen giltig Matrik-kod hittades i bilden.");
      } finally {
        image.close();
      }
    } catch {
      setMessage("Bilden kunde inte läsas.");
    }
  }

  return (
    <div className="meal-scanner">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        aria-label="Kamerabild för QR-skanning"
      />
      {message && <p role="status">{message}</p>}
      <div className="meal-actions">
        <label className="secondary meal-photo">
          Läs QR från foto
          <input type="file" accept="image/*" onChange={readPhoto} />
        </label>
        <button type="button" className="secondary" onClick={close}>
          Stäng kameran
        </button>
      </div>
    </div>
  );
}
