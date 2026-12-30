insert into public.sources (id, name, kind, coverage, requires_credentials, docs_url, sort) values
 ('greenhouse','Greenhouse','ats_board','Public boards of the companies listed below. Worldwide, only those employers.',false,'https://docs.greenhouse.io/job-board.html',10),
 ('lever','Lever','ats_board','Public postings of the companies listed below. Worldwide, only those employers.',false,'https://github.com/lever/postings-api',20),
 ('ashby','Ashby','ats_board','Public boards of the companies listed below. Worldwide, only those employers.',false,'https://developers.ashbyhq.com/docs/public-job-posting-api',30),
 ('remotive','Remotive','aggregator','Remote jobs only.',false,'https://remotive.com/remote-jobs/api',40),
 ('arbeitnow','Arbeitnow','aggregator','Mainly Germany and remote roles in Europe.',false,'https://www.arbeitnow.com/api/job-board-api',50),
 ('adzuna','Adzuna','aggregator','Countries Adzuna operates in, including India, UK, US, Germany, Australia and Singapore.',true,'https://developer.adzuna.com/',60),
 ('jsearch','JSearch','aggregator','Worldwide listings indexed by Google for Jobs.',true,'https://www.openwebninja.com/api/jsearch',70);

insert into public.source_boards (source_id, board_token, company_name, company_domain) values
 ('greenhouse','razorpaysoftwareprivatelimited','Razorpay','razorpay.com'),
 ('greenhouse','groww','Groww','groww.in'),
 ('greenhouse','druva','Druva','druva.com'),
 ('greenhouse','stripe','Stripe','stripe.com'),
 ('greenhouse','gitlab','GitLab','gitlab.com'),
 ('greenhouse','figma','Figma','figma.com'),
 ('greenhouse','databricks','Databricks','databricks.com'),
 ('greenhouse','cloudflare','Cloudflare','cloudflare.com'),
 ('greenhouse','airbnb','Airbnb','airbnb.com'),
 ('greenhouse','reddit','Reddit','reddit.com'),
 ('greenhouse','discord','Discord','discord.com'),
 ('greenhouse','anthropic','Anthropic','anthropic.com'),
 ('lever','cred','CRED','cred.club'),
 ('lever','fampay','FamPay','famapp.in'),
 ('lever','netomi','Netomi','netomi.com'),
 ('ashby','sarvam','Sarvam AI','sarvam.ai'),
 ('ashby','linear','Linear','linear.app'),
 ('ashby','openai','OpenAI','openai.com'),
 ('ashby','notion','Notion','notion.com'),
 ('ashby','ramp','Ramp','ramp.com'),
 ('ashby','supabase','Supabase','supabase.com'),
 ('ashby','elevenlabs','ElevenLabs','elevenlabs.io'),
 ('ashby','perplexity','Perplexity','perplexity.ai'),
 ('ashby','vanta','Vanta','vanta.com');

insert into public.plans (id, name, description, price_minor, allowances, sort) values
 ('free','Free','Enough to prepare a few careful applications each month.',0,
  '{"application_packs":3,"emails":3,"contact_lookups":5,"ai_documents":10}',0),
 ('pro','Pro','For an active search.',49900,
  '{"application_packs":30,"emails":20,"contact_lookups":60,"ai_documents":150}',10);

insert into public.provider_configs (id, name, category, cost_micros_per_call) values
 ('adzuna','Adzuna','jobs',0),
 ('jsearch','JSearch','jobs',2500),
 ('hunter','Hunter','contacts',34000),
 ('apollo','Apollo','contacts',50000),
 ('snov','Snov.io','contacts',39000),
 ('anthropic','Anthropic Claude','ai',0),
 ('gmail','Gmail','email',0),
 ('razorpay','Razorpay','payments',0);

insert into public.app_config (key, value, description) values
 ('default_monthly_budget_micros','2000000','Provider spend allowed per new user each month, in millionths of a US dollar'),
 ('emergency_stop','false','Stops all submissions, emails and paid lookups for everyone'),
 ('follow_up_days','7','Days after an email before a follow-up is suggested'),
 ('approval_undo_seconds','10','How long an approval can be undone before it takes effect'),
 ('job_stale_days','45','Days after posting before a listing is flagged for review');
