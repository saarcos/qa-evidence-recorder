import { useEffect, useState } from "react";
import type { Screenshot } from "@/core/model/bug";

interface ScreenshotPreviewProps {
  screenshotId: string;
  load: (screenshotId: string) => Promise<Screenshot | null>;
  description: string;
}

export function ScreenshotPreview({ screenshotId, load, description }: ScreenshotPreviewProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let shown = true;
    let created: string | null = null;
    load(screenshotId).then(
      (screenshot) => {
        if (!shown) return;
        if (!screenshot) {
          setFailed(true);
          return;
        }
        created = URL.createObjectURL(screenshot.image);
        setUrl(created);
      },
      () => {
        if (shown) setFailed(true);
      },
    );
    return () => {
      shown = false;
      if (created !== null) URL.revokeObjectURL(created);
    };
  }, [load, screenshotId]);

  if (failed) return <p className="hint">The screenshot could not be shown.</p>;
  return url === null ? null : <img src={url} alt={description} />;
}
