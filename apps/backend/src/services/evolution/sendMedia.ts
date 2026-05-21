import { env } from '../../config/env';
import fs from 'fs';
import path from 'path';

/**
 * Send a media message (image or document) via Evolution API.
 */
export async function sendMediaMessage(
  phoneNumber: string,
  mediaUrl: string,
  mediaType: 'image' | 'document',
  caption?: string
): Promise<{ success: boolean; response?: unknown; error?: string }> {
  try {
    const number = phoneNumber.replace(/^\+/, '');

    // Determine the correct endpoint
    const endpoint = mediaType === 'image'
      ? 'sendMedia'
      : 'sendDocument';

    const url = `${env.evolutionApiUrl}/message/${endpoint}/${env.evolutionInstanceName}`;

    // If it's a local file path, convert to base64
    let mediaPayload: string;
    let fileName: string | undefined;

    if (mediaUrl.startsWith('/uploads/') || mediaUrl.startsWith('./uploads/')) {
      const fullPath = path.resolve(env.uploadDir, path.basename(mediaUrl));
      if (!fs.existsSync(fullPath)) {
        return { success: false, error: `Media file not found: ${fullPath}` };
      }
      const fileBuffer = fs.readFileSync(fullPath);
      mediaPayload = fileBuffer.toString('base64');
      fileName = path.basename(mediaUrl);
    } else {
      // Assume it's a URL
      mediaPayload = mediaUrl;
    }

    const body: Record<string, unknown> = {
      number,
      mediatype: mediaType,
      media: mediaPayload,
    };

    if (caption) {
      body.caption = caption;
    }

    if (fileName) {
      body.fileName = fileName;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.evolutionApiKey,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: `Evolution API error: ${response.status} - ${JSON.stringify(data)}`,
        response: data,
      };
    }

    return { success: true, response: data };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { success: false, error: `Failed to send media: ${message}` };
  }
}
