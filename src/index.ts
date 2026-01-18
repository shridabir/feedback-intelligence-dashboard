/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker
 *
 * Bind resources to your worker in `wrangler.jsonc`. After adding bindings, a type definition for the
 * `Env` object can be regenerated with `npm run cf-typegen`.
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

import { seedDatabase } from './mockData';

export interface Env {
  DB: D1Database;
  AI: any;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      if (url.pathname === '/api/seed') {
        await seedDatabase(env.DB, env.AI);
        return new Response(JSON.stringify({ success: true, message: 'Database seeded successfully' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (url.pathname === '/api/feedback') {
        const source = url.searchParams.get('source');
        const sentiment = url.searchParams.get('sentiment');
        const category = url.searchParams.get('category');

        let query = 'SELECT * FROM feedback WHERE 1=1';
        const params: string[] = [];

        if (source) {
          query += ' AND source = ?';
          params.push(source);
        }
        if (sentiment) {
          query += ' AND sentiment = ?';
          params.push(sentiment);
        }
        if (category) {
          query += ' AND category = ?';
          params.push(category);
        }

        query += ' ORDER BY created_at DESC LIMIT 100';

        const stmt = params.length > 0 
          ? env.DB.prepare(query).bind(...params)
          : env.DB.prepare(query);

        const { results } = await stmt.all();

        return new Response(JSON.stringify(results), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (url.pathname === '/api/stats') {
        const stats = await generateStats(env.DB);
        return new Response(JSON.stringify(stats), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (url.pathname === '/api/trends') {
        const trends = await getTrends(env.DB);
        return new Response(JSON.stringify(trends), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (url.pathname === '/api/analyze') {
        if (request.method !== 'POST') {
          return new Response('Method not allowed', { status: 405 });
        }

        const body = await request.json() as { content: string; source: string; author?: string };
        const analysis = await analyzeWithAI(env.AI, body.content);

        await env.DB.prepare(`
          INSERT INTO feedback (source, content, author, sentiment, category, urgency_score, analyzed)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).bind(
          body.source,
          body.content,
          body.author || 'anonymous',
          analysis.sentiment,
          analysis.category,
          analysis.urgency,
          true
        ).run();

        return new Response(JSON.stringify({ success: true, analysis }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (url.pathname === '/' || url.pathname === '/index.html') {
        return new Response(getDashboardHTML(), {
          headers: { 'Content-Type': 'text/html' }
        });
      }

      return new Response('Not found', { status: 404 });

    } catch (error) {
      console.error('Error:', error);
      return new Response(JSON.stringify({ error: String(error) }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  },
};

async function generateStats(db: D1Database) {
  const totalResult = await db.prepare('SELECT COUNT(*) as total FROM feedback').first();
  const total = (totalResult?.total as number) || 0;

  const sentimentResult = await db.prepare(`
    SELECT sentiment, COUNT(*) as count 
    FROM feedback 
    GROUP BY sentiment
  `).all();

  const categoryResult = await db.prepare(`
    SELECT category, COUNT(*) as count 
    FROM feedback 
    GROUP BY category 
    ORDER BY count DESC
  `).all();

  const sourceResult = await db.prepare(`
    SELECT source, COUNT(*) as count 
    FROM feedback 
    GROUP BY source
  `).all();

  const urgentResult = await db.prepare(`
    SELECT COUNT(*) as count 
    FROM feedback 
    WHERE urgency_score >= 8
  `).first();

  const avgUrgencyResult = await db.prepare(`
    SELECT AVG(urgency_score) as avg 
    FROM feedback
  `).first();

  return {
    total,
    sentiment: sentimentResult.results,
    categories: categoryResult.results,
    sources: sourceResult.results,
    urgentCount: (urgentResult?.count as number) || 0,
    avgUrgency: Math.round(((avgUrgencyResult?.avg as number) || 0) * 10) / 10
  };
}

async function getTrends(db: D1Database) {
  const result = await db.prepare(`
    SELECT 
      DATE(created_at) as date,
      COUNT(*) as count,
      AVG(urgency_score) as avg_urgency,
      SUM(CASE WHEN sentiment = 'positive' THEN 1 ELSE 0 END) as positive,
      SUM(CASE WHEN sentiment = 'negative' THEN 1 ELSE 0 END) as negative,
      SUM(CASE WHEN sentiment = 'neutral' THEN 1 ELSE 0 END) as neutral
    FROM feedback
    GROUP BY DATE(created_at)
    ORDER BY date DESC
    LIMIT 30
  `).all();

  return result.results;
}

async function analyzeWithAI(ai: any, content: string) {
  // Simple keyword-based analysis (more reliable than AI parsing)
  const lowerContent = content.toLowerCase();
  
  // Determine sentiment
  let sentiment: 'positive' | 'neutral' | 'negative' = 'neutral';
  if (lowerContent.includes('love') || lowerContent.includes('excellent') || 
      lowerContent.includes('great') || lowerContent.includes('wow') || 
      lowerContent.includes('thank')) {
    sentiment = 'positive';
  } else if (lowerContent.includes('bug') || lowerContent.includes('error') || 
             lowerContent.includes('slow') || lowerContent.includes('frustrating') ||
             lowerContent.includes('confusing') || lowerContent.includes('down')) {
    sentiment = 'negative';
  }

  // Determine category
  let category: 'bug' | 'feature_request' | 'question' | 'complaint' | 'praise' = 'question';
  if (lowerContent.includes('bug') || lowerContent.includes('error') || lowerContent.includes('fail')) {
    category = 'bug';
  } else if (lowerContent.includes('feature request') || lowerContent.includes('add support') || 
             lowerContent.includes('enhancement') || lowerContent.includes('request:')) {
    category = 'feature_request';
  } else if (lowerContent.includes('thank') || lowerContent.includes('love') || 
             lowerContent.includes('excellent') || lowerContent.includes('game-changer')) {
    category = 'praise';
  } else if (lowerContent.includes('slow') || lowerContent.includes('confusing') || 
             lowerContent.includes('frustrated') || lowerContent.includes('disappointed')) {
    category = 'complaint';
  } else if (lowerContent.includes('how') || lowerContent.includes('can i') || 
             lowerContent.includes('is there') || lowerContent.includes('?')) {
    category = 'question';
  }

  // Determine urgency
  let urgency = 5;
  if (lowerContent.includes('critical') || lowerContent.includes('urgent') || 
      lowerContent.includes('down') || lowerContent.includes('blocks')) {
    urgency = 9;
  } else if (lowerContent.includes('bug') || lowerContent.includes('error')) {
    urgency = 7;
  } else if (lowerContent.includes('love') || lowerContent.includes('great')) {
    urgency = 3;
  }

  return { sentiment, category, urgency };
}

function getDashboardHTML() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Feedback Intelligence Dashboard</title>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 20px;
        }
        .container { max-width: 1400px; margin: 0 auto; }
        .header {
            background: white;
            padding: 30px;
            border-radius: 16px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.1);
            margin-bottom: 30px;
        }
        h1 { color: #2d3748; font-size: 32px; margin-bottom: 10px; }
        .subtitle { color: #718096; font-size: 16px; }
        .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
            gap: 20px;
            margin-bottom: 30px;
        }
        .stat-card {
            background: white;
            padding: 25px;
            border-radius: 12px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.08);
        }
        .stat-label {
            color: #718096;
            font-size: 14px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 8px;
        }
        .stat-value { color: #2d3748; font-size: 36px; font-weight: bold; }
        .stat-subtitle { color: #a0aec0; font-size: 13px; margin-top: 5px; }
        .charts-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
            gap: 20px;
            margin-bottom: 30px;
        }
        .chart-card {
            background: white;
            padding: 25px;
            border-radius: 12px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.08);
        }
        .chart-title {
            font-size: 18px;
            font-weight: 600;
            color: #2d3748;
            margin-bottom: 20px;
        }
        .feedback-section {
            background: white;
            padding: 30px;
            border-radius: 12px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.08);
        }
        .filters {
            display: flex;
            gap: 15px;
            margin-bottom: 25px;
            flex-wrap: wrap;
        }
        select, button {
            padding: 10px 20px;
            border: 2px solid #e2e8f0;
            border-radius: 8px;
            font-size: 14px;
            background: white;
            cursor: pointer;
            transition: all 0.2s;
        }
        select:hover, button:hover { border-color: #667eea; }
        button {
            background: #667eea;
            color: white;
            border: none;
            font-weight: 600;
        }
        button:hover { background: #5568d3; }
        .feedback-item {
            padding: 20px;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            margin-bottom: 15px;
            transition: all 0.2s;
        }
        .feedback-item:hover {
            box-shadow: 0 4px 12px rgba(0,0,0,0.1);
            transform: translateY(-2px);
        }
        .feedback-meta {
            display: flex;
            gap: 15px;
            margin-bottom: 10px;
            flex-wrap: wrap;
        }
        .badge {
            padding: 4px 12px;
            border-radius: 12px;
            font-size: 12px;
            font-weight: 600;
            text-transform: uppercase;
        }
        .badge-source { background: #edf2f7; color: #2d3748; }
        .badge-positive { background: #c6f6d5; color: #22543d; }
        .badge-negative { background: #fed7d7; color: #742a2a; }
        .badge-neutral { background: #e2e8f0; color: #2d3748; }
        .badge-urgent { background: #feb2b2; color: #742a2a; animation: pulse 2s infinite; }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.7; } }
        .feedback-content { color: #4a5568; line-height: 1.6; margin-bottom: 8px; }
        .feedback-author { color: #a0aec0; font-size: 13px; }
        .loading { text-align: center; padding: 40px; color: #718096; }
        .seed-button { background: #48bb78; margin-left: auto; }
        .seed-button:hover { background: #38a169; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>📊 Feedback Intelligence Dashboard</h1>
            <p class="subtitle">AI-powered feedback analysis across all channels</p>
        </div>

        <div class="stats-grid" id="statsGrid">
            <div class="loading">Loading statistics...</div>
        </div>

        <div class="charts-grid">
            <div class="chart-card">
                <h3 class="chart-title">Sentiment Distribution</h3>
                <canvas id="sentimentChart"></canvas>
            </div>
            <div class="chart-card">
                <h3 class="chart-title">Feedback by Source</h3>
                <canvas id="sourceChart"></canvas>
            </div>
            <div class="chart-card">
                <h3 class="chart-title">Category Breakdown</h3>
                <canvas id="categoryChart"></canvas>
            </div>
        </div>

        <div class="feedback-section">
            <div class="filters">
                <select id="sourceFilter">
                    <option value="">All Sources</option>
                    <option value="discord">Discord</option>
                    <option value="github">GitHub</option>
                    <option value="twitter">Twitter</option>
                    <option value="support">Support</option>
                </select>
                <select id="sentimentFilter">
                    <option value="">All Sentiments</option>
                    <option value="positive">Positive</option>
                    <option value="neutral">Neutral</option>
                    <option value="negative">Negative</option>
                </select>
                <select id="categoryFilter">
                    <option value="">All Categories</option>
                    <option value="bug">Bug</option>
                    <option value="feature_request">Feature Request</option>
                    <option value="question">Question</option>
                    <option value="complaint">Complaint</option>
                    <option value="praise">Praise</option>
                </select>
                <button onclick="loadFeedback()">Apply Filters</button>
                <button class="seed-button" onclick="seedDatabase()">Seed Database</button>
            </div>
            <div id="feedbackList">
                <div class="loading">Loading feedback...</div>
            </div>
        </div>
    </div>

    <script>
        let sentimentChart, sourceChart, categoryChart;

        async function loadStats() {
            try {
                const response = await fetch('/api/stats');
                const stats = await response.json();

                document.getElementById('statsGrid').innerHTML = \`
                    <div class="stat-card">
                        <div class="stat-label">Total Feedback</div>
                        <div class="stat-value">\${stats.total}</div>
                        <div class="stat-subtitle">All channels</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-label">Urgent Issues</div>
                        <div class="stat-value">\${stats.urgentCount}</div>
                        <div class="stat-subtitle">Score ≥ 8</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-label">Avg Urgency</div>
                        <div class="stat-value">\${stats.avgUrgency}</div>
                        <div class="stat-subtitle">Out of 10</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-label">Top Category</div>
                        <div class="stat-value">\${stats.categories[0]?.category || 'N/A'}</div>
                        <div class="stat-subtitle">\${stats.categories[0]?.count || 0} items</div>
                    </div>
                \`;

                renderCharts(stats);
            } catch (error) {
                console.error('Error loading stats:', error);
            }
        }

        function renderCharts(stats) {
            const sentimentData = {
                labels: stats.sentiment.map(s => s.sentiment.charAt(0).toUpperCase() + s.sentiment.slice(1)),
                datasets: [{
                    data: stats.sentiment.map(s => s.count),
                    backgroundColor: ['#48bb78', '#cbd5e0', '#fc8181']
                }]
            };

            const sourceData = {
                labels: stats.sources.map(s => s.source.charAt(0).toUpperCase() + s.source.slice(1)),
                datasets: [{
                    data: stats.sources.map(s => s.count),
                    backgroundColor: ['#667eea', '#764ba2', '#f093fb', '#4facfe']
                }]
            };

            const categoryData = {
                labels: stats.categories.map(c => c.category.replace('_', ' ').split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')),
                datasets: [{
                    data: stats.categories.map(c => c.count),
                    backgroundColor: ['#fc8181', '#63b3ed', '#fbd38d', '#f687b3', '#9ae6b4']
                }]
            };

            if (sentimentChart) sentimentChart.destroy();
            if (sourceChart) sourceChart.destroy();
            if (categoryChart) categoryChart.destroy();

            sentimentChart = new Chart(document.getElementById('sentimentChart'), {
                type: 'doughnut',
                data: sentimentData,
                options: { responsive: true, maintainAspectRatio: true }
            });

            sourceChart = new Chart(document.getElementById('sourceChart'), {
                type: 'pie',
                data: sourceData,
                options: { responsive: true, maintainAspectRatio: true }
            });

            categoryChart = new Chart(document.getElementById('categoryChart'), {
                type: 'bar',
                data: categoryData,
                options: { 
                    responsive: true, 
                    maintainAspectRatio: true,
                    scales: { y: { beginAtZero: true } }
                }
            });
        }

        async function loadFeedback() {
            const source = document.getElementById('sourceFilter').value;
            const sentiment = document.getElementById('sentimentFilter').value;
            const category = document.getElementById('categoryFilter').value;

            const params = new URLSearchParams();
            if (source) params.append('source', source);
            if (sentiment) params.append('sentiment', sentiment);
            if (category) params.append('category', category);

            try {
                const response = await fetch('/api/feedback?' + params);
                const feedback = await response.json();

                const feedbackHTML = feedback.map(item => \`
                    <div class="feedback-item">
                        <div class="feedback-meta">
                            <span class="badge badge-source">\${item.source}</span>
                            <span class="badge badge-\${item.sentiment}">\${item.sentiment}</span>
                            <span class="badge" style="background: #bee3f8; color: #2c5282;">\${item.category.replace('_', ' ')}</span>
                            \${item.urgency_score >= 8 ? '<span class="badge badge-urgent">🔥 URGENT</span>' : ''}
                        </div>
                        <div class="feedback-content">\${item.content}</div>
                        <div class="feedback-author">by \${item.author} • Urgency: \${item.urgency_score}/10</div>
                    </div>
                \`).join('');

                document.getElementById('feedbackList').innerHTML = feedbackHTML || '<div class="loading">No feedback found</div>';
            } catch (error) {
                console.error('Error loading feedback:', error);
                document.getElementById('feedbackList').innerHTML = '<div class="loading">Error loading feedback</div>';
            }
        }

        async function seedDatabase() {
            if (!confirm('This will seed the database with mock feedback data. Continue?')) return;
            
            try {
                const response = await fetch('/api/seed');
                const result = await response.json();
                alert('Database seeded successfully!');
                loadStats();
                loadFeedback();
            } catch (error) {
                alert('Error seeding database: ' + error.message);
            }
        }

        loadStats();
        loadFeedback();
    </script>
</body>
</html>`;
}
