import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraIcon, CloseIcon, RefreshIcon } from './Icons.jsx';

const MAX_DIMENSION = 1600;

/**
 * In-portal camera viewfinder using getUserMedia.
 * Works on both laptop webcams and mobile rear/front cameras.
 */
export default function CameraCapture({ onCapture, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facingMode, setFacingMode] = useState('environment');
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const [capturing, setCapturing] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      stopStream();
      setStarting(true);
      setError('');

      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          'Live camera is not available in this browser or connection (HTTPS is required on mobile). Please use "Upload photo" instead.'
        );
        setStarting(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (cancelled) return;
        const msg =
          err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError'
            ? 'Camera permission was denied. Allow camera access in your browser settings, or use "Upload photo".'
            : err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError'
              ? 'No camera was found on this device. Please use "Upload photo" instead.'
              : 'Could not open the camera on this device. Please use "Upload photo" instead.';
        setError(msg);
      } finally {
        if (!cancelled) setStarting(false);
      }
    }

    start();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode, stopStream]);

  async function takePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    setCapturing(true);
    try {
      const scale = Math.min(1, MAX_DIMENSION / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.round(video.videoWidth * scale);
      const height = Math.round(video.videoHeight * scale);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(video, 0, 0, width, height);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
      if (!blob) throw new Error('Could not capture image');

      const file = new File([blob], `wildalert-${Date.now()}.jpg`, { type: 'image/jpeg' });
      stopStream();
      onCapture(file);
    } catch {
      setError('Failed to capture photo. Please try again or upload an image.');
    } finally {
      setCapturing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-end justify-center bg-stone-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Take wildlife photo"
    >
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-stone-800 bg-stone-950 text-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-stone-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <CameraIcon className="h-4 w-4 text-forest-400" />
            <h3 className="text-sm font-semibold">Camera capture</h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-stone-200 hover:bg-stone-800"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              Flip
            </button>
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              aria-label="Close camera"
              className="inline-flex items-center justify-center rounded-lg p-1.5 text-stone-400 hover:bg-stone-800 hover:text-white"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="relative flex aspect-[4/3] w-full items-center justify-center bg-black sm:aspect-video">
          {error ? (
            <div className="p-6 text-center text-sm text-stone-300">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onClose();
                }}
                className="btn-secondary mt-4 !border-stone-700 !bg-stone-900 !text-white hover:!bg-stone-800"
              >
                Return to form
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full object-cover"
              />
              {/* Subtle corner framing reticles */}
              <div className="pointer-events-none absolute inset-4">
                <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-white/60" />
                <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-white/60" />
                <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-white/60" />
                <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-white/60" />
              </div>
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-sm text-stone-300">
                  Initializing camera…
                </div>
              )}
            </>
          )}
        </div>

        {!error && (
          <div className="flex flex-col gap-2.5 border-t border-stone-800 bg-stone-950 px-4 py-4">
            <p className="text-center text-xs text-stone-400">
              Maintain a safe distance. Never approach distressed or venomous animals.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onClose();
                }}
                className="btn-secondary flex-1 !border-stone-800 !bg-stone-900 !text-stone-200 hover:!bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={starting || capturing}
                onClick={takePhoto}
                className="btn-primary flex-[2] !py-2.5 text-sm"
              >
                <CameraIcon className="h-4 w-4" />
                {capturing ? 'Capturing…' : 'Capture photo'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
