import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { MAX_TEXT_CHARS } from '../constants';
import type { Material } from '../types';

const TEXT_EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'json', 'html', 'htm', 'xml', 'log'];
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic'];

export function extensionOf(name: string): string {
  const match = /\.([^.]+)$/.exec(name);
  return match ? match[1].toLowerCase() : '';
}

export function isImageFile(mimeType: string, name = ''): boolean {
  return mimeType.startsWith('image/') || IMAGE_EXTENSIONS.includes(extensionOf(name));
}

export function isPdfFile(mimeType: string, name = ''): boolean {
  return mimeType === 'application/pdf' || extensionOf(name) === 'pdf';
}

export function isTextFile(mimeType: string, name = ''): boolean {
  return mimeType.startsWith('text/') || TEXT_EXTENSIONS.includes(extensionOf(name));
}

export function fileKind(material: Pick<Material, 'mimeType' | 'name'>): 'image' | 'pdf' | 'text' | 'doc' {
  if (isImageFile(material.mimeType, material.name)) return 'image';
  if (isPdfFile(material.mimeType, material.name)) return 'pdf';
  if (isTextFile(material.mimeType, material.name)) return 'text';
  return 'doc';
}

export function fileIcon(material: Pick<Material, 'mimeType' | 'name'>): string {
  const kind = fileKind(material);
  if (kind === 'image') return 'image';
  if (kind === 'pdf') return 'picture_as_pdf';
  if (kind === 'text') return 'docs';
  return 'draft';
}

export function fileTypeLabel(material: Pick<Material, 'mimeType' | 'name'>): string {
  const ext = extensionOf(material.name).toUpperCase();
  if (ext) return ext;
  const subtype = material.mimeType.split('/')[1];
  return subtype ? subtype.toUpperCase() : '文件';
}

async function readTextBlob(blob: Blob): Promise<string> {
  const text = await blob.text();
  return text.slice(0, MAX_TEXT_CHARS);
}

async function extractPdfText(blob: Blob): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const buffer = await blob.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages: string[] = [];
  const maxPages = Math.min(doc.numPages, 24);
  for (let i = 1; i <= maxPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) pages.push(`【第 ${i} 页】${text}`);
    if (pages.join('\n').length > MAX_TEXT_CHARS) break;
  }
  await doc.destroy();
  return pages.join('\n').slice(0, MAX_TEXT_CHARS);
}

export async function extractFileText(
  file: Blob,
  name: string,
  mimeType: string,
): Promise<{ text: string; status: 'ok' | 'none' | 'failed' }> {
  try {
    if (isTextFile(mimeType, name)) {
      return { text: await readTextBlob(file), status: 'ok' };
    }
    if (isPdfFile(mimeType, name)) {
      const text = await extractPdfText(file);
      return { text, status: text ? 'ok' : 'none' };
    }
  } catch (error) {
    console.warn('文件内容解析失败', error);
    return { text: '', status: 'failed' };
  }
  return { text: '', status: 'none' };
}

export async function imageToDataUrl(blob: Blob, maxSize = 1536, quality = 0.82): Promise<string> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas unavailable');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return blobToDataUrl(blob);
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
    reader.readAsDataURL(blob);
  });
}

const INVALID_FILENAME_CHARS = /[\\/:*?"<>|]/g;

async function shareNativeFile(blob: Blob, filename: string): Promise<boolean> {
  try {
    const dataUrl = await blobToDataUrl(blob);
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const safeName = filename.replace(INVALID_FILENAME_CHARS, '_').trim() || 'MiLearn-file';
    const written = await Filesystem.writeFile({
      path: `exports/${Date.now()}-${safeName}`,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    const canShare = await Share.canShare();
    if (!canShare.value) {
      throw new Error('当前设备不支持系统分享面板');
    }
    await Share.share({
      title: filename,
      dialogTitle: '保存或分享文件',
      files: [written.uri],
    });
    return true;
  } catch (error) {
    console.error('文件导出失败', error);
    const message = error instanceof Error ? error.message : String(error);
    window.alert(`文件导出失败：${message}`);
    return false;
  }
}

export async function downloadBlob(blob: Blob, filename: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    return shareNativeFile(blob, filename);
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

export function normalizeMaterialText(material: Material, maxChars = 6000): string {
  if (!material.text) return '';
  return material.text.replace(/\s+/g, ' ').trim().slice(0, maxChars);
}
