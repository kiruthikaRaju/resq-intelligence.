import { useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, ScanSearch, Trash2, Upload } from 'lucide-react';
import type { DetectionBoundingBox, DetectionCategory } from '../types/incident';
import { AnnotatedImageViewer } from './AnnotatedImageViewer';

interface ImageUploadPanelProps {
  imageDataUrl: string | null;
  imageName: string | null;
  detections?: DetectionBoundingBox[];
  isAnalyzing?: boolean;
  onAnalyzeImage?: () => void;
  onImageChange: (payload: {
    dataUrl: string | null;
    name: string | null;
    mimeType: string | null;
  }) => void;
}

const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const ACCEPTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function ImageUploadPanel({
  imageDataUrl,
  imageName,
  detections = [],
  isAnalyzing = false,
  onAnalyzeImage,
  onImageChange,
}: ImageUploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fileSizeLabel, setFileSizeLabel] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'All' | DetectionCategory>('All');

  const isSupportedFile = (file: File): boolean => {
    const mime = file.type.toLowerCase();
    if (ACCEPTED_MIME_TYPES.includes(mime)) return true;
    const lowerName = file.name.toLowerCase();
    return ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  };

  const inferMimeType = (file: File): string => {
    const mime = file.type.toLowerCase();
    if (mime === 'image/jpg') return 'image/jpeg';
    if (ACCEPTED_MIME_TYPES.includes(mime)) return mime;
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.png')) return 'image/png';
    if (lowerName.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  };

  const processFile = (file: File) => {
    setErrorMessage(null);

    if (!isSupportedFile(file)) {
      setErrorMessage(
        'Unsupported file format. Please upload a JPG, JPEG, PNG, or WEBP photograph.'
      );
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setErrorMessage('Image exceeds 10 MB limit. Please upload a smaller photograph.');
      return;
    }

    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    setFileSizeLabel(`${sizeMb} MB`);
    setCategoryFilter('All');

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImageChange({
          dataUrl: reader.result,
          name: file.name,
          mimeType: inferMimeType(file),
        });
      }
    };
    reader.onerror = () => {
      setErrorMessage('Failed to read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleClear = () => {
    setErrorMessage(null);
    setFileSizeLabel(null);
    setCategoryFilter('All');
    onImageChange({ dataUrl: null, name: null, mimeType: null });
  };

  return (
    <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Flood Photograph Upload &amp; Preview
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Supports JPG, JPEG, PNG, and WEBP up to 10 MB.
          </p>
        </div>
        {imageDataUrl && (
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2E4A] bg-[#16233B] hover:bg-red-950/50 hover:border-red-700/50 hover:text-red-200 disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Remove Photo</span>
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handleFileInput}
        className="sr-only"
        aria-label="Upload flood incident photograph"
      />

      {!imageDataUrl ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            dragActive
              ? 'border-blue-400 bg-blue-950/30'
              : 'border-[#2A3F63] bg-[#0B1324] hover:border-blue-500/60 hover:bg-[#101C33]'
          }`}
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#16233B] border border-[#243656] text-blue-400 mb-3">
            <Upload className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-slate-200">
            Click to select or drag a flood photograph here
          </p>
          <p className="text-xs text-slate-400 mt-1">
            JPG, JPEG, PNG, or WEBP · Previewed locally before AI analysis
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          <AnnotatedImageViewer
            imageDataUrl={imageDataUrl}
            imageName={imageName}
            detections={detections}
            activeCategoryFilter={categoryFilter}
            onCategoryFilterChange={setCategoryFilter}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-slate-300 truncate max-w-[65%]">
              <ImageIcon className="h-3.5 w-3.5 text-blue-400 shrink-0" aria-hidden="true" />
              <span className="truncate">{imageName || 'Uploaded photograph'}</span>
              {fileSizeLabel && (
                <span className="font-mono text-slate-400 shrink-0">· {fileSizeLabel}</span>
              )}
            </span>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => inputRef.current?.click()}
                className="text-blue-400 hover:text-blue-300 disabled:opacity-50 font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
              >
                Replace Image
              </button>

              {onAnalyzeImage && (
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={onAnalyzeImage}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900/50 disabled:text-slate-300 disabled:cursor-not-allowed px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                      <span>Analyzing Image...</span>
                    </>
                  ) : (
                    <>
                      <ScanSearch className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Analyze Image</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {errorMessage && (
        <p className="text-xs text-red-300 bg-red-950/40 border border-red-800/50 rounded-md px-3 py-2">
          {errorMessage}
        </p>
      )}
    </section>
  );
}
