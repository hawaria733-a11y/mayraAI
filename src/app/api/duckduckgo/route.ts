import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q');

  if (!q) {
    return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
  }

  try {
    const url = new URL('https://api.duckduckgo.com/');
    url.searchParams.set('q', q);
    url.searchParams.set('format', 'json');
    url.searchParams.set('no_html', '1');
    url.searchParams.set('skip_disambig', '1');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000); // 8s timeout

    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'MayraAI/1.0 (https://localhost; local-development)',
        'Accept': 'application/json',
      },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`DuckDuckGo returned HTTP ${response.status}`);
    }

    const data = await response.json();

    // Try to extract the most useful piece of info
    let answer: string = data.AbstractText || data.Answer || '';

    if (!answer && Array.isArray(data.RelatedTopics) && data.RelatedTopics.length > 0) {
      answer = data.RelatedTopics[0]?.Text ?? '';
    }

    // Trim to keep context concise
    if (answer.length > 500) answer = answer.substring(0, 500).trim();

    return NextResponse.json({
      success: true,
      query: q,
      answer,
      source: data.AbstractURL || 'https://duckduckgo.com',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('DuckDuckGo API Error:', message);
    // Return success:false instead of HTTP 500 so client degrades gracefully
    return NextResponse.json({ success: false, answer: '', error: message });
  }
}
