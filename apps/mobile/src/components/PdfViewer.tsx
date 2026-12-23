import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, Share2, ZoomIn, ZoomOut } from 'lucide-react';
import { fetchBinaryBlob } from '../api';

interface PdfViewerProps {
  title: string;
  subtitle?: string;
  fetchUrl: string;
  fetchMethod?: 'GET' | 'POST';
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function PdfViewer({ title, subtitle, fetchUrl, fetchMethod = 'GET', onClose, onToast }: PdfViewerProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [filename, setFilename] = useState('GoVyapar-Document.pdf');
  const [blobRef, setBlobRef] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    let active = true;
    let url: string | null = null;
    setLoading(true);
    setError('');
    fetchBinaryBlob(fetchUrl, { method: fetchMethod })
      .then(({ blob, filename: fn }) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setBlobRef(blob);
        setBlobUrl(url);
        setFilename(fn);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load PDF');
        setLoading(false);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [fetchUrl, fetchMethod]);

  const handleDownload = () => {
    if (!blobUrl) return;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.click();
    onToast(`Downloaded ${filename}`);
  };

  const handleShare = async () => {
    if (!blobRef) return;
    try {
      const file = new File([blobRef], filename, { type: 'application/pdf' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, files: [file] });
      } else {
        handleDownload();
      }
    } catch {
      // user cancelled share
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: '#E2E8F0', display: 'flex', flexDirection: 'column', maxWidth: 430, margin: '0 auto' }}>
      <div style={{ background: '#2264EC', color: '#FFF', padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, paddingTop: 'max(10px, env(safe-area-inset-top))' }}>
        <button className="hero-icon-btn" onClick={onClose} aria-label="Back">
          <ArrowLeft size={20} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
          {subtitle && <div style={{ fontSize: 11, opacity: 0.88 }}>{subtitle}</div>}
        </div>
        <button className="hero-icon-btn" onClick={handleShare} aria-label="Share PDF">
          <Share2 size={18} />
        </button>
        <button className="hero-icon-btn" onClick={handleDownload} aria-label="Download PDF">
          <Download size={18} />
        </button>
      </div>

      {/* Zoom bar */}
      <div style={{ background: '#103D68', color: '#FFF', padding: '6px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
        <span>{filename}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => setZoom((z) => Math.max(75, z - 25))}
            style={{ border: 'none', background: 'rgba(255,255,255,0.18)', color: '#FFF', borderRadius: 6, width: 32, height: 28, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            aria-label="Zoom out"
          >
            <ZoomOut size={15} />
          </button>
          <span style={{ minWidth: 38, textAlign: 'center', fontWeight: 700 }}>{zoom}%</span>
          <button
            onClick={() => setZoom((z) => Math.min(200, z + 25))}
            style={{ border: 'none', background: 'rgba(255,255,255,0.18)', color: '#FFF', borderRadius: 6, width: 32, height: 28, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            aria-label="Zoom in"
          >
            <ZoomIn size={15} />
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 10 }}>
        {loading && <div className="card" style={{ textAlign: 'center', marginTop: 40 }}>Generating PDF from server…</div>}
        {error && <div className="card" style={{ color: '#B91C1C', marginTop: 40 }}>{error}</div>}
        {!loading && !error && blobUrl && (
          <div style={{ width: `${zoom}%`, minHeight: '82vh', transformOrigin: 'top left' }}>
            <iframe
              src={`${blobUrl}#toolbar=0&navpanes=0`}
              title={title}
              style={{ width: '100%', height: '82vh', border: '1px solid #CBD5E1', borderRadius: 8, background: '#FFF' }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
