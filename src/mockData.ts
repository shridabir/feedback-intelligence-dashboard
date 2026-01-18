export const mockFeedbackData = [
  {
    source: 'discord',
    content: 'The new dashboard is loading super slow for me. Takes like 10+ seconds to see my analytics. This is frustrating when I need quick insights.',
    author: 'dev_mike#1234'
  },
  {
    source: 'discord',
    content: 'Love the new Workers AI features! Just deployed my first AI-powered app in under an hour. The docs were crystal clear.',
    author: 'sarah_builds#5678'
  },
  {
    source: 'discord',
    content: 'Is there a way to bulk delete KV entries? I have 10k+ test entries I need to remove and doing it one by one is painful.',
    author: 'cleanup_crew#9012'
  },
  {
    source: 'github',
    content: 'Bug: D1 query fails with "database locked" error when running concurrent writes. This blocks our production deployment. Steps to reproduce included in issue.',
    author: 'techleadtom'
  },
  {
    source: 'github',
    content: 'Feature Request: Add support for WebSocket connections in Workers. This would enable real-time features without needing a separate infrastructure.',
    author: 'realtime_dev'
  },
  {
    source: 'github',
    content: 'Documentation for Workflows is missing error handling examples. I spent 3 hours figuring out how to catch and retry failed steps.',
    author: 'workflow_user_42'
  },
  {
    source: 'twitter',
    content: 'Just tried @Cloudflare Pages and WOW. Deployed in 30 seconds. This is the future of web deployment. 🚀',
    author: '@webdev_jane'
  },
  {
    source: 'twitter',
    content: '@Cloudflare your pricing page is confusing. I can\'t tell if Workers AI usage is included in my plan or billed separately. Need clarity!',
    author: '@confused_founder'
  },
  {
    source: 'twitter',
    content: 'Anyone else getting 522 errors with Cloudflare today? Our site has been down for 2 hours. This is urgent! @CloudflareHelp',
    author: '@ecommerce_ops'
  },
  {
    source: 'support',
    content: 'We upgraded to Pro plan but still hitting rate limits on API calls. Expected the limits to increase immediately. Can someone help clarify what limits apply?',
    author: 'tickets@startup.com'
  },
  {
    source: 'support',
    content: 'Request: We need HIPAA compliance documentation for Workers. Our healthcare app requires this before we can migrate from AWS Lambda.',
    author: 'compliance@healthtech.io'
  },
  {
    source: 'support',
    content: 'The new Zaraz integration is excellent! Cut our third-party script overhead by 60%. Thank you for building this.',
    author: 'performance@retailco.com'
  },
  {
    source: 'support',
    content: 'Critical: Our Workers are returning 500 errors intermittently. Error logs show "CPU time limit exceeded" but our code hasn\'t changed. Need urgent investigation.',
    author: 'devops@enterprise.com'
  },
  {
    source: 'discord',
    content: 'The R2 egress pricing is a game-changer compared to S3. We\'re saving $2k/month just by switching. Highly recommend!',
    author: 'cloud_optimizer#3344'
  },
  {
    source: 'discord',
    content: 'How do I debug Workers locally? The wrangler dev experience is not as smooth as I expected. Console.logs don\'t always show up.',
    author: 'newbie_dev#7788'
  },
  {
    source: 'github',
    content: 'Enhancement: Add TypeScript autocomplete for AI models in Workers AI binding. Currently have to reference docs constantly to remember model names.',
    author: 'dx_enthusiast'
  },
  {
    source: 'github',
    content: 'The Durable Objects documentation example for WebSocket chat is outdated and doesn\'t work with the latest API. Please update.',
    author: 'socket_dev'
  },
  {
    source: 'twitter',
    content: '@Cloudflare Why does the dashboard take so long to load usage analytics? Waiting 5+ seconds every time I check. Please optimize! 😩',
    author: '@impatient_user'
  },
  {
    source: 'twitter',
    content: 'Cloudflare Turnstile is SO much better than reCAPTCHA. Better UX, better privacy, easier integration. This should be the standard.',
    author: '@security_focused'
  },
  {
    source: 'support',
    content: 'Question: Can Workers access environment variables set in the dashboard? The docs mention wrangler.toml but not dashboard configuration.',
    author: 'questions@developer.com'
  },
  {
    source: 'support',
    content: 'Feature request: Add a "test mode" for Workers AI that doesn\'t count against billing. Would help with development and testing workflows.',
    author: 'budget_dev@agency.io'
  }
];

export async function seedDatabase(db: any, ai: any) {
  for (const feedback of mockFeedbackData) {
    const analysis = await analyzeWithAI(ai, feedback.content);
    
    await db.prepare(`
      INSERT INTO feedback (source, content, author, sentiment, category, urgency_score, analyzed)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      feedback.source,
      feedback.content,
      feedback.author,
      analysis.sentiment,
      analysis.category,
      analysis.urgency,
      true
    ).run();
  }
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