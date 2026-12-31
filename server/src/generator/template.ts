import type { AssetContent, CampaignBrief, ChannelType } from '../types.js';
import type { RecommendationSeed, TextGenerator } from './types.js';

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + '…';
}

export class TemplateTextGenerator implements TextGenerator {
  readonly name = 'template';

  async generateRecommendations(brief: CampaignBrief): Promise<RecommendationSeed[]> {
    const budget = Math.max(0, brief.paidBudget);
    const metaBudget = Math.round(budget * 0.3);
    const linkedinBudget = Math.round(budget * 0.25);
    const googleBudget = Math.round(budget * 0.25);
    const retargetingBudget = Math.max(0, budget - metaBudget - linkedinBudget - googleBudget);

    return [
      {
        channel: 'meta',
        label: 'Meta Ads (Instagram & Facebook)',
        audience: `${brief.audience} (lookalike & interest audiences)`,
        reason: `Strong visual reach and efficient top-of-funnel discovery for ${brief.eventType} registrations.`,
        budget: metaBudget,
        costPerRegistration: 22,
      },
      {
        channel: 'linkedin',
        label: 'LinkedIn Sponsored Content',
        audience: `Working professionals & career-focused prospects targeting ${brief.program}`,
        reason: `High-intent professional targeting ideal for graduate and degree programs like ${brief.program}.`,
        budget: linkedinBudget,
        costPerRegistration: 38,
      },
      {
        channel: 'google_search',
        label: 'Google Search Ads',
        audience: `Active searchers looking for ${brief.program} programs & info sessions`,
        reason: `Captures demand from prospective students actively comparing programs right now.`,
        budget: googleBudget,
        costPerRegistration: 28,
      },
      {
        channel: 'retargeting',
        label: 'Website Retargeting',
        audience: `Recent visitors to Connected University program pages who have not registered`,
        reason: `Re-engages warm prospects at a lower cost per registration before the event date.`,
        budget: retargetingBudget,
        costPerRegistration: 15,
      },
      {
        channel: 'organic',
        label: 'Organic Social (LinkedIn & Instagram)',
        audience: `Current followers, alumni, and faculty networks at Connected University`,
        reason: `Adds authentic credibility and zero-cost incremental registrations.`,
        budget: 0,
        costPerRegistration: 5,
      },
      {
        channel: 'email',
        label: 'Inquiry Nurture Email',
        audience: `Existing Connected University CRM inquiries interested in ${brief.program}`,
        reason: `Converts warm inquiries already in the admissions pipeline into event attendees.`,
        budget: 0,
        costPerRegistration: 4,
      },
    ];
  }

