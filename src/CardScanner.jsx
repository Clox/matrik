import { t } from "./language.jsx";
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

export default function CardScanner({
  accept,
  onCodeGone,
  registrationCount = 0,
  successMessage = "Kortnumret är avläst. Tryck på Lägg till rätt för att registrera.",
}) {
  const videoRef = useRef(null);
  const acceptRef = useRef(accept);
  const goneRef = useRef(onCodeGone);
  const [message, setMessage] = useState("");
  const [cameraFailed, setCameraFailed] = useState(false);
  const [torch, setTorch] = useState(false);
  const [supportsTorch, setSupportsTorch] = useState(false);
  const trackRef = useRef(null);
  const initialRegistrationCount = useRef(registrationCount);
  useEffect(() => {
    if (registrationCount !== initialRegistrationCount.current)
      setMessage(t("Rätten lades till. Visa nästa kort."));
  }, [registrationCount]);
  useEffect(() => {
    acceptRef.current = accept;
    goneRef.current = onCodeGone;
  }, [accept, onCodeGone]);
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
        trackRef.current = stream.getVideoTracks()[0];
        setSupportsTorch(Boolean(trackRef.current?.getCapabilities?.().torch));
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
                heldCode = code;
                const accepted = acceptRef.current(code);
                if (accepted !== null) {
                  setMessage(
                    accepted
                      ? t(successMessage)
                      : t("Koden matchar inget aktivt Matrik-kort."),
                  );
                }
              }
            } else if (heldCode && Date.now() - lastSeen > 1500) {
              heldCode = "";
              goneRef.current?.();
            }
          }
          timer = setTimeout(scan, 180);
        };
        scan();
      } catch {
        if (!closed) {
          setCameraFailed(true);
          setMessage(
            t("Kameran kunde inte öppnas. Ta ett foto eller välj en bild."),
          );
        }
      }
    })();
    return () => {
      closed = true;
      clearTimeout(timer);
      const video = videoRef.current;
      const activeStream = video?.srcObject;
      video?.pause();
      if (video) video.srcObject = null;
      for (const mediaStream of new Set([stream, activeStream])) {
        if (typeof mediaStream?.getTracks === "function")
          mediaStream.getTracks().forEach((track) => track.stop());
      }
      trackRef.current = null;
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
        if (!code || !acceptRef.current(code, { fromPhoto: true }))
          setMessage(t("Ingen giltig Matrik-kod hittades i bilden."));
        else setMessage(t(successMessage));
      } finally {
        image.close();
      }
    } catch {
      setMessage(t("Bilden kunde inte läsas."));
    }
  }

  return (
    <div className="meal-scanner">
      {!cameraFailed && (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label={t("Kamerabild för QR-skanning")}
        />
      )}
      {message && <p role="status">{message}</p>}
      <div className="meal-actions">
        <label className="secondary meal-photo">{t("Läs QR från foto")}<input type="file" accept="image/*" onChange={readPhoto} />
        </label>
        {supportsTorch && (
          <button
            type="button"
            className="secondary"
            onClick={async () => {
              const next = !torch;
              try {
                await trackRef.current.applyConstraints({
                  advanced: [{ torch: next }],
                });
                setTorch(next);
              } catch {
                setMessage(t("Ficklampan kunde inte användas."));
              }
            }}
          >
            {torch ? t("Släck lampa") : t("Ficklampa")}
          </button>
        )}
      </div>
    </div>
  );
}
