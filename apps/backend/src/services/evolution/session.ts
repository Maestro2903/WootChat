import { env } from '../../config/env';

/**
 * Check the connection state of the Evolution API instance.
 */
export async function getConnectionState(): Promise<{
  connected: boolean;
  state?: string;
  error?: string;
}> {
  try {
    const instanceName = encodeURIComponent(env.evolutionInstanceName);
    const url = `${env.evolutionApiUrl}/instance/connectionState/${instanceName}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        apikey: env.evolutionApiKey,
      },
    });

    const data = (await response.json()) as any;

    if (!response.ok) {
      return {
        connected: false,
        error: `Evolution API error: ${response.status}`,
      };
    }

    const state = data?.instance?.state || data?.state || 'unknown';
    return {
      connected: state === 'open',
      state,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { connected: false, error: message };
  }
}

/**
 * Request a QR code to connect the WhatsApp instance.
 */
export async function connectInstance(): Promise<{
  success: boolean;
  qrCode?: string;
  error?: string;
}> {
  try {
    const instanceName = encodeURIComponent(env.evolutionInstanceName);
    const url = `${env.evolutionApiUrl}/instance/connect/${instanceName}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        apikey: env.evolutionApiKey,
      },
    });

    const data = (await response.json()) as any;

    if (!response.ok) {
      return {
        success: false,
        error: `Evolution API error: ${response.status}`,
      };
    }

    return {
      success: true,
      qrCode: data?.base64 || data?.qrcode?.base64,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { success: false, error: message };
  }
}
