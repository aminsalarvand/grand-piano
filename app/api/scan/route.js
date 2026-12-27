export async function POST(req) {
  const fail = (error, status) => Response.json({ error }, { status });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return fail('Photo scan needs ANTHROPIC_API_KEY in .env.local', 500);
  const file = (await req.formData()).get('image');
  if (!file || file.size > 5e6) return fail('Choose an image under 5 MB', 400);
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-6', max_tokens: 8000,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: file.type, data: Buffer.from(await file.arrayBuffer()).toString('base64') } },
        { type: 'text', text: 'Transcribe this sheet music or note list. Reply with only space-separated tokens: notes like C4 or F#5, chords like [C4 E4 G4], rests as -, and :n after a token for length in quarter-note beats. If there is no music, reply NONE.' },
      ] }],
    }),
  });
  if (!res.ok) return fail('The scan service refused the request', 502);
  const data = await res.json();
  const notes = data.content.filter(c => c.type === 'text').map(c => c.text).join(' ').trim();
  if (!notes || notes === 'NONE') return fail('No music found in the photo', 422);
  return Response.json({ notes });
}
