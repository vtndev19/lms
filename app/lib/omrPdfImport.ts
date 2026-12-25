export interface RenderedPdfPage {
  pageNumber: number;
  totalPages: number;
  uploadBase64: string;
  previewDataUrl: string;
}

function resizeToPreview(source: HTMLCanvasElement, maxLongEdge = 900, quality = 0.65): string {
  const scale = Math.min(1, maxLongEdge / Math.max(source.width, source.height));
  const dw = Math.max(1, Math.round(source.width * scale));
  const dh = Math.max(1, Math.round(source.height * scale));
  const out = document.createElement("canvas");
  out.width = dw;
  out.height = dh;
  const ctx = out.getContext("2d");
  if (!ctx) return source.toDataURL("image/jpeg", quality);
  ctx.drawImage(source, 0, 0, dw, dh);
  return out.toDataURL("image/jpeg", quality);
}

/**
 * Đọc từng trang PDF bằng pdfjs-dist trực tiếp trên trình duyệt (không giữ toàn bộ trang trong RAM).
 */
export async function streamPdfPagesForOmr(
  file: File,
  onPage: (page: RenderedPdfPage) => Promise<void>
): Promise<number> {
  const [pdfjs, workerMod] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);

  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;

  const workCanvas = document.createElement("canvas");
  const ctx = workCanvas.getContext("2d");
  if (!ctx) {
    await loadingTask.destroy();
    throw new Error("Không khởi tạo được canvas đọc trang PDF.");
  }

  try {
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      const page = await pdfDoc.getPage(pageNumber);
      const baseVp = page.getViewport({ scale: 1 });
      const longEdge = Math.max(baseVp.width, baseVp.height, 1);
      const scale = Math.min(3.5, Math.max(1.5, 1900 / longEdge));
      const viewport = page.getViewport({ scale });

      workCanvas.width = Math.max(1, Math.round(viewport.width));
      workCanvas.height = Math.max(1, Math.round(viewport.height));

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, workCanvas.width, workCanvas.height);

      await page.render({
        canvas: workCanvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      const uploadBase64 = workCanvas.toDataURL("image/jpeg", 0.88);
      const previewDataUrl = resizeToPreview(workCanvas, 900, 0.65);
      page.cleanup();

      await onPage({
        pageNumber,
        totalPages,
        uploadBase64,
        previewDataUrl,
      });
    }
  } finally {
    await pdfDoc.cleanup();
    await loadingTask.destroy();
  }

  return totalPages;
}
