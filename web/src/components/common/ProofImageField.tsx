import { useState, type ChangeEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Camera, Eye, Image as ImageIcon, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api/client';
import {
  compressBillImageFile,
  formatFileSize,
  type CompressedBillImage,
} from '../../utils/imageCompress';
import { Modal } from './Modal';

export function needsPaymentProof(mode?: string): boolean {
  return mode === 'BANK_TRANSFER' || mode === 'CHEQUE';
}

export async function uploadProofImageIfPresent(
  compressed: CompressedBillImage | null
): Promise<{ url: string; publicId: string }> {
  if (!compressed) return { url: '', publicId: '' };
  const uploaded = await apiFetch<{ url: string; publicId: string }>(
    '/api/uploads/bill-image',
    {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl: compressed.dataUrl }),
    }
  );
  return { url: uploaded.url, publicId: uploaded.publicId };
}

interface ProofImageFieldProps {
  value: CompressedBillImage | null;
  onChange: (next: CompressedBillImage | null) => void;
  label?: string;
  subtitle?: string;
  onError?: (msg: string) => void;
}

/**
 * Reusable compressed image picker + Cloudinary readiness indicator used across
 * Quick Purchase, Invoices (Bank Transfer / Cheque), Payments, and Expenses.
 */
export function ProofImageField({
  value,
  onChange,
  label = 'Payment / Cheque Proof Photo (Optional)',
  subtitle = 'Auto-compressed before storing in Cloudinary',
  onError,
}: ProofImageFieldProps) {
  const [compressing, setCompressing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const { data: cloudinaryStatus } = useQuery({
    queryKey: ['cloudinary-status'],
    queryFn: () => apiFetch<{ configured: boolean; folder: string }>('/api/uploads/cloudinary-status'),
  });

  const handleSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onError?.('');
    setCompressing(true);
    try {
      const compressed = await compressBillImageFile(file);
      onChange(compressed);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Unable to compress image');
    } finally {
      setCompressing(false);
    }
  };

  return (
    <div className="rounded-xl border border-dashed border-red-200 bg-red-50/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
            <ImageIcon className="h-3.5 w-3.5 text-red-600" />
            {label}
          </div>
          <p className="text-[11px] text-neutral-500">{subtitle}</p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50">
          <Camera className="h-3.5 w-3.5" />
          {compressing ? 'Compressing...' : value ? 'Replace Photo' : 'Upload Photo'}
          <input
            type="file"
            accept="image/*"
            onChange={handleSelect}
            disabled={compressing}
            className="sr-only"
          />
        </label>
      </div>

      {value && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-100 bg-white p-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={value.dataUrl}
              alt="Compressed proof preview"
              className="h-12 w-12 rounded-md border border-neutral-200 object-cover"
            />
            <div className="min-w-0 text-[11px]">
              <div className="truncate font-bold text-neutral-900">{value.filename}</div>
              <div className="font-semibold text-emerald-700 tabular-nums">
                Compressed: {formatFileSize(value.originalBytes)} →{' '}
                {formatFileSize(value.compressedBytes)} ({value.width}×{value.height})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
            >
              <Eye className="h-3 w-3" />
              Preview
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
              title="Remove attached photo"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {value && cloudinaryStatus && !cloudinaryStatus.configured && (
        <p className="mt-2 text-[11px] font-semibold text-amber-700">
          Cloudinary credentials are not set yet in <code>server/.env</code> (
          <code>CLOUDINARY_CLOUD_NAME</code>, <code>CLOUDINARY_API_KEY</code>,{' '}
          <code>CLOUDINARY_API_SECRET</code>).
        </p>
      )}

      <Modal
        open={previewOpen && Boolean(value)}
        onClose={() => setPreviewOpen(false)}
        title={label}
        maxWidthClass="max-w-2xl"
      >
        {value && (
          <img
            src={value.dataUrl}
            alt={label}
            className="mx-auto max-h-[70vh] rounded-lg border border-neutral-200 object-contain"
          />
        )}
      </Modal>
    </div>
  );
}

export function ProofImageViewerModal({
  photo,
  onClose,
}: {
  photo: { url: string; title: string } | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={Boolean(photo)}
      onClose={onClose}
      title={photo?.title ?? 'Attached Photo'}
      maxWidthClass="max-w-2xl"
    >
      {photo && (
        <div className="space-y-3 text-center">
          <img
            src={photo.url}
            alt={photo.title}
            className="mx-auto max-h-[70vh] rounded-lg border border-neutral-200 object-contain"
          />
          {/^https?:\/\//i.test(photo.url) && (
            <div className="text-right">
              <a
                href={photo.url}
                target="_blank"
                rel="noreferrer"
                className="inline-block rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
              >
                Open Original in New Tab
              </a>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
