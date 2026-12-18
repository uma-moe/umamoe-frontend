export interface DocumentPictureInPictureApi {
  requestWindow(options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
    preferInitialWindowPlacement?: boolean;
  }): Promise<Window>;
  readonly window?: Window | null;
}

export interface CompanionPipHandle {
  close: () => void;
}

export interface OpenCompanionPipOptions {
  win?: Window;
  src?: string;
  onClose?: () => void;
}

type WindowWithDocumentPip = Window & {
  documentPictureInPicture?: DocumentPictureInPictureApi;
};

const DEFAULT_PIP_WIDTH = 440;
const DEFAULT_PIP_HEIGHT = 780;
const DEFAULT_PIP_SRC = '/companion?pip=1';

export function isCompanionPipMode(search: string): boolean {
  return new URLSearchParams(search).get('pip') === '1';
}

export function isDocumentPipSupported(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined
): boolean {
  if (!win) return false;
  const api = (win as WindowWithDocumentPip).documentPictureInPicture;
  return 'documentPictureInPicture' in win && typeof api?.requestWindow === 'function';
}

export function computePipWindowSize(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined
): { width: number; height: number } {
  const rawWidth = Number(win?.screen?.availWidth || win?.screen?.width || 0);
  const rawHeight = Number(win?.screen?.availHeight || win?.screen?.height || 0);
  const width =
    Number.isFinite(rawWidth) && rawWidth > 0
      ? Math.max(1, Math.min(DEFAULT_PIP_WIDTH, Math.floor(rawWidth)))
      : DEFAULT_PIP_WIDTH;
  const height =
    Number.isFinite(rawHeight) && rawHeight > 0
      ? Math.max(1, Math.min(DEFAULT_PIP_HEIGHT, Math.floor(rawHeight)))
      : DEFAULT_PIP_HEIGHT;
  return { width, height };
}

export async function openCompanionPipWindow(
  options: OpenCompanionPipOptions = {}
): Promise<CompanionPipHandle> {
  const win = options.win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win || !isDocumentPipSupported(win)) {
    throw new Error('Document Picture-in-Picture is not supported in this browser.');
  }

  const pipApi = (win as WindowWithDocumentPip).documentPictureInPicture!;
  const { width, height } = computePipWindowSize(win);
  const pipWindow = await pipApi.requestWindow({ width, height });
  const pipDoc = pipWindow.document;

  pipDoc.title = 'uma.moe Companion';
  pipDoc.documentElement.style.margin = '0';
  pipDoc.documentElement.style.padding = '0';
  pipDoc.documentElement.style.width = '100%';
  pipDoc.documentElement.style.height = '100%';
  pipDoc.documentElement.style.overflow = 'hidden';

  if (pipDoc.body) {
    pipDoc.body.style.margin = '0';
    pipDoc.body.style.padding = '0';
    pipDoc.body.style.width = '100%';
    pipDoc.body.style.height = '100%';
    pipDoc.body.style.overflow = 'hidden';
  }

  const iframe = pipDoc.createElement('iframe');
  iframe.src = options.src ?? DEFAULT_PIP_SRC;
  iframe.title = 'uma.moe Companion';
  iframe.style.display = 'block';
  iframe.style.width = '100%';
  iframe.style.height = '100%';
  iframe.style.border = '0';

  const root = pipDoc.body ?? pipDoc.documentElement;
  if (typeof root.replaceChildren === 'function') {
    root.replaceChildren(iframe);
  } else {
    root.textContent = '';
    root.appendChild(iframe);
  }

  let closed = false;
  const handlePageHide = (): void => {
    if (closed) return;
    closed = true;
    pipWindow.removeEventListener('pagehide', handlePageHide);
    options.onClose?.();
  };

  pipWindow.addEventListener('pagehide', handlePageHide);

  return {
    close: () => {
      if (closed) return;
      closed = true;
      pipWindow.removeEventListener('pagehide', handlePageHide);
      try {
        if (!pipWindow.closed) {
          pipWindow.close();
        }
      } finally {
        options.onClose?.();
      }
    }
  };
}