  async generateAdCopy(
    brief: CampaignBrief,
    channel: ChannelType,
    variation = 1
  ): Promise<AssetContent> {
    const v = variation % 3;
    switch (channel) {
      case 'google_search': {
        const headlines = [
          `${brief.program} Info Event`,
          `Explore ${brief.program} Now`,
          `Join ${brief.program} ${brief.eventType}`,
        ];
        const descriptions = [
          `Join Connected University for ${brief.title}. Meet faculty and ask questions live.`,
          `Learn about curriculum, admissions steps, and flexible options for ${brief.program}.`,
          `Reserve your spot for our ${brief.eventType}. Get program details and live Q&A access.`,
        ];
        return {
          headline: truncate(headlines[v], 30),
          description: truncate(descriptions[v], 90),
          cta: 'Register Today',
        };
      }
      case 'meta': {
        const headlines = [
          `Discover ${brief.program}`,
          `${brief.title}`,
          `Ready for ${brief.program}?`,
        ];
        const descriptions = [
          `Join Connected University on ${brief.dateTime} for a live ${brief.eventType}. Meet faculty and explore next steps.`,
          `Thinking about ${brief.program}? Hear directly from our team and get your admissions questions answered.`,
          `Save your seat for ${brief.title}. Flexible learning designed for ${brief.audience}.`,
        ];
        return {
          headline: truncate(headlines[v], 40),
          description: truncate(descriptions[v], 125),
          cta: 'Save Your Seat',
        };
      }
      case 'linkedin': {
        const headlines = [
          `Advance with Connected University's ${brief.program}`,
          `${brief.title} — Live ${brief.eventType}`,
          `Explore ${brief.program} Options & Curriculum`,
        ];
        const descriptions = [
          `Built for ${brief.audience}. Join faculty and admissions staff on ${brief.dateTime} to learn about courses and timelines.`,
          `Connect with our academic team during ${brief.title}. Bring your questions about ${brief.program} and application prep.`,
          `Take a closer look at Connected University's ${brief.program}. Register for our upcoming ${brief.eventType}.`,
        ];
        return {
          headline: truncate(headlines[v], 70),
          description: truncate(descriptions[v], 150),
          cta: 'Register Free',
        };
      }
      case 'retargeting': {
        const headlines = [
          `Still exploring ${brief.program}?`,
          `Don't miss ${brief.eventType}`,
          `Join our live Q&A session`,
        ];
        const descriptions = [
          `You checked out ${brief.program}. Reserve your spot for ${brief.title} on ${brief.dateTime}.`,
          `Have questions about applying? Meet the Connected University team live and get clear answers.`,
          `Spots are open for our ${brief.program} ${brief.eventType}. Register in under a minute.`,
        ];
        return {
          headline: truncate(headlines[v], 40),
          description: truncate(descriptions[v], 100),
          cta: 'Complete Registration',
        };
      }
      case 'organic': {
        return {
          headline: truncate(`Upcoming ${brief.eventType}: ${brief.title}`, 80),
          description: truncate(
            `Curious about ${brief.program} at Connected University? Join us on ${brief.dateTime} for a live look at courses, student life, and how to apply. Designed for ${brief.audience}.`,
            280
          ),
          cta: 'RSVP Now',
        };
      }
      case 'email': {
        return {
          headline: truncate(`You're invited: ${brief.title}`, 60),
          description: truncate(
            `Join Connected University on ${brief.dateTime} to explore ${brief.program}. Meet faculty, review key deadlines, and ask questions live.`,
            150
          ),
          body: `Hi there,\n\nWe'd love to invite you to "${brief.title}", an upcoming ${brief.eventType} for our ${brief.program} program at Connected University.\n\nWhen: ${brief.dateTime}\nWho it's for: ${brief.audience}\n\nReserve your seat to receive the event link and reminder.\n\nWarm regards,\nConnected University Admissions\nadmissions@example.edu`,
          cta: 'Reserve My Seat',
        };
      }
    }
  }

  async generateLandingPage(brief: CampaignBrief, variation = 1): Promise<AssetContent> {
    const subheadlines = [
      `Join Connected University on ${brief.dateTime} to explore ${brief.program}, meet faculty, and learn how to prepare your application.`,
      `A live ${brief.eventType} crafted for ${brief.audience}. Get program clarity and ask questions directly.`,
    ];
    return {
      headline: brief.title,
      subheadline: subheadlines[variation % subheadlines.length],
      body: `Connected University invites you to an interactive ${brief.eventType} focused on our ${brief.program} program. Whether you are just starting your research or preparing to submit your application, this session gives you direct access to faculty and admissions staff.`,
      highlights: [
        `Overview of the ${brief.program} curriculum and schedule`,
        `Key application milestones and admissions requirements`,
        `Live Q&A with Connected University faculty and staff`,
        `Designed for ${brief.audience}`,
      ],
      cta: 'Register for This Event',
    };
  }

  async generateRegistrationForm(brief: CampaignBrief): Promise<AssetContent> {
    return {
      headline: `Register: ${brief.title}`,
      description: `Complete the form below to receive your ${brief.eventType} confirmation link from events@example.edu.`,
      cta: 'Submit Registration',
      fields: [
        { name: 'firstName', label: 'First Name', type: 'text', required: true },
        { name: 'lastName', label: 'Last Name', type: 'text', required: true },
        { name: 'email', label: 'Email Address', type: 'email', required: true },
        { name: 'programInterest', label: 'Program of Interest', type: 'text', required: false },
        {
          name: 'emailConsent',
          label: 'I consent to receive event updates and emails from Connected University.',
          type: 'checkbox',
          required: true,
        },
      ],
    };
  }
}
