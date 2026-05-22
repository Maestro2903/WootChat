async function test() {
  const res = await fetch('http://localhost:3001/api/queue/resume', { method: 'POST' });
  const data = await res.json();
  console.log('Resume result:', data);

  const stats = await fetch('http://localhost:3001/api/queue/stats').then(r => r.json());
  console.log('Stats:', stats);
}
test();
