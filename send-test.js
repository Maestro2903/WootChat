require('dotenv').config();

async function sendTestMessage() {
  const number = '918825616800'; // Added 91 country code
  const text = 'PANNI';
  const instanceName = encodeURIComponent(process.env.EVOLUTION_INSTANCE_NAME || 'Alloy HQ');
  const apiUrl = process.env.EVOLUTION_API_URL || 'http://54.145.251.46';
  const apiKey = process.env.EVOLUTION_API_KEY || '66A3AF83F19B-42A3-991C-8F3914656F4D';
  
  const url = `${apiUrl}/message/sendText/${instanceName}`;

  console.log(`Sending message to ${number} via ${url}...`);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: apiKey,
      },
      body: JSON.stringify({ number, text }),
    });

    const data = await response.json();
    if (!response.ok) {
      console.error('Failed to send:', response.status, JSON.stringify(data, null, 2));
    } else {
      console.log('Success!', data);
    }
  } catch (err) {
    console.error('Error:', err);
  }
}

sendTestMessage();
