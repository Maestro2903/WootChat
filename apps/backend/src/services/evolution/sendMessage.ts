import { env } from '../../config/env';

/**
 * Send a text message via Evolution API.
 */
export async function sendTextMessage(
  phoneNumber: string,
  text: string
): Promise<{ success: boolean; response?: unknown; error?: string }> {
  try {
    const instanceName = encodeURIComponent(env.evolutionInstanceName);
    const url = `${env.evolutionApiUrl}/message/sendText/${instanceName}`;

    // Evolution API expects phone without the + prefix
    const number = phoneNumber.replace(/^\+/, '');

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.evolutionApiKey,
      },
      body: JSON.stringify({
        number,
        text,
      }),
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
    return { success: false, error: `Failed to send message: ${message}` };
  }
}
