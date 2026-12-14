import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { PenTool, Trash2, Upload } from 'lucide-react';

async function readAndResizeImage(
  file: File,
  maxWidth = 420,
  maxHeight = 160
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Could not load image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

interface SignaturePadProps {
  label: string;
  value: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
  allowDraw?: boolean;
  placeholder?: string;
}

export function SignaturePad({
  label,
  value,
  onChange,
  disabled = false,
  allowDraw = true,
  placeholder = 'No image uploaded',
}: SignaturePadProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawingMode, setDrawingMode] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);

  useEffect(() => {
    if (!drawingMode || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (value) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = value;
    }
  }, [drawingMode]);

  const getPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (disabled || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    canvasRef.current.setPointerCapture(e.pointerId);
    const { x, y } = getPoint(e);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const onPointerUp = () => {
    if (!isDrawing || !canvasRef.current) return;
    setIsDrawing(false);
    onChange(canvasRef.current.toDataURL('image/png'));
  };

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    const dataUrl = await readAndResizeImage(file);
    setDrawingMode(false);
    onChange(dataUrl);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-neutral-700">{label}</span>
        {!disabled && (
          <div className="flex items-center gap-1">
            {allowDraw && (
              <button
                type="button"
                onClick={() => setDrawingMode((v) => !v)}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold transition ${
                  drawingMode
                    ? 'border-red-600 bg-red-600 text-white'
                    : 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                }`}
              >
                <PenTool className="h-2.5 w-2.5" />
                {drawingMode ? 'Done' : 'Draw'}
              </button>
            )}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-50"
            >
              <Upload className="h-2.5 w-2.5" />
              Upload
            </button>
            {value && (
              <button
                type="button"
                onClick={() => {
                  setDrawingMode(false);
                  onChange('');
                }}
                className="inline-flex items-center rounded border border-neutral-200 bg-white p-1 text-neutral-500 hover:border-red-200 hover:text-red-600"
                title="Clear"
              >
                <Trash2 className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          void handleFileChange(f);
          e.target.value = '';
        }}
      />

      {drawingMode ? (
        <div className="rounded-lg border-2 border-dashed border-red-300 bg-white p-1">
          <canvas
            ref={canvasRef}
            width={320}
            height={88}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className="h-20 w-full touch-none cursor-crosshair rounded bg-white"
          />
          <div className="text-center text-[10px] text-neutral-400">
            Sign above with mouse or touch
          </div>
        </div>
      ) : (
        <div className="flex h-20 items-center justify-center rounded-lg border border-red-100 bg-white p-2">
          {value ? (
            <img
              src={value}
              alt={label}
              className="max-h-16 max-w-full object-contain"
            />
          ) : (
            <span className="text-[11px] text-neutral-400">{placeholder}</span>
          )}
        </div>
      )}
    </div>
  );
}
