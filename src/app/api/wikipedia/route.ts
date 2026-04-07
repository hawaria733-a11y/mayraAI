import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q');

  if (!q) {
    return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
  }

  try {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    url.searchParams.set('action', 'query');
    url.searchParams.set('prop', 'extracts');
    url.searchParams.set('exintro', '1');
    url.searchParams.set('explaintext', '1');
    url.searchParams.set('titles', q);
    url.searchParams.set('format', 'json');
    url.searchParams.set('redirects', '1');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000); // 8s timeout

    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        // Wikipedia API requires a descriptive User-Agent
        'User-Agent': 'MayraAI/1.0 (https://localhost; local-development)',
        'Accept': 'application/json',
      },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`Wikipedia returned HTTP ${response.status}`);
    }

    const data = await response.json();
    const pages = data?.query?.pages;
    let answer = '';
    let pageId: string | null = null;

    if (pages) {
      const pageKeys = Object.keys(pages);
      if (pageKeys.length > 0 && pageKeys[0] !== '-1') {
        pageId = pageKeys[0];
        const extract: string = pages[pageId].extract ?? '';
        // Trim to first 500 chars to keep context concise
        answer = extract.substring(0, 500).trim();
      }
    }

    return NextResponse.json({
      success: true,
      query: q,
      answer,
      source: pageId ? `https://en.wikipedia.org/?curid=${pageId}` : 'https://en.wikipedia.org',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Wikipedia API Error:', message);
    // Return success:false instead of HTTP 500 so client degrades gracefully
    return NextResponse.json({ success: false, answer: '', error: message });
  }
}
