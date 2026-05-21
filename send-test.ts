import { env } from './apps/backend/src/config/env';

async function sendTestMessage() {
  const number = '8825616800';
  const text = 'PANNI';
  const instanceName = encodeURIComponent(env.evolutionInstanceName);
  const url = `${env.evolutionApiUrl}/message/sendText/${instanceName}`;

  console.log(`Sending message to ${number} via ${url}...`);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.evolutionApiKey,
      },
      body: JSON.stringify({ number, text }),
    });

    const data = await response.json();
    if (!response.ok) {
      console.error('Failed to send:', response.status, data);
    } else {
      console.log('Success!', data);
    }
  } catch (err) {
    console.error('Error:', err);
  }
}

sendTestMessage();
