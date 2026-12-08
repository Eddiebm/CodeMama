/**
 * GET /api/news
 *
 * Query params:
 *   type=company&name=Pfizer          → news for a specific company
 *   type=industry&topic=partnerships  → industry-level feed
 *   type=industry&topic=mna
 *   type=industry&topic=clinical
 *   type=industry&topic=ovarian
 *   type=industry&topic=ras
 *   type=industry&topic=cancer
 *   type=industry&topic=all           (default)
 *   type=indication&query=HGSOC       → freeform indication search (for program tabs)
 *   max=8                             → optional max items (default 8)
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  fetchCompanyNews,
  fetchIndustryNews,
  fetchIndicationNews,
  type IndustryTopic,
} from '@/lib/newsClient';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const type       = searchParams.get('type') || 'industry';
  const name       = searchParams.get('name') || '';
  const topic      = (searchParams.get('topic') || 'all') as IndustryTopic;
  const query      = searchParams.get('query') || '';
  const max        = Math.min(parseInt(searchParams.get('max') || '8', 10), 20);

  try {
    if (type === 'company') {
      if (!name) return NextResponse.json({ error: 'name is required' }, { status: 400 });
      const items = await fetchCompanyNews(name, max);
      return NextResponse.json({ type: 'company', name, items });
    }

    if (type === 'indication') {
      if (!query) return NextResponse.json({ error: 'query is required' }, { status: 400 });
      const items = await fetchIndicationNews(query, max);
      return NextResponse.json({ type: 'indication', query, items });
    }

    // industry
    const items = await fetchIndustryNews(topic, max);
    return NextResponse.json({ type: 'industry', topic, items });
  } catch (err: any) {
    console.error('[news] error:', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
